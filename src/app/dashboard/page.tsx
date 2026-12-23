import Link from "next/link";
import Header from "@/components/Header";
import AutoRefresh from "@/components/dash/AutoRefresh";
import BarChart from "@/components/dash/BarChart";
import RangePicker from "@/components/dash/RangePicker";
import { BarList, Card, Kpi, Pill, Table } from "@/components/dash/ui";
import ExpenseForm from "@/app/costs/ExpenseKind";
import { KlaviyoLogo, KlaviyoMark, LedgerIcon, MetaLogo, ShopifyLogo, SummaryIcon } from "@/components/dash/logos";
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

const SECTIONS = {
  overview: { label: "Summary", Icon: SummaryIcon, NavIcon: SummaryIcon },
  pl: { label: "Profit & Loss", Icon: LedgerIcon, NavIcon: LedgerIcon },
  shopify: { label: "Shopify", Icon: ShopifyLogo, NavIcon: ShopifyLogo },
  meta: { label: "Meta Ads", Icon: MetaLogo, NavIcon: MetaLogo },
  klaviyo: { label: "Klaviyo", Icon: KlaviyoLogo, NavIcon: KlaviyoMark },
} as const;
type SectionKey = keyof typeof SECTIONS;

/** One platform or topic per panel, labelled with the platform's own logo. */
function Section({ id, title, sub, right, children }: { id: SectionKey; title: string; sub?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  const { Icon } = SECTIONS[id];
  return (
    <section id={id} className="min-w-0 scroll-mt-16 rounded-xl border border-line-2 bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface px-2 text-ink-2">
            <Icon size={id === "klaviyo" ? 16 : 22} />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
            {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
          </div>
        </div>
        {right}
      </header>
      <div className="space-y-4 p-4 sm:p-5">{children}</div>
    </section>
  );
}

function SectionNav() {
  return (
    <nav aria-label="Dashboard sections" className="sticky top-0 z-20 -mx-4 border-b border-line bg-bg/95 px-4 backdrop-blur sm:-mx-6 sm:px-6">
      <ul className="flex gap-5 overflow-x-auto text-sm [scrollbar-width:none] sm:gap-6">
        {(Object.keys(SECTIONS) as SectionKey[]).map((k) => {
          const { label, NavIcon: Icon } = SECTIONS[k];
          return (
            <li key={k}>
              <a href={`#${k}`} className="flex items-center gap-2 whitespace-nowrap border-b-2 border-transparent py-3 font-medium text-ink-3 hover:border-ink-3 hover:text-ink">
                <Icon size={15} />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function HeroTile({ label, value, sub, tone, source }: { label: string; value: string; sub: React.ReactNode; tone?: "good" | "bad" | "muted"; source?: SectionKey }) {
  const color = tone === "good" ? "text-[#067647]" : tone === "bad" ? "text-[#b42318]" : tone === "muted" ? "text-ink-3" : "text-ink";
  const Icon = source ? SECTIONS[source].NavIcon : null;
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-ink-3">
        {Icon && <Icon size={13} />}
        {label}
      </div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl ${color}`}>{value}</div>
      <div className="mt-1.5 text-xs text-ink-3 sm:text-sm">{sub}</div>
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
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Profit &amp; Loss Dashboard</h1>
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

        <Section id="overview" title="Performance Summary" sub="Key results for the selected period">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <HeroTile
              source="shopify"
              label="Revenue"
              value={money(k.revenue)}
              sub={`Total sales, same as Shopify Analytics · ${count(k.orders)} orders · AOV ${money(k.aov, true)}`}
            />
            <HeroTile
              source="meta"
              label="Ad Spend"
              value={metaWaiting && !otherAdSpend ? "–" : money(k.marketingSpend)}
              sub={otherAdSpend > 0 ? `Meta ${money(k.spend)} + other ads ${money(otherAdSpend)}` : "Meta · LLC + Local"}
              tone={metaWaiting ? "muted" : undefined}
            />
            <HeroTile label="MER" value={ratio(k.mer)} sub="Shopify revenue ÷ total ad spend" tone={k.mer == null ? "muted" : undefined} />
            <HeroTile label="Net Profit" value={money(k.netProfit)} sub={`${pct(k.netMarginPct)} net margin`} tone={k.netProfit >= 0 ? "good" : "bad"} />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Gross Profit" value={money(r.pl.grossProfit)} sub={`${pct(r.pl.grossMarginPct)} gross margin`} />
            <Kpi label="Total Costs" value={money(k.totalCosts)} sub="Product, fees, shipping, ads, expenses" />
            <Kpi label="New Customers" value={count(k.newCustomers)} sub={`${money(k.newCustomerRevenue)} · CAC ${k.cac ? money(k.cac, true) : "–"}`} />
            <Kpi label="Returning Customers" value={count(k.returningCustomers)} sub={`${money(k.returningRevenue)} revenue`} />
          </div>
        </Section>

        <Section
          id="pl"
          title="Profit & Loss Statement"
          sub="Net revenue less cost of goods, fees, advertising and operating expenses"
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
            <PlRow label="Gross Profit" value={r.pl.grossProfit} strong />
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
            <PlRow label="Net Profit" value={r.pl.netProfit} strong />
            <div className="flex justify-between text-sm text-ink-3">
              <span>Net margin</span>
              <span className="tabular-nums">{pct(r.pl.netMarginPct)}</span>
            </div>
          </Card>
            <div className="min-w-0 space-y-4 lg:col-span-3">
              <Card title="Daily Net Profit" subtitle="After product cost, fees, shipping, ad spend and expenses">
                <BarChart label="Net profit by day" data={r.daily.map((d) => ({ date: d.date, value: d.net }))} color="var(--accent-deep)" />
              </Card>
              <details className="group rounded-xl border border-line bg-surface">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                  <span>
                    <span className="block font-semibold text-ink">Add an expense</span>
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
          title="Sales Performance"
          sub="Shopify · primary revenue source, each sale counted once across channels"
          right={<SyncPill name="Shopify" info={r.sync.shopify} connected />}
        >
          <div className="grid gap-4 lg:grid-cols-5">
            <Card title="Revenue by Channel" subtitle="Shopify sales channels" className="lg:col-span-2">
              <BarList rows={r.channels} total={k.revenue} />
            </Card>
            <Card title="Daily Revenue" subtitle="Shopify total sales" className="lg:col-span-3">
              <BarChart label="Revenue by day" data={r.daily.map((d) => ({ date: d.date, value: d.revenue, note: `${d.orders} orders · Meta spend ${money(d.spend)}` }))} />
            </Card>
          </div>
          <p className="pt-1 text-xs font-medium uppercase tracking-wide text-ink-3">Order attribution · last visit before purchase</p>
        <div className="grid gap-4 lg:grid-cols-5">
          <Card title="Revenue by Source" className="lg:col-span-2">
            <BarList rows={r.sources} total={k.ordersRevenue} />
          </Card>
          <Card title="UTM Campaigns" subtitle="Orders whose last visit carried a UTM campaign tag" className="lg:col-span-3">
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
          title="Paid Advertising"
          sub="Meta · The Posh Vault LLC and The Posh Vault - Local, as reported by Meta (purchase value is included in Shopify revenue)"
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
              <Card title="Daily Spend" className="lg:col-span-2">
                <BarChart label="Meta spend by day" data={r.daily.map((d) => ({ date: d.date, value: d.spend }))} color="var(--brand-700)" />
              </Card>
              <Card title="Ad Accounts" className="lg:col-span-3">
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
            <Card title="Campaign Performance" subtitle="Sorted by spend in the selected range">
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
          title="Email Marketing"
          sub="Klaviyo · attributed revenue per Klaviyo's own model (included in Shopify revenue, not added)"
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
          <Card title="Top Campaigns" subtitle="Revenue in range · recipients, open and click rates over the campaign's life">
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
          <Card title="Engaged Segments" subtitle="Engaged, active, opener and clicker segments first">
            <Table head={["Segment", "Profiles"]} rows={segmentRows.map((s) => [s.name, count(s.count)])} empty="Segments are loading" />
          </Card>
        </div>
        </Section>
      </main>
    </div>
  );
}
