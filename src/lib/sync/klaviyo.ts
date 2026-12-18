/* eslint-disable @typescript-eslint/no-explicit-any -- third-party API JSON */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { KLAVIYO_REVISION } from "../integrations";
import { addDays, TZ, ymdInTz } from "../dates";
import { sleep, tracked } from "./state";

export const KLAVIYO_ORDER_METRIC = process.env.KLAVIYO_ORDER_METRIC_ID || "W9HNGZ"; // "Placed Order" (Shopify)

type JsonApi = { data: any; included?: any[]; links?: { next?: string | null } };

async function kv(pathOrUrl: string, init?: { method?: string; body?: unknown }): Promise<JsonApi> {
  const key = process.env.KLAVIYO_PRIVATE_KEY;
  if (!key) throw new Error("KLAVIYO_PRIVATE_KEY not set");
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : `https://a.klaviyo.com/api/${pathOrUrl}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Klaviyo-API-Key ${key}`,
        revision: KLAVIYO_REVISION,
        Accept: "application/vnd.api+json",
        "Content-Type": "application/vnd.api+json",
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    if (res.status === 429 && attempt < 3) {
      const wait = Number(res.headers.get("retry-after") ?? 5);
      await sleep(Math.min(wait, 70) * 1000);
      continue;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = json?.errors?.[0]?.detail ?? res.statusText;
      throw new Error(`Klaviyo ${res.status} on ${url.replace("https://a.klaviyo.com/api/", "").split("?")[0]}: ${detail}`);
    }
    return json as JsonApi;
  }
}

async function kvAll(path: string, maxPages = 30, delayMs = 0) {
  const data: any[] = [];
  const included: any[] = [];
  let next: string | null | undefined = path;
  for (let i = 0; next && i < maxPages; i++) {
    const page = await kv(next);
    data.push(...(page.data ?? []));
    included.push(...(page.included ?? []));
    next = page.links?.next;
    if (next && delayMs) await sleep(delayMs);
  }
  return { data, included };
}

async function saveSnapshot(kind: string, payload: unknown) {
  const p = payload as Prisma.InputJsonValue;
  await db.klaviyoSnapshot.upsert({ where: { kind }, update: { payload: p, fetchedAt: new Date() }, create: { kind, payload: p } });
}

async function snapshotAge(kind: string) {
  const row = await db.klaviyoSnapshot.findUnique({ where: { kind }, select: { fetchedAt: true } });
  return row ? Date.now() - row.fetchedAt.getTime() : Infinity;
}

/** Placed Order revenue per day, split by the flow / campaign message Klaviyo attributes it to. */
async function syncAttribution(fromYmd: string, toYmd: string) {
  const body = {
    data: {
      type: "metric-aggregate",
      attributes: {
        metric_id: KLAVIYO_ORDER_METRIC,
        measurements: ["sum_value", "count"],
        interval: "day",
        by: ["$attributed_flow", "$attributed_message"],
        filter: [`greater-or-equal(datetime,${fromYmd}T00:00:00)`, `less-than(datetime,${addDays(toYmd, 1)}T00:00:00)`],
        timezone: TZ,
        page_size: 500,
      },
    },
  };
  const res = await kv("metric-aggregates", { method: "POST", body });
  const attrs = res.data?.attributes ?? {};
  const dates: string[] = (attrs.dates ?? []).map((d: string) => d.slice(0, 10));
  const merged = new Map<string, { date: string; flowId: string; messageId: string; revenue: number; orders: number }>();
  for (const r of attrs.data ?? []) {
    const [flowId = "", messageId = ""] = r.dimensions ?? [];
    const sums: number[] = r.measurements?.sum_value ?? [];
    const counts: number[] = r.measurements?.count ?? [];
    dates.forEach((date, i) => {
      // Klaviyo can return a partial edge bucket outside the asked range; keep only whole days we replace
      if (date < fromYmd || date > toYmd) return;
      if ((sums[i] ?? 0) !== 0 || (counts[i] ?? 0) !== 0) {
        // null and "" dimensions both mean "not attributed": merge them so the key stays unique
        const f = flowId ?? "";
        const m = messageId ?? "";
        const key = `${date}|${f}|${m}`;
        const row = merged.get(key) ?? { date, flowId: f, messageId: m, revenue: 0, orders: 0 };
        row.revenue = Math.round((row.revenue + (sums[i] ?? 0)) * 100) / 100;
        row.orders += Math.round(counts[i] ?? 0);
        merged.set(key, row);
      }
    });
  }
  await db.$transaction([
    db.klaviyoAttribution.deleteMany({ where: { date: { gte: fromYmd, lte: toYmd } } }),
    db.klaviyoAttribution.createMany({ data: [...merged.values()] }),
  ]);
  return merged.size;
}

function pickName(a: any) {
  return a?.name ?? a?.definition?.name ?? "Untitled";
}

async function syncFlows() {
  const { data } = await kvAll("flows?fields[flow]=name,status,archived,trigger_type,created,updated&page[size]=50", 10);
  const flows = data.map((f) => ({
    id: f.id,
    name: pickName(f.attributes),
    status: f.attributes?.status ?? "",
    archived: !!f.attributes?.archived,
    trigger: f.attributes?.trigger_type ?? "",
    updated: f.attributes?.updated ?? null,
  }));
  await saveSnapshot("flows", flows);
}

async function syncCampaigns() {
  const since = new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 19);
  let res;
  try {
    res = await kvAll(`campaigns?filter=equals(messages.channel,'email'),greater-than(created_at,${since})&include=campaign-messages&sort=-created_at`, 15);
  } catch {
    res = await kvAll(`campaigns?filter=greater-than(created_at,${since})&include=campaign-messages&sort=-created_at`, 15);
  }
  const msgs = new Map<string, any>();
  for (const inc of res.included) if (inc.type === "campaign-message") msgs.set(inc.id, inc);
  const campaigns = res.data.map((c) => {
    const a = c.attributes ?? {};
    const messageIds: string[] = (c.relationships?.["campaign-messages"]?.data ?? []).map((m: any) => m.id);
    const m = messageIds.length ? msgs.get(messageIds[0])?.attributes : undefined;
    const subject = m?.definition?.content?.subject ?? m?.content?.subject ?? m?.label ?? null;
    return {
      id: c.id,
      name: pickName(a),
      status: a.status ?? a.definition?.status ?? "",
      archived: !!(a.archived ?? a.definition?.archived),
      sendTime: a.send_time ?? a.scheduled_at ?? a.definition?.send_time ?? null,
      createdAt: a.created_at ?? null,
      subject,
      messageIds,
    };
  });
  await saveSnapshot("campaigns", campaigns);
}

/** Profile counts are only available one list / segment at a time (about 15 requests a minute). */
async function profileCount(kind: "lists" | "segments", id: string) {
  const field = kind === "lists" ? "list" : "segment";
  const res = await kv(`${kind}/${id}?fields[${field}]=name&additional-fields[${field}]=profile_count`);
  await sleep(4200);
  return (res.data?.attributes?.profile_count ?? null) as number | null;
}

const ENGAGED = /engag|active|opener|clicker|vip|subscriber/i;

async function syncAudiences() {
  console.log("[sync:klaviyo_lists] started");
  const lists = await kvAll("lists?fields[list]=name,created,updated", 20);
  console.log(`[sync:klaviyo_lists] ${lists.data.length} lists found, fetching counts`);
  const listRows = [] as { id: string; name: string; count: number | null; created: string | null }[];
  for (const l of lists.data.slice(0, 25)) {
    listRows.push({ id: l.id, name: l.attributes?.name, count: await profileCount("lists", l.id), created: l.attributes?.created ?? null });
  }
  await saveSnapshot("lists", listRows);
  console.log(`[sync:klaviyo_lists] ${listRows.length} lists saved`);
  const segs = await kvAll("segments?fields[segment]=name,created,updated,is_active", 20);
  const active = segs.data.filter((s) => s.attributes?.is_active !== false);
  active.sort((a, b) => Number(ENGAGED.test(b.attributes?.name ?? "")) - Number(ENGAGED.test(a.attributes?.name ?? "")));
  const segRows = [] as { id: string; name: string; count: number | null; active: boolean }[];
  for (const sg of active.slice(0, 20)) {
    segRows.push({ id: sg.id, name: sg.attributes?.name, count: await profileCount("segments", sg.id), active: true });
  }
  await saveSnapshot("segments", segRows);
  console.log(`[sync:klaviyo_lists] ${segRows.length} segments saved`);
}

const REPORT_STATS = ["recipients", "delivered", "opens_unique", "open_rate", "clicks_unique", "click_rate", "conversions", "conversion_value", "unsubscribes"];

async function syncReports() {
  const camp = await kv("campaign-values-reports", {
    method: "POST",
    body: {
      data: {
        type: "campaign-values-report",
        attributes: { statistics: REPORT_STATS, timeframe: { key: "last_365_days" }, conversion_metric_id: KLAVIYO_ORDER_METRIC, filter: "equals(send_channel,\"email\")" },
      },
    },
  });
  await saveSnapshot(
    "campaign_report",
    (camp.data?.attributes?.results ?? []).map((r: any) => ({ campaignId: r.groupings?.campaign_id, messageId: r.groupings?.campaign_message_id, ...r.statistics })),
  );
  await sleep(31_000); // reporting API: 2 requests / minute
  const flow = await kv("flow-values-reports", {
    method: "POST",
    body: {
      data: {
        type: "flow-values-report",
        attributes: { statistics: REPORT_STATS, timeframe: { key: "last_30_days" }, conversion_metric_id: KLAVIYO_ORDER_METRIC },
      },
    },
  });
  // one row per flow message; sum per flow
  const byFlow = new Map<string, Record<string, number>>();
  for (const r of flow.data?.attributes?.results ?? []) {
    const id = r.groupings?.flow_id;
    if (!id) continue;
    const acc = byFlow.get(id) ?? {};
    for (const k of ["recipients", "delivered", "opens_unique", "clicks_unique", "conversions", "conversion_value", "unsubscribes"]) acc[k] = (acc[k] ?? 0) + (r.statistics?.[k] ?? 0);
    byFlow.set(id, acc);
  }
  await saveSnapshot(
    "flow_report_30d",
    [...byFlow.entries()].map(([flowId, s]) => ({
      flowId,
      ...s,
      open_rate: s.delivered ? s.opens_unique / s.delivered : null,
      click_rate: s.delivered ? s.clicks_unique / s.delivered : null,
    })),
  );
}

let audiencesRunning = false;

export async function syncKlaviyo() {
  if (!process.env.KLAVIYO_PRIVATE_KEY) return;
  await tracked("klaviyo", async (cursor) => {
    const today = ymdInTz(new Date());
    // first run: 120 days back; afterwards the last 3 days every run and the last 35 days every 6 hours
    const deep = !cursor || Date.now() - new Date(cursor).getTime() > 6 * 3600_000;
    const from = !cursor ? addDays(today, -120) : addDays(today, deep ? -35 : -2);
    await syncAttribution(from, today);
    if ((await snapshotAge("flows")) > 25 * 60_000) await syncFlows();
    if ((await snapshotAge("campaigns")) > 25 * 60_000) await syncCampaigns();
    return { cursor: deep ? new Date().toISOString() : cursor };
  });
  // slower, rate limited pieces run separately so they never block revenue numbers
  if (Math.max(await snapshotAge("lists"), await snapshotAge("segments")) > 55 * 60_000 && !audiencesRunning) {
    // slow (rate limited): run in the background so the 5-minute cycle is not held up
    audiencesRunning = true;
    void tracked("klaviyo_lists", async () => (await syncAudiences(), {})).finally(() => {
      audiencesRunning = false;
    });
  }
  if ((await snapshotAge("campaign_report")) > 115 * 60_000) await tracked("klaviyo_reports", async () => (await syncReports(), {}));
}
