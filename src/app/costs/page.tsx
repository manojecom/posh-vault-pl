import Header from "@/components/Header";
import { Card } from "@/components/dash/ui";
import { requireUser } from "@/lib/auth";
import { EXPENSE_KINDS, getCosts, getExpenses, type ExpenseRow } from "@/lib/costs";
import { money, prettyDay } from "@/lib/format";
import { deleteExpense, saveCosts } from "./actions";
import ExpenseForm from "./ExpenseKind";

export const dynamic = "force-dynamic";

const input = "mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none";

/** "Shows on the dashboard as …" line under each setting, so it's clear where a number ends up. */
function UsedIn({ children }: { children: React.ReactNode }) {
  return (
    <span className="mt-1 block text-xs text-brand-700">
      <span className="font-medium">On the dashboard:</span> {children}
    </span>
  );
}

function Field({ label, name, value, suffix, help, used }: { label: string; name: string; value: number; suffix?: string; help?: string; used?: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-ink">{label}</span>
      <div className="relative">
        <input name={name} defaultValue={value} inputMode="decimal" className={input} />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-3">{suffix}</span>}
      </div>
      {help && <span className="mt-1 block text-xs text-ink-3">{help}</span>}
      {used && <UsedIn>{used}</UsedIn>}
    </label>
  );
}

function describeExpense(e: ExpenseRow) {
  const range = `${e.startDate ? ` from ${prettyDay(e.startDate, true)}` : ""}${e.endDate ? ` until ${prettyDay(e.endDate, true)}` : ""}`;
  switch (e.kind) {
    case "one_time":
      return { rate: money(e.amount, true), when: `One-time on ${prettyDay(e.date!, true)}` };
    case "pct_sales":
      return { rate: `${e.amount}%`, when: `Of net sales, every day${range}` };
    case "per_item":
      return { rate: `${money(e.amount, true)} / item`, when: `For every item sold${range}` };
    case "per_order":
      return { rate: `${money(e.amount, true)} / order`, when: `For every order${range}` };
    case "daily":
      return { rate: `${money(e.amount, true)} / day`, when: `Every day${range}` };
    default:
      return { rate: `${money(e.amount, true)} / mo`, when: `Every month, spread per day${range}` };
  }
}

const STEPS = [
  { label: "Net revenue", note: "from Shopify, automatic" },
  { label: "− Cost of goods", note: "section 1" },
  { label: "= Gross profit", note: "" },
  { label: "− Fees & fulfilment", note: "section 2" },
  { label: "− Meta ad spend", note: "from Meta, automatic" },
  { label: "− Extra expenses", note: "section 3" },
  { label: "= Net profit", note: "" },
];

export default async function CostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const [c, expenses] = await Promise.all([getCosts(), getExpenses()]);
  const updated = c.updatedAt
    ? `Last changed ${c.updatedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}${c.updatedBy ? ` by ${c.updatedBy}` : ""}`
    : undefined;

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold">Costs &amp; expenses</h1>
          <p className="mt-1 text-sm text-ink-3">
            Revenue and Meta spend come in automatically. Everything on this page is what only you know: what the products cost you, per-order fees, and other running costs. The dashboard uses these to turn revenue into real net profit for any date range.
          </p>
        </div>

        <section aria-label="How the numbers flow" className="rounded-xl border border-line bg-surface p-4">
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-ink-3">How the dashboard P&amp;L is built</p>
          <ol className="flex flex-wrap items-stretch gap-2 text-sm">
            {STEPS.map((s) => (
              <li key={s.label} className={`rounded-lg border px-3 py-1.5 ${s.label.startsWith("=") ? "border-brand bg-mist font-semibold" : "border-line"}`}>
                <span>{s.label}</span>
                {s.note && <span className="block text-xs font-normal text-ink-3">{s.note}</span>}
              </li>
            ))}
          </ol>
        </section>

        {sp.saved && <p className="rounded-lg border border-[#abefc6] bg-[#ecfdf3] px-4 py-2 text-sm text-[#067647]">Saved. The dashboard uses the new numbers right away.</p>}
        {sp.error && (
          <p className="rounded-lg border border-[#fecdca] bg-[#fef3f2] px-4 py-2 text-sm text-[#b42318]">
            {sp.error === "date" ? "A one-time expense needs a date." : sp.error === "pct" ? "A % of sales expense must be 100% or less." : "Please give the expense a name and an amount above zero."}
          </p>
        )}

        <form action={saveCosts} className="space-y-6">
          <Card title="1. Cost of goods (what the items cost you)" subtitle={updated}>
            <p className="-mt-2 mb-4 text-sm text-ink-2">
              Shows on the dashboard as the <b>Cost of goods</b> line in the P&amp;L, split into &quot;From Shopify&quot; and &quot;Estimated&quot;. It is taken off net revenue to give <b>Gross profit</b>, and from there flows into <b>Net profit</b>.
            </p>
            <fieldset>
              <legend className="text-sm font-medium text-ink">Where product costs come from</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                  <input type="radio" name="cogsMode" value="shopify" defaultChecked={c.cogsMode === "shopify"} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium">Shopify &quot;Cost per item&quot; (recommended)</span>
                    <span className="mt-0.5 block text-xs text-ink-3">Uses the real cost saved on each product in Shopify. Only items with no cost are estimated with the blended margin below.</span>
                  </span>
                </label>
                <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                  <input type="radio" name="cogsMode" value="margin" defaultChecked={c.cogsMode === "margin"} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium">Blended margin for everything</span>
                    <span className="mt-0.5 block text-xs text-ink-3">Ignores Shopify costs and estimates every sale with the blended margin below.</span>
                  </span>
                </label>
              </div>
            </fieldset>

            <fieldset className="mt-5">
              <legend className="text-sm font-medium text-ink">Gross margin by business model</legend>
              <div className="mt-2 rounded-lg bg-mist px-3 py-2 text-xs text-ink-2">
                <b>Gross margin</b> is the share of the sale price you keep after paying for the item itself. Example: a bag sells for $1,000 at a 45% margin, so it cost you $550 and you keep $450 before fees, ads and other expenses.
                It is only used for items that have no cost in Shopify (or for all sales if you pick &quot;Blended margin for everything&quot;).
              </div>
              <div className="mt-3 overflow-hidden rounded-lg border border-line">
                <div className="grid grid-cols-[1fr_7rem_7rem] gap-3 bg-mist px-3 py-2 text-xs font-medium text-ink-3">
                  <span>Business model</span>
                  <span>Gross margin</span>
                  <span>Share of sales</span>
                </div>
                {[
                  { label: "Direct buyouts", help: "You pay 55% of the expected resale value", m: "marginBuyoutPct", x: "mixBuyoutPct", mv: c.marginBuyoutPct, xv: c.mixBuyoutPct },
                  { label: "Consignment", help: "Your commission on the sale", m: "marginConsignPct", x: "mixConsignPct", mv: c.marginConsignPct, xv: c.mixConsignPct },
                  { label: "Vendor inventory", help: "Average margin on stock bought from vendors", m: "marginVendorPct", x: "mixVendorPct", mv: c.marginVendorPct, xv: c.mixVendorPct },
                ].map((row) => (
                  <div key={row.m} className="grid grid-cols-[1fr_7rem_7rem] items-center gap-3 border-t border-line px-3 py-2 text-sm">
                    <span>
                      <span className="font-medium">{row.label}</span>
                      <span className="block text-xs text-ink-3">{row.help}</span>
                    </span>
                    <div className="relative">
                      <input name={row.m} defaultValue={row.mv} inputMode="decimal" aria-label={`${row.label} gross margin`} className={input + " mt-0"} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3">%</span>
                    </div>
                    <div className="relative">
                      <input name={row.x} defaultValue={row.xv} inputMode="decimal" aria-label={`${row.label} share of sales`} className={input + " mt-0"} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3">%</span>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-line bg-mist px-3 py-2 text-sm">
                  <span className="font-medium">Blended margin used for estimates</span>
                  <span className="font-semibold tabular-nums">{c.fallbackMarginPct}%</span>
                </div>
              </div>
              <p className="mt-1 text-xs text-ink-3">
                &quot;Share of sales&quot; is roughly how much of your revenue each model brings in. The shares are used as weights, so they don&apos;t need to add up to exactly 100. Equal shares give a simple average.
              </p>
              <UsedIn>P&amp;L › Cost of goods › &quot;Estimated&quot; line, which shows the margin used and how many orders were estimated.</UsedIn>
            </fieldset>
          </Card>

          <Card title="2. Fees & fulfilment (charged on every order)">
            <p className="-mt-2 mb-4 text-sm text-ink-2">These are worked out automatically from the number of orders and sales in the date range you pick, and taken off gross profit.</p>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Payment fee"
                name="paymentFeePct"
                value={c.paymentFeePct}
                suffix="%"
                help="The card processing rate. Shopify Payments online is usually 2.9%."
                used={<>P&amp;L › Payment fees (this % × total sales).</>}
              />
              <Field
                label="Fixed fee per order"
                name="paymentFeeFixed"
                value={c.paymentFeeFixed}
                suffix="$"
                help="The flat part of the card fee, usually $0.30 per order."
                used={<>P&amp;L › Payment fees (this × number of orders).</>}
              />
              <Field
                label="Shipping cost per order"
                name="shippingCostPerOrder"
                value={c.shippingCostPerOrder}
                suffix="$"
                help="What you pay the carrier on average. (What the customer pays for shipping is already in revenue.)"
                used={<>P&amp;L › Shipping &amp; packaging (this × number of orders).</>}
              />
              <Field
                label="Packaging per order"
                name="packagingPerOrder"
                value={c.packagingPerOrder}
                suffix="$"
                help="Boxes, dust bags, tissue, inserts."
                used={<>P&amp;L › Shipping &amp; packaging (this × number of orders).</>}
              />
            </div>
            <button className="mt-5 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Save sections 1 and 2</button>
          </Card>
        </form>

        <Card title="3. Extra expenses (everything else you pay for)">
          <p className="-mt-2 mb-3 text-sm text-ink-2">
            Each expense shows as its own line in the P&amp;L, under Meta ad spend, and is taken off net profit. Pick the type that matches how you are charged; the dashboard works out the cost for whatever date range is selected.
          </p>
          <div className="mb-4 grid gap-2 text-xs sm:grid-cols-2">
            {Object.entries(EXPENSE_KINDS).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-line px-3 py-2">
                <span className="font-medium text-ink">{v.label}</span>
                <span className="block text-ink-3">{v.help}</span>
              </div>
            ))}
          </div>
          <p className="mb-5 text-xs text-ink-3">
            The &quot;Other ad spend&quot; category (e.g. Google or TikTok ads) also counts in <b>Ad spend</b> and <b>MER</b> at the top of the dashboard. Per item counts every product sold; custom items without a product (like a shipping add-on) are not counted.
          </p>
          {expenses.length > 0 && (
            <ul className="mb-5 divide-y divide-line rounded-lg border border-line">
              {expenses.map((e) => {
                const d = describeExpense(e);
                return (
                  <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <div>
                      <div className="font-medium text-ink">
                        {e.name} <span className="ml-1 rounded bg-mist px-1.5 py-0.5 text-xs font-normal text-ink-2">{e.category}</span>
                      </div>
                      <div className="text-xs text-ink-3">{d.when}</div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="whitespace-nowrap tabular-nums">{d.rate}</span>
                      <form action={deleteExpense}>
                        <input type="hidden" name="id" value={e.id} />
                        <button className="text-xs text-ink-3 hover:text-[#b42318]">Remove</button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <ExpenseForm inputClass={input} />
        </Card>
      </main>
    </div>
  );
}
