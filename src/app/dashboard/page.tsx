import Link from "next/link";
import Header from "@/components/Header";
import AutoRefresh from "@/components/dash/AutoRefresh";
import BarChart from "@/components/dash/BarChart";
import RangePicker from "@/components/dash/RangePicker";
import { BarList, Card, Kpi, Pill, Table } from "@/components/dash/ui";
import ExpenseForm from "@/app/costs/ExpenseKind";
import { requireUser } from "@/lib/auth";
import { resolveRange, TZ } from "@/lib/dates";
import { ago, count, money, pct, prettyDay, ratio } from "@/lib/format";
import { getReport, type Report } from "@/lib/report";

export const dynamic = "force-dynamic";

const ACCOUNT_NAMES: Record<string, string> = {
  act_1606178020694099: "The Posh Vault LLC",
  act_2347127405851217: "The Posh Vault - Local",
};
const inputCls = "mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none";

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

function expenseRule(kind: string, rate: number, units: number) {
  switch (kind) {
    case "one_time": return "one-time";
    case "daily": return `${money(rate, true)} a day`;
    case "per_item": return `${money(rate, true)} × ${units} items sold`;
    case "per_order": return `${money(rate, true)} per order`;
    case "pct_sales": return `${rate}% of net sales`;
    default: return "monthly, pro-rated";
  }
}

function PlRow({ label, value, strong, minus, note, sub }: { label: string; value: number; strong?: boolean; minus?: boolean; note?: string; sub?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 text-sm ${sub ? "py-0.5 pl-4 text-xs text-ink-3" : "py-1.5"} ${strong ? "border-t border-line font-semibold text-ink" : sub ? "" : "text-ink-2"}`}>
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

const THEMES = {
  overview: { mark: "Σ", markBg: "#0077b5", tint: "#f2f8fc", line: "#cfe3f0" },
  pl: { mark: "$", markBg: "#003e5c", tint: "#f3f6f8", line: "#d5dee4" },
  shopify: { mark: "S", markBg: "#2f7d32", tint: "#f3f8f2", line: "#d3e6d1" },
  meta: { mark: "M", markBg: "#1a5fd6", tint: "#f2f6fd", line: "#d2def5" },
  klaviyo: { mark: "K", markBg: "#2b2b2b", tint: "#f5f5f4", line: "#e0dfdc" },
} as const;
type Theme = keyof typeof THEMES;

/** One platform or topic per panel: colored header band + tinted body, so sections are easy to tell apart. */
function Section({ id, theme, title, sub, right, children }: { id: string; theme: Theme; title: string; sub?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  const t = THEMES[theme];
  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-2xl border bg-surface shadow-sm" style={{ borderColor: t.line }}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4" style={{ borderColor: t.line, background: t.tint }}>
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base font-bold text-white" style={{ background: t.markBg }} aria-hidden>
            {t.mark}
          </span>
          <div>
            <h2 className="text-lg font-semibold leading-tight">{title}</h2>
            {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
          </div>
        </div>
        {right}
      </header>
      <div className="space-y-4 p-4 sm:p-5" style={{ background: `linear-gradient(${t.tint}, #fff 240px)` }}>
        {children}
      </div>
    </section>
  );
}

function SectionNav() {
  const items: { id: string; label: string; theme: Theme }[] = [
    { id: "overview", label: "Overview", theme: "overview" },
    { id: "pl", label: "Profit & loss", theme: "pl" },
    { id: "shopify", label: "Shopify", theme: "shopify" },
    { id: "meta", label: "Meta ads", theme: "meta" },
    { id: "klaviyo", label: "Klaviyo", theme: "klaviyo" },
  ];
  return (
    <nav aria-label="Dashboard sections" className="sticky top-0 z-20 -mx-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
      <ul className="flex gap-1 overflow-x-auto text-sm">
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} className="flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-ink-2 hover:bg-surface hover:text-ink">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: THEMES[i.theme].markBg }} />
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function HeroTile({ label, value, sub, tone, source }: { label: string; value: string; sub: React.ReactNode; tone?: "good" | "bad" | "muted"; source: Theme }) {
  const color = tone === "good" ? "text-[#067647]" : tone === "bad" ? "text-[#b42318]" : tone === "muted" ? "text-ink-3" : "text-ink";
  const t = THEMES[source];
  return (
    <div className="rounded-xl border border-line bg-surface p-5" style={{ borderTop: `3px solid ${t.markBg}` }}>
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-3">{label}</div>
      <div className={`mt-2 text-3xl font-semibold tabular-nums ${color}`}>{value}</div>
      <div className="mt-1.5 text-sm text-ink-3">{sub}</div>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const range = resolveRange(sp);
  const r = await getReport(range.from, range.to);
  const k = r.kpis;
  const m = r.meta;
  const metaWaiting = !m.connected;
  const sameDay = range.from === range.to;
  const coverageGap = r.shopifyEarliest && range.from < r.shopifyEarliest;
  const shopifyBlocked = !!r.sync.shopify.lastError?.includes("protected-customer-data") && !r.sync.shopify.lastSuccessAt;
  const segmentRows = [...r.klaviyo.engaged, ...r.klaviyo.segments.filter((s) => !r.klaviyo.engaged.includes(s))].slice(0, 10);
  const otherAdSpend = k.marketingSpend - k.spend;
  const backUrl = `/dashboard?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString()}`;

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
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
        {shopifyBlocked && (
          <p className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-2 text-sm text-[#93370d]">
            Shopify revenue is not in yet. Shopify still needs to allow the app to read orders (Protected customer data, Level 1). It fills in automatically once allowed.
          </p>
        )}
        {coverageGap && !shopifyBlocked && (
          <p className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-2 text-sm text-[#93370d]">
            Shopify orders are available from {prettyDay(r.shopifyEarliest!, true)} onward (the app can read the last 60 days), so earlier days show no revenue.
          </p>
        )}

        <SectionNav />

        <Section id="overview" theme="overview" title="At a glance" sub="The four numbers that matter. The colored edge shows where each one comes from.">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <HeroTile
              source="shopify"
              label="Revenue · Shopify"
              value={money(k.revenue)}
              sub={`Total sales, same as Shopify Analytics · ${count(k.orders)} orders · AOV ${money(k.aov, true)}`}
            />
            <HeroTile
              source="meta"
              label="Ad spend · Meta + other"
              value={metaWaiting && !otherAdSpend ? "–" : money(k.marketingSpend)}
              sub={otherAdSpend > 0 ? `Meta ${money(k.spend)} + other ads ${money(otherAdSpend)}` : "Meta · LLC + Local"}
              tone={metaWaiting ? "muted" : undefined}
            />
            <HeroTile source="overview" label="MER" value={ratio(k.mer)} sub="Shopify revenue ÷ total ad spend" tone={k.mer == null ? "muted" : undefined} />
            <HeroTile source="pl" label="Net profit · P&L" value={money(k.netProfit)} sub={`${pct(k.netMarginPct)} net margin`} tone={k.netProfit >= 0 ? "good" : "bad"} />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Gross profit" value={money(r.pl.grossProfit)} sub={`${pct(r.pl.grossMarginPct)} gross margin`} />
            <Kpi label="Total costs" value={money(k.totalCosts)} sub="Product, fees, shipping, ads, expenses" />
            <Kpi label="New customers" value={count(k.newCustomers)} sub={`${money(k.newCustomerRevenue)} · CAC ${k.cac ? money(k.cac, true) : "–"}`} />
            <Kpi label="Returning customers" value={count(k.returningCustomers)} sub={`${money(k.returningRevenue)} revenue`} />
          </div>
        </Section>

        <Section
          id="pl"
          theme="pl"
          title="Profit & loss"
          sub="Real net profit for the selected range: Shopify revenue minus product cost, fees, ad spend and your expenses"
          right={
            <Link href="/costs" className="rounded-md border border-line-2 bg-surface px-3 py-1.5 text-sm font-medium text-brand hover:border-brand">
              Edit costs &amp; expenses
            </Link>
          }
        >
          <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <PlRow label="Gross sales" value={r.pl.gross} />
            <PlRow label="Discounts" value={r.pl.discounts} minus />
            <PlRow label="Returns" value={r.pl.returns} minus />
            <PlRow label="Net sales" value={r.pl.netSales} strong />
            <PlRow label="Shipping charged" value={r.pl.shipping} />
            <PlRow label="Net revenue" value={r.pl.netRevenue} strong note="excl. tax" />
            <PlRow
              label="Cost of goods"
              value={r.pl.cogs}
              minus
              note={r.pl.costs.cogsMode === "margin" ? `estimated at ${r.pl.costs.fallbackMarginPct}% blended margin` : undefined}
            />
            {r.pl.costs.cogsMode !== "margin" && (
              <>
                <PlRow sub label="From Shopify (cost per item)" value={r.pl.cogsShopify} minus />
                <PlRow
                  sub
                  label={`Estimated, ${r.pl.cogsEstimatedOrders} order${r.pl.cogsEstimatedOrders === 1 ? "" : "s"} with no cost in Shopify`}
                  value={r.pl.cogsEstimated}
                  minus
                  note={r.pl.cogsEstimated ? `${money(r.pl.uncostedSales, true)} of sales at ${r.pl.costs.fallbackMarginPct}% margin` : undefined}
                />
              </>
            )}
            <PlRow label="Gross profit" value={r.pl.grossProfit} strong />
            <PlRow
              label="Payment fees"
              value={r.pl.paymentFees}
              minus
              note={`${r.pl.costs.paymentFeePct}% + $${r.pl.costs.paymentFeeFixed.toFixed(2)}${r.pl.costs.feeIsDefault.paymentFeePct && r.pl.costs.feeIsDefault.paymentFeeFixed ? " (default)" : ""}`}
            />
            <PlRow
              label="Shipping & packaging"
              value={r.pl.fulfilment}
              minus
              note={
                r.pl.costs.feeIsDefault.shippingCostPerOrder && r.pl.costs.feeIsDefault.packagingPerOrder
                  ? "not set yet"
                  : `$${(r.pl.costs.shippingCostPerOrder + r.pl.costs.packagingPerOrder).toFixed(2)} per order`
              }
            />
            <PlRow label="Meta ad spend" value={r.pl.adSpend} minus note={metaWaiting ? "waiting for Meta" : undefined} />
            {r.pl.expenseLines.map((e) => (
              <PlRow key={e.name + e.category} label={e.name} value={e.amount} minus note={`${e.category} · ${expenseRule(e.kind, e.rate, r.pl.unitsSold)}`} />
            ))}
            {!r.pl.expenseLines.length && <PlRow label="Other expenses" value={0} minus note="none added yet" />}
            <PlRow label="Net profit" value={r.pl.netProfit} strong />
            <div className="flex justify-between text-sm text-ink-3">
              <span>Net margin</span>
              <span className="tabular-nums">{pct(r.pl.netMarginPct)}</span>
            </div>
          </Card>
            <div className="space-y-4 lg:col-span-3">
              <Card title="Net profit by day" subtitle="After product cost, fees, shipping, ad spend and expenses">
                <BarChart label="Net profit by day" data={r.daily.map((d) => ({ date: d.date, value: d.net }))} color="var(--accent-deep)" />
              </Card>
              <details className="group rounded-xl border border-line bg-surface">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                  <span>
                    <span className="block font-semibold text-ink">+ Add an expense</span>
                    <span className="block text-xs text-ink-3">Monthly, daily, per item (e.g. authentication), per order, % of sales or one-off</span>
                  </span>
                  <span className="text-sm text-brand group-open:hidden">Open</span>
                  <span className="hidden text-sm text-ink-3 group-open:inline">Close</span>
                </summary>
                <div className="border-t border-line px-5 py-4">
                  <ExpenseForm inputClass={inputCls} backUrl={backUrl} compact />
                </div>
              </details>
            </div>
          </div>
        </Section>

        <Section
          id="shopify"
          theme="shopify"
          title="Shopify"
          sub="The main source of revenue. Every channel adds up to total revenue, each sale counted once."
          right={<SyncPill name="Shopify" info={r.sync.shopify} connected />}
        >
          <div className="grid gap-4 lg:grid-cols-5">
            <Card title="Revenue by channel" subtitle="Shopify sales channels" className="lg:col-span-2">
              <BarList rows={r.channels} total={k.revenue} color={THEMES.shopify.markBg} />
            </Card>
            <Card title="Revenue by day" subtitle="Shopify total sales" className="lg:col-span-3">
              <BarChart label="Revenue by day" color={THEMES.shopify.markBg} data={r.daily.map((d) => ({ date: d.date, value: d.revenue, note: `${d.orders} orders · Meta spend ${money(d.spend)}` }))} />
            </Card>
          </div>
          <p className="pt-1 text-xs font-medium uppercase tracking-wide text-ink-3">Where orders came from · last visit before ordering</p>
        <div className="grid gap-4 lg:grid-cols-5">
          <Card title="Revenue by source" className="lg:col-span-2">
            <BarList rows={r.sources} total={k.ordersRevenue} color={THEMES.shopify.markBg} />
          </Card>
          <Card title="Revenue by UTM campaign" subtitle="Orders whose last visit carried a UTM campaign tag" className="lg:col-span-3">
            <Table
              head={["Campaign", "Source / medium", "Orders", "Revenue"]}
              align={["l", "l", "r", "r"]}
              rows={r.utmCampaigns.slice(0, 12).map((c) => [c.name, c.source || "–", c.orders, money(c.revenue, true)])}
              empty="No UTM-tagged orders in this range"
            />
          </Card>
        </div>

        </Section>

        <Section
          id="meta"
          theme="meta"
          title="Meta ads"
          sub="The Posh Vault LLC + The Posh Vault - Local, as Meta reports them. Meta's purchase value is already inside Shopify revenue."
          right={<SyncPill name="Meta" info={r.sync.meta} connected={m.connected} waiting="waiting for access token" />}
        >
        {metaWaiting ? (
          <p className="text-sm text-ink-3">Waiting for the Meta access token.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Kpi label="Spend" value={money(m.totals.spend)} />
              <Kpi label="Purchases (Meta)" value={count(m.totals.purchases)} sub={`${money(m.totals.purchaseValue)} value`} />
              <Kpi label="ROAS (Meta)" value={ratio(m.totals.roas)} sub={`MER ${ratio(k.mer)}`} />
              <Kpi label="Cost per purchase" value={m.totals.cpa ? money(m.totals.cpa, true) : "–"} />
              <Kpi label="CPM" value={m.totals.cpm ? money(m.totals.cpm, true) : "–"} sub={`${count(m.totals.impressions)} impressions`} />
              <Kpi label="CTR" value={pct(m.totals.ctr, 2)} sub={`CPC ${m.totals.cpc ? money(m.totals.cpc, true) : "–"} · ${count(m.totals.clicks)} clicks`} />
            </div>
            <div className="grid gap-4 lg:grid-cols-5">
              <Card title="Spend by day" className="lg:col-span-2">
                <BarChart label="Meta spend by day" data={r.daily.map((d) => ({ date: d.date, value: d.spend }))} color={THEMES.meta.markBg} />
              </Card>
              <Card title="By ad account" className="lg:col-span-3">
                <Table
                  head={["Account", "Spend", "Purchases", "Value", "ROAS", "CPA", "CTR"]}
                  rows={m.accounts.map((a) => [
                    ACCOUNT_NAMES[a.id] ?? a.id,
                    money(a.spend, true),
                    count(a.purchases),
                    money(a.purchaseValue),
                    ratio(a.roas),
                    a.cpa ? money(a.cpa, true) : "–",
                    pct(a.ctr, 2),
                  ])}
                />
              </Card>
            </div>
            <Card title="Campaigns" subtitle="Sorted by spend in the selected range">
              <Table
                head={["Campaign", "Account", "Spend", "Purchases", "Value", "ROAS", "CPA", "CPM", "CTR"]}
                rows={m.campaigns.slice(0, 20).map((c) => [
                  c.name,
                  ACCOUNT_NAMES[c.accountId]?.replace("The Posh Vault", "").replace(/^ -? ?/, "") || c.accountId,
                  money(c.spend, true),
                  count(c.purchases),
                  money(c.purchaseValue),
                  ratio(c.roas),
                  c.cpa ? money(c.cpa, true) : "–",
                  c.cpm ? money(c.cpm, true) : "–",
                  pct(c.ctr, 2),
                ])}
                empty={r.sync.metaCampaigns.lastSuccessAt ? "No campaign spend in this range" : "Campaigns are loading"}
              />
            </Card>
          </>
        )}

        </Section>

        <Section
          id="klaviyo"
          theme="klaviyo"
          title="Klaviyo email"
          sub="Revenue Klaviyo credits to emails (its own attribution). Already inside Shopify revenue, never added on top."
          right={<SyncPill name="Klaviyo" info={r.sync.klaviyo} connected={r.klaviyo.connected} />}
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Attributed revenue" value={money(r.klaviyo.attributed)} sub={`${pct(r.klaviyo.shareOfShopify)} of Shopify revenue`} />
          <Kpi label="Flows" value={money(r.klaviyo.flowsRevenue)} sub={`${r.klaviyo.liveFlows} live flows`} />
          <Kpi label="Campaigns" value={money(r.klaviyo.campaignsRevenue)} sub={`${r.klaviyo.campaigns.filter((c) => c.sendTime && c.sendTime.slice(0, 10) >= r.from).length} sent in range`} />
          <Kpi
            label="Email list"
            value={r.klaviyo.lists[0]?.count != null ? count(r.klaviyo.lists[0].count) : "–"}
            sub={r.klaviyo.lists[0] ? `profiles in “${r.klaviyo.lists[0].name}”` : "Lists are loading"}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Top campaigns" subtitle="Revenue in range · recipients, open and click rates over the campaign's life">
            <Table
              head={["Campaign", "Sent", "Recipients", "Open", "Click", "Revenue"]}
              rows={r.klaviyo.campaigns.slice(0, 10).map((c) => [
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
          <Card title="Flows" subtitle="Revenue in range · email stats from the last 30 days">
            <Table
              head={["Flow", "Recipients", "Open", "Click", "Revenue"]}
              rows={r.klaviyo.flows.slice(0, 10).map((f) => [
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
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Lists" subtitle={`Profiles per list · updated ${ago(r.sync.klaviyoLists.lastSuccessAt)}`}>
            <Table head={["List", "Profiles"]} rows={r.klaviyo.lists.slice(0, 10).map((l) => [l.name, count(l.count)])} empty="Lists are loading (the first load takes a few minutes)" />
          </Card>
          <Card title="Engaged profiles" subtitle="Engaged, active, opener and clicker segments first">
            <Table head={["Segment", "Profiles"]} rows={segmentRows.map((s) => [s.name, count(s.count)])} empty="Segments are loading" />
          </Card>
        </div>
        </Section>
      </main>
    </div>
  );
}
