import Link from "next/link";
import Header from "@/components/Header";
import AutoRefresh from "@/components/dash/AutoRefresh";
import BarChart from "@/components/dash/BarChart";
import RangePicker from "@/components/dash/RangePicker";
import { BarList, Card, Kpi, Pill, Table } from "@/components/dash/ui";
import { requireUser } from "@/lib/auth";
import { resolveRange, TZ } from "@/lib/dates";
import { ago, count, money, pct, prettyDay, ratio } from "@/lib/format";
import { getReport, type Report } from "@/lib/report";

export const dynamic = "force-dynamic";

const ACCOUNT_NAMES: Record<string, string> = {
  act_1606178020694099: "The Posh Vault LLC",
  act_2347127405851217: "The Posh Vault - Local",
};

function SyncPill({ name, info, connected, waiting }: { name: string; info: Report["sync"]["shopify"]; connected: boolean; waiting?: string }) {
  if (!connected)
    return (
      <Pill state="off">
        {name}: {waiting ?? "not connected"}
      </Pill>
    );
  if (info.lastError?.includes("protected-customer-data"))
    return (
      <span title={info.lastError}>
        <Pill state="warn">{name}: order access needs approval in the Shopify app settings</Pill>
      </span>
    );
  if (info.lastError && (!info.lastSuccessAt || (info.lastRunAt && info.lastRunAt > info.lastSuccessAt)))
    return (
      <span title={info.lastError}>
        <Pill state="warn">
          {name}: sync problem, last good {ago(info.lastSuccessAt)}
        </Pill>
      </span>
    );
  if (!info.lastSuccessAt) return <Pill state="off">{name}: first sync running</Pill>;
  return <Pill state="ok">{name} synced {ago(info.lastSuccessAt)}</Pill>;
}

function PlRow({ label, value, strong, minus, note }: { label: string; value: number; strong?: boolean; minus?: boolean; note?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 text-sm ${strong ? "border-t border-line font-semibold text-ink" : "text-ink-2"}`}>
      <span>
        {label}
        {note && <span className="ml-1.5 text-xs font-normal text-ink-3">{note}</span>}
      </span>
      <span className={`whitespace-nowrap tabular-nums ${strong && value < 0 ? "text-[#b42318]" : ""}`}>
        {minus && value !== 0 ? "− " : ""}
        {money(minus ? Math.abs(value) : value, true)}
      </span>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const range = resolveRange(sp);
  const r = await getReport(range.from, range.to);
  const k = r.kpis;
  const metaWaiting = !r.meta.connected;
  const sameDay = range.from === range.to;
  const coverageGap = r.shopifyEarliest && range.from < r.shopifyEarliest;
  const segmentRows = [...r.klaviyo.engaged, ...r.klaviyo.segments.filter((s) => !r.klaviyo.engaged.includes(s))].slice(0, 12);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">P&amp;L dashboard</h1>
            <p className="mt-1 text-sm text-ink-3">
              {sameDay ? prettyDay(range.from, true) : `${prettyDay(range.from)} – ${prettyDay(range.to, true)}`} · store time ({TZ.replace("_", " ")})
            </p>
          </div>
          <div className="flex flex-col gap-2 lg:items-end">
            <RangePicker key={`${range.preset}${range.from}${range.to}`} preset={range.preset} from={range.from} to={range.to} />
            <AutoRefresh />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <SyncPill name="Shopify" info={r.sync.shopify} connected />
          <SyncPill name="Meta" info={r.sync.meta} connected={r.meta.connected} waiting="waiting for access token" />
          <SyncPill name="Klaviyo" info={r.sync.klaviyo} connected={r.klaviyo.connected} />
        </div>
        {coverageGap && (
          <p className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-2 text-sm text-[#93370d]">
            Shopify orders are available from {prettyDay(r.shopifyEarliest!, true)} onward (the app can read the last 60 days of orders), so earlier days show no revenue.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Total revenue" value={money(k.revenue)} sub={`Shopify · ${count(k.orders)} orders`} hint="Shopify total sales after discounts, returns and refunds, incl. shipping and tax" />
          <Kpi label="Amount spent" value={metaWaiting ? "–" : money(k.spend)} sub={metaWaiting ? "Waiting for Meta access" : "Meta · LLC + Local"} tone={metaWaiting ? "muted" : undefined} />
          <Kpi
            label="Blended ROAS"
            value={metaWaiting ? "–" : ratio(k.roas)}
            sub={metaWaiting ? "Needs Meta spend" : `Meta-reported ROAS ${ratio(k.metaRoas)}`}
            tone={metaWaiting ? "muted" : undefined}
            hint="Total Shopify revenue ÷ total Meta spend"
          />
          <Kpi label="Net profit" value={money(k.netProfit)} sub={`${pct(k.netMarginPct)} of net revenue${metaWaiting ? " · ad spend not in yet" : ""}`} tone={k.netProfit >= 0 ? "good" : "bad"} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Avg order value" value={money(k.aov, true)} sub={`Net revenue ${money(k.netRevenue)}`} />
          <Kpi label="New customers" value={count(k.newCustomers)} sub={`${money(k.newCustomerRevenue)} revenue · CAC ${k.cac ? money(k.cac, true) : "–"}`} />
          <Kpi label="Klaviyo attributed" value={money(r.klaviyo.attributed)} sub={`${pct(r.klaviyo.shareOfShopify)} of Shopify revenue`} />
          <Kpi label="Gross margin" value={pct(r.pl.grossMarginPct)} sub={`Gross profit ${money(r.pl.grossProfit)}`} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Revenue by day" subtitle="Shopify total sales">
            <BarChart label="Revenue by day" data={r.daily.map((d) => ({ date: d.date, value: d.revenue, note: `${d.orders} orders` }))} />
          </Card>
          <Card title="Net profit by day" subtitle={metaWaiting ? "After costs and expenses · ad spend added once Meta is connected" : "After costs, ad spend and expenses"}>
            <BarChart label="Net profit by day" data={r.daily.map((d) => ({ date: d.date, value: d.net }))} color="var(--accent-deep)" />
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card
            title="Profit & loss"
            subtitle="For the selected range"
            action={
              <Link href="/costs" className="text-sm font-medium text-brand hover:underline">
                Edit costs
              </Link>
            }
          >
            <PlRow label="Total revenue" value={r.pl.revenue} />
            <PlRow label="Tax collected" value={r.pl.tax} minus />
            <PlRow label="Net revenue" value={r.pl.netRevenue} strong />
            <PlRow
              label="Cost of goods"
              value={r.pl.cogs}
              minus
              note={
                r.pl.costs.cogsMode === "margin"
                  ? `at ${r.pl.costs.fallbackMarginPct}% margin`
                  : r.pl.cogsEstimatedOrders
                    ? `Shopify costs, ${r.pl.cogsEstimatedOrders} orders estimated`
                    : "Shopify product costs"
              }
            />
            <PlRow label="Gross profit" value={r.pl.grossProfit} strong />
            <PlRow label="Payment fees" value={r.pl.paymentFees} minus note={`${r.pl.costs.paymentFeePct}% + $${r.pl.costs.paymentFeeFixed.toFixed(2)}`} />
            <PlRow label="Shipping & packaging" value={r.pl.fulfilment} minus />
            <PlRow label="Ad spend (Meta)" value={r.pl.adSpend} minus note={metaWaiting ? "waiting for Meta" : undefined} />
            {r.pl.expenseLines.map((e) => (
              <PlRow key={e.name} label={e.name} value={e.amount} minus note={e.kind === "monthly" ? "monthly, pro-rated" : "one-time"} />
            ))}
            {!r.pl.expenseLines.length && <PlRow label="Other expenses" value={0} minus note="none added" />}
            <PlRow label="Net profit" value={r.pl.netProfit} strong />
            <div className="flex justify-between text-sm text-ink-3">
              <span>Net margin</span>
              <span className="tabular-nums">{pct(r.pl.netMarginPct)}</span>
            </div>
          </Card>
          <Card title="Revenue by channel" subtitle="Where the order was placed (Shopify sales channel)">
            <BarList rows={r.channels} total={k.revenue} />
          </Card>
          <Card title="Revenue by source" subtitle="Customer's last visit before ordering (Shopify)">
            <BarList rows={r.sources} total={k.revenue} />
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Revenue by campaign (UTM)" subtitle="Shopify orders whose last visit had a UTM campaign" className="lg:col-span-2">
            <Table
              head={["Campaign", "Source / medium", "Orders", "Revenue"]}
              align={["l", "l", "r", "r"]}
              rows={r.utmCampaigns.slice(0, 15).map((c) => [c.name, c.source || "–", c.orders, money(c.revenue, true)])}
              empty="No UTM-tagged orders in this range"
            />
          </Card>
          <Card title="Platform-reported revenue" subtitle="What each platform claims. These overlap with Shopify revenue.">
            <Table
              head={["Source", "Revenue", "Orders"]}
              rows={[
                ["Shopify (actual)", money(k.revenue), count(k.orders)],
                ["Meta ads", metaWaiting ? "waiting" : money(r.meta.purchaseValue), metaWaiting ? "–" : count(r.meta.purchases)],
                ["Klaviyo flows", money(r.klaviyo.flowsRevenue), "–"],
                ["Klaviyo campaigns", money(r.klaviyo.campaignsRevenue), "–"],
              ]}
            />
            <div className="mt-4">
              <Table head={["Meta ad account", "Spend"]} rows={r.meta.accounts.map((a) => [ACCOUNT_NAMES[a.id] ?? a.id, metaWaiting ? "–" : money(a.spend, true)])} />
              {!metaWaiting && (
                <p className="mt-2 text-xs text-ink-3">
                  {count(r.meta.impressions)} impressions · {count(r.meta.clicks)} clicks · CTR {pct(r.meta.ctr, 2)} · CPC {r.meta.cpc ? money(r.meta.cpc, true) : "–"}
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="pt-4">
          <h2 className="text-xl font-semibold">Klaviyo</h2>
          <p className="mt-1 text-sm text-ink-3">Email performance and the Shopify revenue Klaviyo attributes to it, using Klaviyo&apos;s attribution window.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Attributed revenue" value={money(r.klaviyo.attributed)} sub={`${count(r.klaviyo.attributedOrders)} orders · ${pct(r.klaviyo.shareOfShopify)} of Shopify`} />
          <Kpi label="Flows revenue" value={money(r.klaviyo.flowsRevenue)} sub={`${r.klaviyo.liveFlows} live flows`} />
          <Kpi label="Campaigns revenue" value={money(r.klaviyo.campaignsRevenue)} sub={`${r.klaviyo.campaigns.filter((c) => c.sendTime && c.sendTime.slice(0, 10) >= r.from).length} campaigns sent in range`} />
          <Kpi
            label="Email list"
            value={r.klaviyo.lists[0]?.count != null ? count(r.klaviyo.lists[0].count) : "–"}
            sub={r.klaviyo.lists[0] ? `profiles in “${r.klaviyo.lists[0].name}”` : "Lists are loading"}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Top campaigns" subtitle="Revenue in the selected range · recipients, opens and clicks over the campaign's life">
            <Table
              head={["Campaign", "Sent", "Recipients", "Open", "Click", "Revenue"]}
              rows={r.klaviyo.campaigns.slice(0, 15).map((c) => [
                <span key="n" title={c.subject ?? undefined}>
                  {c.name}
                </span>,
                c.sendTime ? new Date(c.sendTime).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ }) : "–",
                c.report ? count(c.report.recipients) : "–",
                c.report?.open_rate != null ? pct(c.report.open_rate * 100) : "–",
                c.report?.click_rate != null ? pct(c.report.click_rate * 100, 2) : "–",
                money(c.revenue, true),
              ])}
              empty="No campaigns sent or earning in this range"
            />
          </Card>
          <Card title="Flows" subtitle="Revenue in the selected range · email stats from the last 30 days">
            <Table
              head={["Flow", "Recipients", "Open", "Click", "Revenue"]}
              rows={r.klaviyo.flows.slice(0, 20).map((f) => [
                <span key="n">
                  {f.name}
                  {f.status && f.status !== "live" && <span className="ml-1.5 text-xs text-ink-3">({f.status})</span>}
                </span>,
                f.report ? count(f.report.recipients) : "–",
                f.report?.open_rate != null ? pct(f.report.open_rate * 100) : "–",
                f.report?.click_rate != null ? pct(f.report.click_rate * 100, 2) : "–",
                money(f.revenue, true),
              ])}
              empty="Flows are loading"
            />
          </Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-1" title="Klaviyo attributed revenue by day" subtitle="Flows + campaigns (hover for the split)">
            <BarChart
              label="Klaviyo attributed revenue by day"
              data={r.klaviyo.daily.map((d) => ({ date: d.date, value: d.flows + d.campaigns, note: `Flows ${money(d.flows)} · Campaigns ${money(d.campaigns)}` }))}
              color="var(--brand-700)"
            />
          </Card>
          <Card title="Lists" className="lg:col-span-1" subtitle={`Profiles per list · updated ${ago(r.sync.klaviyoLists.lastSuccessAt)}`}>
            <Table head={["List", "Profiles"]} rows={r.klaviyo.lists.slice(0, 12).map((l) => [l.name, count(l.count)])} empty="Lists are loading (the first load takes a few minutes)" />
          </Card>
          <Card title="Engaged profiles (segments)" subtitle="Engaged, active, opener and clicker segments first, then the largest others">
            <Table head={["Segment", "Profiles"]} rows={segmentRows.map((s) => [s.name, count(s.count)])} empty="Segments are loading" />
          </Card>
        </div>
      </main>
    </div>
  );
}
