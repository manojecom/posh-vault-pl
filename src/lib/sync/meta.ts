/* eslint-disable @typescript-eslint/no-explicit-any -- third-party API JSON */
import "server-only";
import { db } from "../db";
import { META_API_VERSION, metaAdAccountIds } from "../integrations";
import { addDays, ymdInTz } from "../dates";
import { tracked } from "./state";

type Action = { action_type: string; value: string };
const pick = (list: Action[] | undefined, types: string[]) => {
  for (const t of types) {
    const hit = list?.find((a) => a.action_type === t);
    if (hit) return Number(hit.value);
  }
  return 0;
};
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];

async function fetchInsights(accountId: string, since: string, until: string, token: string, level: "account" | "campaign" = "account") {
  const rows: any[] = [];
  const url = new URL(`https://graph.facebook.com/${META_API_VERSION}/${accountId}/insights`);
  url.searchParams.set("level", level);
  url.searchParams.set("time_increment", "1");
  url.searchParams.set("time_range", JSON.stringify({ since, until }));
  url.searchParams.set("fields", level === "campaign" ? "campaign_id,campaign_name,spend,impressions,clicks,actions,action_values" : "spend,impressions,clicks,actions,action_values");
  url.searchParams.set("limit", "500");
  url.searchParams.set("access_token", token);
  let next: string | null = url.toString();
  for (let i = 0; next && i < 60; i++) {
    const res: Response = await fetch(next, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error(`Meta ${accountId}: ${json?.error?.message ?? res.status}`);
    rows.push(...(json.data ?? []));
    next = json.paging?.next ?? null;
  }
  return rows;
}

export async function syncMeta() {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) return;
  await tracked("meta", async (cursor) => {
    const today = ymdInTz(new Date());
    const deep = !cursor || Date.now() - new Date(cursor).getTime() > 6 * 3600_000;
    const since = !cursor ? addDays(today, -180) : addDays(today, deep ? -28 : -3);
    for (const accountId of metaAdAccountIds()) {
      const rows = await fetchInsights(accountId, since, today, token);
      for (const r of rows) {
        const data = {
          spend: Number(r.spend ?? 0),
          impressions: Number(r.impressions ?? 0),
          clicks: Number(r.clicks ?? 0),
          purchases: Math.round(pick(r.actions, PURCHASE)),
          purchaseValue: pick(r.action_values, PURCHASE),
          syncedAt: new Date(),
        };
        await db.metaDaily.upsert({
          where: { accountId_date: { accountId, date: r.date_start } },
          update: data,
          create: { accountId, date: r.date_start, ...data },
        });
      }
    }
    return { cursor: deep ? new Date().toISOString() : cursor };
  });
}

/** Campaign-level daily insights for the detailed Meta section. */
export async function syncMetaCampaigns() {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) return;
  await tracked("meta_campaigns", async (cursor) => {
    const today = ymdInTz(new Date());
    const deep = !cursor || Date.now() - new Date(cursor).getTime() > 6 * 3600_000;
    const since = !cursor ? addDays(today, -90) : addDays(today, deep ? -28 : -3);
    for (const accountId of metaAdAccountIds()) {
      const rows = await fetchInsights(accountId, since, today, token, "campaign");
      for (const r of rows) {
        const data = {
          accountId,
          name: String(r.campaign_name ?? r.campaign_id),
          spend: Number(r.spend ?? 0),
          impressions: Number(r.impressions ?? 0),
          clicks: Number(r.clicks ?? 0),
          purchases: Math.round(pick(r.actions, PURCHASE)),
          purchaseValue: pick(r.action_values, PURCHASE),
          syncedAt: new Date(),
        };
        await db.metaCampaignDaily.upsert({
          where: { campaignId_date: { campaignId: String(r.campaign_id), date: r.date_start } },
          update: data,
          create: { campaignId: String(r.campaign_id), date: r.date_start, ...data },
        });
      }
    }
    return { cursor: deep ? new Date().toISOString() : cursor };
  });
}
