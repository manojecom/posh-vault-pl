/* eslint-disable @typescript-eslint/no-explicit-any -- third-party API JSON */
import "server-only";
import { db } from "./db";
import { addDays, daysInRange, startOfDay, ymdInTz } from "./dates";
import { expenseForDay, getCosts, getExpenses, type DayStats } from "./costs";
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

  const [orders, costs, expenses, metaRows, kAttr, snaps, syncs, earliest, campRows, salesRows, saleDayCount] = await Promise.all([
    db.shopifyOrder.findMany({ where: { processedAt: { gte: start, lt: end }, test: false, cancelledAt: null } }),
    getCosts(),
    getExpenses(),
    db.metaDaily.findMany({ where: { date: { gte: from, lte: to } } }),
    db.klaviyoAttribution.findMany({ where: { date: { gte: from, lte: to } } }),
    db.klaviyoSnapshot.findMany(),
    db.syncState.findMany(),
    db.shopifyOrder.findFirst({ orderBy: { processedAt: "asc" }, select: { processedAt: true } }),
    db.metaCampaignDaily.findMany({ where: { date: { gte: from, lte: to } } }),
    db.shopifySaleDay.findMany({ where: { date: { gte: from, lte: to } } }),
    db.shopifySaleDay.count(),
  ]);

  // ---- Shopify
  const daily = new Map(days.map((d) => [d, { revenue: 0, orders: 0, spend: 0, net: 0 }]));
  const byChannel = new Map<string, Bucket>();
  const bySource = new Map<string, Bucket>();
  const byCampaign = new Map<string, Bucket & { source: string }>();
  let revenue = 0, subtotal = 0, shipping = 0, tax = 0, discounts = 0, refunded = 0, cogs = 0, cogsShopify = 0, cogsEstimated = 0, costedSales = 0, uncostedSales = 0, paidOrders = 0, newCustomers = 0, newCustomerRevenue = 0, cogsEstimatedOrders = 0;
  const margin = costs.fallbackMarginPct / 100;
  /** COGS for one order: Shopify "Cost per item" where set; items without a cost are estimated at the blended margin. */
  function orderCogs(o: (typeof orders)[number]) {
    const sub = Number(o.subtotal);
    if (costs.cogsMode === "margin") return { shopify: 0, estimated: Math.max(0, sub) * (1 - margin), uncosted: 0 };
    if (o.cogsKnown) return { shopify: Number(o.cogs), estimated: 0, uncosted: 0 };
    // older rows without item-level data: estimate the part of the subtotal not covered by known costs
    const uncosted = o.linesSynced ? Number(o.uncostedSales) : Math.max(0, sub - Number(o.costedSales));
    return { shopify: Number(o.cogs), estimated: uncosted * (1 - margin), uncosted };
  }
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
    const oc = orderCogs(o);
    cogs += oc.shopify + oc.estimated;
    cogsShopify += oc.shopify;
    cogsEstimated += oc.estimated;
    if (oc.estimated > 0) cogsEstimatedOrders++;
    if (costs.cogsMode !== "margin") {
      costedSales += Number(o.costedSales);
      uncostedSales += oc.uncosted;
    }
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
  let orderCount = orders.length;
  const orderRevenue = revenue;
  let gross = subtotal + discounts;
  let returns = refunded;
  let netSales = subtotal;
  // Prefer Shopify's own sales report: it matches Shopify Analytics exactly (returns and order
  // edits count on the day they happen). Order-level data still drives COGS, sources and UTMs.
  const useSalesReport = saleDayCount > 0;
  const salesByDay = new Map<string, { total: number; net: number; ship: number; orders: number }>();
  if (useSalesReport) {
    revenue = 0; shipping = 0; tax = 0; discounts = 0; gross = 0; returns = 0; netSales = 0; orderCount = 0;
    byChannel.clear();
    for (const d of daily.values()) { d.revenue = 0; d.orders = 0; }
    for (const row of salesRows) {
      const t = Number(row.totalSales);
      revenue += t;
      shipping += Number(row.shipping) + Number(row.other);
      tax += Number(row.taxes);
      discounts += Number(row.discounts);
      returns += Number(row.returns);
      gross += Number(row.gross);
      netSales += Number(row.netSales);
      orderCount += row.orders;
      const b = byChannel.get(row.channel) ?? { revenue: 0, orders: 0 };
      b.revenue += t;
      b.orders += row.orders;
      byChannel.set(row.channel, b);
      const d = daily.get(row.date);
      if (d) { d.revenue += t; d.orders += row.orders; }
      const sd = salesByDay.get(row.date) ?? { total: 0, net: 0, ship: 0, orders: 0 };
      sd.total += t; sd.net += Number(row.netSales); sd.ship += Number(row.shipping) + Number(row.other); sd.orders += row.orders;
      salesByDay.set(row.date, sd);
    }
    paidOrders = orderCount;
  }
  const netRevenue = netSales + shipping; // excl. tax, after discounts and returns

  // ---- Meta
  const accounts = metaAdAccountIds();
  let spend = 0, metaPurchaseValue = 0, metaPurchases = 0, impressions = 0, clicks = 0;
  type MetaAgg = { spend: number; impressions: number; clicks: number; purchases: number; value: number };
  const blank = (): MetaAgg => ({ spend: 0, impressions: 0, clicks: 0, purchases: 0, value: 0 });
  const byAccount = new Map<string, MetaAgg>();
  for (const m of metaRows) {
    const s = Number(m.spend);
    spend += s;
    metaPurchaseValue += Number(m.purchaseValue);
    metaPurchases += m.purchases;
    impressions += m.impressions;
    clicks += m.clicks;
    const a = byAccount.get(m.accountId) ?? blank();
    a.spend += s;
    a.impressions += m.impressions;
    a.clicks += m.clicks;
    a.purchases += m.purchases;
    a.value += Number(m.purchaseValue);
    byAccount.set(m.accountId, a);
    const d = daily.get(m.date);
    if (d) d.spend += s;
  }
  const byCampaignMeta = new Map<string, MetaAgg & { name: string; accountId: string }>();
  for (const c of campRows) {
    const a = byCampaignMeta.get(c.campaignId) ?? { ...blank(), name: c.name, accountId: c.accountId };
    a.spend += Number(c.spend);
    a.impressions += c.impressions;
    a.clicks += c.clicks;
    a.purchases += c.purchases;
    a.value += Number(c.purchaseValue);
    a.name = c.name;
    byCampaignMeta.set(c.campaignId, a);
  }
  const metaStats = (a: MetaAgg) => ({
    spend: r2(a.spend),
    impressions: a.impressions,
    clicks: a.clicks,
    purchases: a.purchases,
    purchaseValue: r2(a.value),
    roas: a.spend > 0 ? a.value / a.spend : null,
    cpa: a.purchases > 0 ? a.spend / a.purchases : null,
    cpm: a.impressions > 0 ? (a.spend / a.impressions) * 1000 : null,
    ctr: a.impressions > 0 ? (a.clicks / a.impressions) * 100 : null,
    cpc: a.clicks > 0 ? a.spend / a.clicks : null,
  });
  const metaConnected = !!process.env.META_ACCESS_TOKEN;

  // ---- per-day activity for usage-based expenses (per item, per order, % of sales)
  const unitsByDay = new Map<string, number>();
  const ordersByDay = new Map<string, { orders: number; net: number }>();
  for (const o of orders) {
    const day = ymdInTz(o.processedAt);
    unitsByDay.set(day, (unitsByDay.get(day) ?? 0) + o.units);
    const b = ordersByDay.get(day) ?? { orders: 0, net: 0 };
    b.orders += 1;
    b.net += Number(o.subtotal);
    ordersByDay.set(day, b);
  }
  const dayStats = (day: string): DayStats => {
    const sd = useSalesReport ? salesByDay.get(day) : null;
    const ob = ordersByDay.get(day);
    return {
      orders: useSalesReport ? (sd?.orders ?? 0) : (ob?.orders ?? 0),
      units: unitsByDay.get(day) ?? 0,
      netSales: useSalesReport ? (sd?.net ?? 0) : (ob?.net ?? 0),
    };
  };
  const unitsSold = [...unitsByDay.entries()].filter(([d]) => days.includes(d)).reduce((a, [, u]) => a + u, 0);

  // ---- costs
  const paymentFees = Math.max(0, revenue) * (costs.paymentFeePct / 100) + paidOrders * costs.paymentFeeFixed;
  const fulfilment = orderCount * (costs.shippingCostPerOrder + costs.packagingPerOrder);
  let otherExpenses = 0;
  const expenseLines = expenses
    .map((e) => {
      const amount = days.reduce((acc, d) => acc + expenseForDay(e, d, dayStats(d)), 0);
      otherExpenses += amount;
      return { name: e.name, category: e.category, kind: e.kind, rate: e.amount, amount: r2(amount) };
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
      const oc = orderCogs(o);
      dCogs += oc.shopify + oc.estimated;
    }
    if (useSalesReport) {
      const sd = salesByDay.get(day) ?? { total: 0, net: 0, ship: 0, orders: 0 };
      dNet = sd.net + sd.ship;
      dRev = sd.total;
      dPaid = sd.orders;
    }
    const dOrderCount = useSalesReport ? dPaid : dayOrders.length;
    const dExp = expenses.reduce((acc, e) => acc + expenseForDay(e, day, dayStats(day)), 0);
    d.net = dNet - dCogs - (dRev * costs.paymentFeePct) / 100 - dPaid * costs.paymentFeeFixed - dOrderCount * (costs.shippingCostPerOrder + costs.packagingPerOrder) - d.spend - dExp;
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
      ordersRevenue: r2(orderRevenue),
      returningCustomers: orders.length - newCustomers,
      returningRevenue: r2(orderRevenue - newCustomerRevenue),
      marketingSpend: r2(spend + expenseLines.filter((e) => e.category === "Other ad spend").reduce((a, e) => a + e.amount, 0)),
      mer: (() => {
        const m = spend + expenseLines.filter((e) => e.category === "Other ad spend").reduce((a, e) => a + e.amount, 0);
        return m > 0 ? revenue / m : null;
      })(),
      totalCosts: r2(cogs + paymentFees + fulfilment + spend + otherExpenses),
      cac: spend > 0 && newCustomers > 0 ? spend / newCustomers : null,
    },
    pl: {
      revenue: r2(revenue),
      tax: r2(tax),
      gross: r2(gross),
      returns: r2(returns),
      netSales: r2(netSales),
      shipping: r2(shipping),
      fromSalesReport: useSalesReport,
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
      unitsSold,
      cogsShopify: r2(cogsShopify),
      cogsEstimated: r2(cogsEstimated),
      costedSales: r2(costedSales),
      uncostedSales: r2(uncostedSales),
      measuredMarginPct: costedSales > 0 ? Math.round((1 - cogsShopify / costedSales) * 1000) / 10 : null,
      costs,
    },
    daily: [...daily.entries()].map(([date, d]) => ({ date, revenue: r2(d.revenue), orders: d.orders, spend: r2(d.spend), net: r2(d.net) })),
    channels: sorted(byChannel),
    sources: sorted(bySource),
    utmCampaigns: [...byCampaign.entries()].map(([name, b]) => ({ name, source: b.source, revenue: r2(b.revenue), orders: b.orders })).sort((a, b) => b.revenue - a.revenue),
    meta: {
      connected: metaConnected,
      accounts: accounts.map((id) => ({ id, ...metaStats(byAccount.get(id) ?? blank()) })),
      totals: metaStats({ spend, impressions, clicks, purchases: metaPurchases, value: metaPurchaseValue }),
      campaigns: [...byCampaignMeta.entries()]
        .map(([id, a]) => ({ id, name: a.name, accountId: a.accountId, ...metaStats(a) }))
        .filter((c) => c.spend > 0 || c.purchases > 0)
        .sort((a, b) => b.spend - a.spend),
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
    sync: { shopify: syncInfo("shopify"), meta: syncInfo("meta"), metaCampaigns: syncInfo("meta_campaigns"), klaviyo: syncInfo("klaviyo"), klaviyoLists: syncInfo("klaviyo_lists"), klaviyoReports: syncInfo("klaviyo_reports") },
  };
}

export type Report = Awaited<ReturnType<typeof getReport>>;
