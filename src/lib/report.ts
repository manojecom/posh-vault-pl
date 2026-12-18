/* eslint-disable @typescript-eslint/no-explicit-any -- third-party API JSON */
import "server-only";
import { db } from "./db";
import { addDays, daysInRange, startOfDay, ymdInTz } from "./dates";
import { expenseForDay, getCosts, getExpenses } from "./costs";
import { metaAdAccountIds } from "./integrations";

export function sourceLabel(o: { source: string; utmSource: string | null; utmMedium: string | null; channel: string }) {
  const s = (o.source || "").toLowerCase();
  const us = (o.utmSource || "").toLowerCase();
  const um = (o.utmMedium || "").toLowerCase();
  if (!s && !us) return o.channel === "Point of Sale" ? "In store (POS)" : "No visit data";
  if (us.includes("klaviyo") || um === "email" || s === "email") return "Email (Klaviyo)";
  if (um === "sms" || us.includes("sms") || s === "sms") return "SMS";
  if (["fb", "ig", "facebook", "instagram", "meta", "an", "msg"].includes(us) || /facebook_|instagram_|paid_social/.test(um)) return "Meta ads";
  if (us.includes("google") && /cpc|ppc|paid/.test(um)) return "Google ads";
  if (us.includes("tiktok") || s.includes("tiktok")) return "TikTok";
  if (/cpc|ppc|paid/.test(um)) return "Other paid";
  if (s.includes("instagram")) return "Instagram (organic)";
  if (s.includes("facebook")) return "Facebook (organic)";
  if (/google|bing|yahoo|duckduckgo|ecosia|baidu/.test(s)) return "Search (organic)";
  if (s === "direct") return "Direct";
  return "Other referral";
}

type Bucket = { revenue: number; orders: number };
const r2 = (n: number) => Math.round(n * 100) / 100;

function addTo(map: Map<string, Bucket>, key: string, revenue: number) {
  const b = map.get(key) ?? { revenue: 0, orders: 0 };
  b.revenue += revenue;
  b.orders += 1;
  map.set(key, b);
}
const sorted = (m: Map<string, Bucket>) =>
  [...m.entries()].map(([name, b]) => ({ name, revenue: r2(b.revenue), orders: b.orders })).sort((a, b) => b.revenue - a.revenue);

export async function getReport(from: string, to: string) {
  const start = startOfDay(from);
  const end = startOfDay(addDays(to, 1));
  const days = daysInRange(from, to);

  const [orders, costs, expenses, metaRows, kAttr, snaps, syncs, earliest] = await Promise.all([
    db.shopifyOrder.findMany({ where: { processedAt: { gte: start, lt: end }, test: false, cancelledAt: null } }),
    getCosts(),
    getExpenses(),
    db.metaDaily.findMany({ where: { date: { gte: from, lte: to } } }),
    db.klaviyoAttribution.findMany({ where: { date: { gte: from, lte: to } } }),
    db.klaviyoSnapshot.findMany(),
    db.syncState.findMany(),
    db.shopifyOrder.findFirst({ orderBy: { processedAt: "asc" }, select: { processedAt: true } }),
  ]);

  // ---- Shopify
  const daily = new Map(days.map((d) => [d, { revenue: 0, orders: 0, spend: 0, net: 0 }]));
  const byChannel = new Map<string, Bucket>();
  const bySource = new Map<string, Bucket>();
  const byCampaign = new Map<string, Bucket & { source: string }>();
  let revenue = 0, subtotal = 0, shipping = 0, tax = 0, discounts = 0, refunded = 0, cogs = 0, paidOrders = 0, newCustomers = 0, newCustomerRevenue = 0, cogsEstimatedOrders = 0;
  const margin = costs.fallbackMarginPct / 100;
  for (const o of orders) {
    const total = Number(o.totalPrice);
    const sub = Number(o.subtotal);
    const day = ymdInTz(o.processedAt);
    revenue += total;
    subtotal += sub;
    shipping += Number(o.shipping);
    tax += Number(o.tax);
    discounts += Number(o.discounts);
    refunded += Number(o.refunded);
    let c: number;
    if (costs.cogsMode === "margin") c = sub * (1 - margin);
    else if (o.cogsKnown) c = Number(o.cogs);
    else {
      c = Math.max(Number(o.cogs), sub * (1 - margin));
      if (sub > 0) cogsEstimatedOrders++;
    }
    cogs += c;
    if (total > 0) paidOrders++;
    if (o.orderIndex === 1) {
      newCustomers++;
      newCustomerRevenue += total;
    }
    const d = daily.get(day);
    if (d) {
      d.revenue += total;
      d.orders += 1;
    }
    addTo(byChannel, o.channel, total);
    addTo(bySource, sourceLabel(o), total);
    if (o.utmCampaign) {
      const key = `${o.utmCampaign}`;
      const b = byCampaign.get(key) ?? { revenue: 0, orders: 0, source: [o.utmSource, o.utmMedium].filter(Boolean).join(" / ") };
      b.revenue += total;
      b.orders += 1;
      byCampaign.set(key, b);
    }
  }
  const orderCount = orders.length;
  const netRevenue = subtotal + shipping; // excl. tax, after discounts and returns

  // ---- Meta
  const accounts = metaAdAccountIds();
  let spend = 0, metaPurchaseValue = 0, metaPurchases = 0, impressions = 0, clicks = 0;
  const spendByAccount = new Map<string, number>();
  for (const m of metaRows) {
    const s = Number(m.spend);
    spend += s;
    metaPurchaseValue += Number(m.purchaseValue);
    metaPurchases += m.purchases;
    impressions += m.impressions;
    clicks += m.clicks;
    spendByAccount.set(m.accountId, (spendByAccount.get(m.accountId) ?? 0) + s);
    const d = daily.get(m.date);
    if (d) d.spend += s;
  }
  const metaConnected = !!process.env.META_ACCESS_TOKEN;

  // ---- costs
  const paymentFees = revenue * (costs.paymentFeePct / 100) + paidOrders * costs.paymentFeeFixed;
  const fulfilment = orderCount * (costs.shippingCostPerOrder + costs.packagingPerOrder);
  let otherExpenses = 0;
  const expenseLines = expenses
    .map((e) => {
      const amount = days.reduce((acc, d) => acc + expenseForDay(e, d), 0);
      otherExpenses += amount;
      return { name: e.name, kind: e.kind, amount: r2(amount) };
    })
    .filter((e) => e.amount > 0);
  const grossProfit = netRevenue - cogs;
  const netProfit = grossProfit - paymentFees - fulfilment - spend - otherExpenses;

  // per-day net profit (same rules, per day)
  for (const [day, d] of daily) {
    const dayOrders = orders.filter((o) => ymdInTz(o.processedAt) === day);
    let dNet = 0, dCogs = 0, dRev = 0, dPaid = 0;
    for (const o of dayOrders) {
      const sub = Number(o.subtotal);
      dNet += sub + Number(o.shipping);
      dRev += Number(o.totalPrice);
      if (Number(o.totalPrice) > 0) dPaid++;
      dCogs += costs.cogsMode === "margin" ? sub * (1 - margin) : o.cogsKnown ? Number(o.cogs) : Math.max(Number(o.cogs), sub * (1 - margin));
    }
    const dExp = expenses.reduce((acc, e) => acc + expenseForDay(e, day), 0);
    d.net = dNet - dCogs - (dRev * costs.paymentFeePct) / 100 - dPaid * costs.paymentFeeFixed - dayOrders.length * (costs.shippingCostPerOrder + costs.packagingPerOrder) - d.spend - dExp;
  }

  // ---- Klaviyo
  const snap = (kind: string) => (snaps.find((s) => s.kind === kind)?.payload ?? []) as any[];
  const flows = snap("flows");
  const campaigns = snap("campaigns");
  const msgToCampaign = new Map<string, any>();
  for (const c of campaigns) for (const id of c.messageIds ?? []) msgToCampaign.set(id, c);
  const flowRev = new Map<string, Bucket>();
  const campRev = new Map<string, Bucket>();
  let kTotal = 0, kAttributed = 0, kOrdersAttributed = 0;
  const kDaily = new Map(days.map((d) => [d, { flows: 0, campaigns: 0 }]));
  for (const a of kAttr) {
    const rev = Number(a.revenue);
    kTotal += rev;
    if (!a.flowId && !a.messageId) continue;
    kAttributed += rev;
    kOrdersAttributed += a.orders;
    const kd = kDaily.get(a.date);
    if (a.flowId) {
      const b = flowRev.get(a.flowId) ?? { revenue: 0, orders: 0 };
      b.revenue += rev;
      b.orders += a.orders;
      flowRev.set(a.flowId, b);
      if (kd) kd.flows += rev;
    } else {
      const cid = msgToCampaign.get(a.messageId)?.id ?? `msg:${a.messageId}`;
      const b = campRev.get(cid) ?? { revenue: 0, orders: 0 };
      b.revenue += rev;
      b.orders += a.orders;
      campRev.set(cid, b);
      if (kd) kd.campaigns += rev;
    }
  }
  const flowReport = new Map(snap("flow_report_30d").map((r) => [r.flowId, r]));
  const campReport = new Map<string, any>();
  for (const r of snap("campaign_report")) if (r.campaignId) campReport.set(r.campaignId, r);

  const flowRows = flows
    .filter((f) => !f.archived && (f.status === "live" || flowRev.has(f.id)))
    .map((f) => ({ id: f.id, name: f.name, status: f.status, trigger: f.trigger, revenue: r2(flowRev.get(f.id)?.revenue ?? 0), orders: flowRev.get(f.id)?.orders ?? 0, report: flowReport.get(f.id) ?? null }))
    .sort((a, b) => b.revenue - a.revenue);
  const unknownFlowRev = [...flowRev.entries()].filter(([id]) => !flows.some((f) => f.id === id));
  for (const [id, b] of unknownFlowRev) flowRows.push({ id, name: `Flow ${id}`, status: "", trigger: "", revenue: r2(b.revenue), orders: b.orders, report: null });

  const fromT = start.getTime(), endT = end.getTime();
  const campaignRows = campaigns
    .filter((c) => {
      const t = c.sendTime ? Date.parse(c.sendTime) : NaN;
      return campRev.has(c.id) || (!Number.isNaN(t) && t >= fromT && t < endT && /sent|sending/i.test(c.status));
    })
    .map((c) => ({ id: c.id, name: c.name, subject: c.subject, sendTime: c.sendTime, status: c.status, revenue: r2(campRev.get(c.id)?.revenue ?? 0), orders: campRev.get(c.id)?.orders ?? 0, report: campReport.get(c.id) ?? null }))
    .sort((a, b) => b.revenue - a.revenue);
  for (const [cid, b] of campRev) if (cid.startsWith("msg:")) campaignRows.push({ id: cid, name: "Campaign (not in list)", subject: null, sendTime: null, status: "", revenue: r2(b.revenue), orders: b.orders, report: null });

  const lists = snap("lists").sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  const segments = snap("segments").filter((s) => s.active !== false).sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  const engaged = segments.filter((s) => /engag|active|opener|clicker/i.test(s.name ?? ""));

  const syncInfo = (source: string) => {
    const s = syncs.find((x) => x.source === source);
    return { lastSuccessAt: s?.lastSuccessAt?.toISOString() ?? null, lastError: s?.lastError ?? null, lastRunAt: s?.lastRunAt?.toISOString() ?? null };
  };

  return {
    from,
    to,
    days,
    shopifyEarliest: earliest ? ymdInTz(earliest.processedAt) : null,
    kpis: {
      revenue: r2(revenue),
      netRevenue: r2(netRevenue),
      orders: orderCount,
      aov: orderCount ? r2(revenue / orderCount) : 0,
      spend: r2(spend),
      roas: spend > 0 ? revenue / spend : null,
      metaRoas: spend > 0 ? metaPurchaseValue / spend : null,
      netProfit: r2(netProfit),
      netMarginPct: netRevenue > 0 ? (netProfit / netRevenue) * 100 : null,
      newCustomers,
      newCustomerRevenue: r2(newCustomerRevenue),
      cac: spend > 0 && newCustomers > 0 ? spend / newCustomers : null,
    },
    pl: {
      revenue: r2(revenue),
      tax: r2(tax),
      netRevenue: r2(netRevenue),
      discounts: r2(discounts),
      refunded: r2(refunded),
      cogs: r2(cogs),
      grossProfit: r2(grossProfit),
      grossMarginPct: netRevenue > 0 ? (grossProfit / netRevenue) * 100 : null,
      paymentFees: r2(paymentFees),
      fulfilment: r2(fulfilment),
      adSpend: r2(spend),
      otherExpenses: r2(otherExpenses),
      expenseLines,
      netProfit: r2(netProfit),
      netMarginPct: netRevenue > 0 ? (netProfit / netRevenue) * 100 : null,
      cogsEstimatedOrders,
      costs,
    },
    daily: [...daily.entries()].map(([date, d]) => ({ date, revenue: r2(d.revenue), orders: d.orders, spend: r2(d.spend), net: r2(d.net) })),
    channels: sorted(byChannel),
    sources: sorted(bySource),
    utmCampaigns: [...byCampaign.entries()].map(([name, b]) => ({ name, source: b.source, revenue: r2(b.revenue), orders: b.orders })).sort((a, b) => b.revenue - a.revenue),
    meta: {
      connected: metaConnected,
      accounts: accounts.map((id) => ({ id, spend: r2(spendByAccount.get(id) ?? 0) })),
      spend: r2(spend),
      purchaseValue: r2(metaPurchaseValue),
      purchases: metaPurchases,
      impressions,
      clicks,
      ctr: impressions ? (clicks / impressions) * 100 : null,
      cpc: clicks ? spend / clicks : null,
    },
    klaviyo: {
      connected: !!process.env.KLAVIYO_PRIVATE_KEY,
      trackedRevenue: r2(kTotal),
      attributed: r2(kAttributed),
      attributedOrders: kOrdersAttributed,
      flowsRevenue: r2([...flowRev.values()].reduce((a, b) => a + b.revenue, 0)),
      campaignsRevenue: r2([...campRev.values()].reduce((a, b) => a + b.revenue, 0)),
      shareOfShopify: revenue > 0 ? (kAttributed / revenue) * 100 : null,
      daily: [...kDaily.entries()].map(([date, d]) => ({ date, flows: r2(d.flows), campaigns: r2(d.campaigns) })),
      flows: flowRows,
      campaigns: campaignRows,
      lists,
      segments,
      engaged,
      liveFlows: flows.filter((f) => f.status === "live" && !f.archived).length,
    },
    sync: { shopify: syncInfo("shopify"), meta: syncInfo("meta"), klaviyo: syncInfo("klaviyo"), klaviyoLists: syncInfo("klaviyo_lists"), klaviyoReports: syncInfo("klaviyo_reports") },
  };
}

export type Report = Awaited<ReturnType<typeof getReport>>;
