import Link from "next/link";
import Header from "@/components/Header";
import { Card } from "@/components/dash/ui";
import { requireUser } from "@/lib/auth";
import { FEE_DEFAULTS, getCosts, getExpenses, type ExpenseRow } from "@/lib/costs";
import { money, prettyDay } from "@/lib/format";
import { deleteExpense, saveCosts } from "./actions";
import ExpenseForm from "./ExpenseKind";

export const dynamic = "force-dynamic";

const input = "mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none";

function FeeField({ label, name, value, isDefault, def, suffix, help }: { label: string; name: string; value: number; isDefault: boolean; def: number; suffix: string; help: string }) {
  const defText = suffix === "%" ? `${def}%` : `$${def.toFixed(2)}`;
  return (
    <label className="block text-sm">
      <span className="flex items-center justify-between gap-2">
        <span className="font-medium text-ink">{label}</span>
        {isDefault ? (
          <span className="rounded-full bg-[#fef6e7] px-2 py-0.5 text-xs font-medium text-[#93370d]">Default {defText}</span>
        ) : (
          <span className="rounded-full bg-[#ecfdf3] px-2 py-0.5 text-xs font-medium text-[#067647]">Your value</span>
        )}
      </span>
      <div className="relative">
        <input name={name} defaultValue={isDefault ? "" : value} placeholder={`${def} (default)`} inputMode="decimal" className={input} />
        <span className="pointer-events-none absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-3">{suffix}</span>
      </div>
      <span className="mt-1 block text-xs text-ink-3">{help}</span>
    </label>
  );
}

function describeExpense(e: ExpenseRow) {
  const range = `${e.startDate ? ` from ${prettyDay(e.startDate, true)}` : ""}${e.endDate ? ` until ${prettyDay(e.endDate, true)}` : ""}`;
  switch (e.kind) {
    case "one_time":
      return { rate: money(e.amount, true), when: `One-time, ${prettyDay(e.date!, true)}` };
    case "pct_sales":
      return { rate: `${e.amount}%`, when: `% of net sales${range}` };
    case "per_item":
      return { rate: `${money(e.amount, true)} / item`, when: `Per item sold${range}` };
    case "per_order":
      return { rate: `${money(e.amount, true)} / order`, when: `Per order${range}` };
    case "daily":
      return { rate: `${money(e.amount, true)} / day`, when: `Daily${range}` };
    default:
      return { rate: `${money(e.amount, true)} / mo`, when: `Monthly${range}` };
  }
}

export default async function CostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const tab = sp.tab === "expenses" ? "expenses" : "costs";
  const [c, expenses] = await Promise.all([getCosts(), getExpenses()]);

  const sources = [
    { item: "Revenue, orders, channels", from: "Shopify, automatic", missing: "—", shows: "Revenue tile, P&L: Net revenue" },
    { item: "Ad spend", from: "Meta (LLC + Local), automatic", missing: "Shows “waiting for Meta”", shows: "Ad spend, MER, P&L: Meta ad spend" },
    {
      item: "Product cost",
      from: "Shopify “Cost per item” on each product",
      missing: `Estimated with the blended margin below (now ${c.fallbackMarginPct}%)`,
      shows: "P&L: Cost of goods, split “From Shopify” / “Estimated”",
    },
    { item: "Payment fees", from: "Your rate below", missing: "Default 2.9% + $0.30 (badge says “Default”)", shows: "P&L: Payment fees" },
    { item: "Shipping & packaging", from: "Your cost per order below", missing: "Default $0, not counted", shows: "P&L: Shipping & packaging" },
    { item: "Other running costs", from: "Step 2: Extra expenses", missing: "Not counted", shows: "P&L: one line each, above Net profit" },
  ];

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-semibold">Costs &amp; expenses</h1>
          <p className="mt-1 text-sm text-ink-3">Two steps. Both feed the P&amp;L on the dashboard and turn revenue into net profit.</p>
        </div>
        <nav className="grid gap-3 sm:grid-cols-2" aria-label="Costs sections">
          {[
            { key: "costs", href: "/costs", step: "1", title: "Product costs & fees", body: `Margins and per-order fees. Blended margin ${c.fallbackMarginPct}%.` },
            {
              key: "expenses",
              href: "/costs?tab=expenses",
              step: "2",
              title: "Extra expenses",
              body: expenses.length ? `${expenses.length} added: team, apps, authentication, other ads…` : "None added yet. Add team, apps, authentication per bag, other ads…",
            },
          ].map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex gap-3 rounded-xl border-2 p-4 transition ${tab === t.key ? "border-brand bg-surface shadow-sm" : "border-line bg-surface/60 hover:border-brand/50"}`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${tab === t.key ? "bg-brand text-white" : "bg-mist text-brand"}`}>{t.step}</span>
              <span>
                <span className="block font-semibold text-ink">{t.title}</span>
                <span className="block text-xs text-ink-3">{t.body}</span>
              </span>
            </Link>
          ))}
        </nav>

        {sp.saved && <p className="rounded-lg border border-[#abefc6] bg-[#ecfdf3] px-4 py-2 text-sm text-[#067647]">Saved. The dashboard uses it right away.</p>}
        {sp.error && (
          <p className="rounded-lg border border-[#fecdca] bg-[#fef3f2] px-4 py-2 text-sm text-[#b42318]">
            {sp.error === "date" ? "A one-time expense needs a date." : sp.error === "pct" ? "A % of sales expense must be 100% or less." : "Please give the expense a name and an amount above zero."}
          </p>
        )}

        {tab === "costs" ? (
          <>
            <Card title="Where each number comes from">
              <ul className="-mx-4 divide-y divide-line border-t border-line text-sm sm:hidden">
                {sources.map((s) => (
                  <li key={s.item} className="space-y-1 px-4 py-3">
                    <div className="font-medium text-ink">{s.item}</div>
                    <div className="text-ink-2"><span className="text-xs text-ink-3">From: </span>{s.from}</div>
                    <div className="text-ink-2"><span className="text-xs text-ink-3">If not available: </span>{s.missing}</div>
                    <div className="text-ink-2"><span className="text-xs text-ink-3">Shown on: </span>{s.shows}</div>
                  </li>
                ))}
              </ul>
              <div className="-mx-5 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-ink-3">
                    <tr className="border-b border-line">
                      <th className="px-5 py-2 font-medium">Number</th>
                      <th className="px-3 py-2 font-medium">Taken from</th>
                      <th className="px-3 py-2 font-medium">If not available</th>
                      <th className="px-5 py-2 font-medium">Shown on dashboard</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((s) => (
                      <tr key={s.item} className="border-b border-line align-top last:border-0">
                        <td className="px-5 py-2 font-medium">{s.item}</td>
                        <td className="px-3 py-2 text-ink-2">{s.from}</td>
                        <td className="px-3 py-2 text-ink-2">{s.missing}</td>
                        <td className="px-5 py-2 text-ink-2">{s.shows}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <form action={saveCosts} className="space-y-5">
              <Card title="Product cost" subtitle="Gross margin = the share of the sale price you keep after paying for the item. A $1,000 bag at 45% cost you $550.">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                    <input type="radio" name="cogsMode" value="shopify" defaultChecked={c.cogsMode === "shopify"} className="mt-0.5 accent-[var(--brand)]" />
                    <span>
                      <span className="font-medium">Shopify cost per item</span>
                      <span className="block text-xs text-ink-3">Recommended. Margin below only fills gaps.</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                    <input type="radio" name="cogsMode" value="margin" defaultChecked={c.cogsMode === "margin"} className="mt-0.5 accent-[var(--brand)]" />
                    <span>
                      <span className="font-medium">Margin below for all sales</span>
                      <span className="block text-xs text-ink-3">Ignores Shopify costs.</span>
                    </span>
                  </label>
                </div>

                <div className="mt-4 overflow-hidden rounded-lg border border-line">
                  <div className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] sm:gap-3 bg-mist px-3 py-2 text-xs font-medium text-ink-3">
                    <span>Business model</span>
                    <span>Margin</span>
                    <span>Share of sales</span>
                  </div>
                  {[
                    { label: "Direct buyouts", m: "marginBuyoutPct", x: "mixBuyoutPct", mv: c.marginBuyoutPct, xv: c.mixBuyoutPct },
                    { label: "Consignment", m: "marginConsignPct", x: "mixConsignPct", mv: c.marginConsignPct, xv: c.mixConsignPct },
                    { label: "Vendor inventory", m: "marginVendorPct", x: "mixVendorPct", mv: c.marginVendorPct, xv: c.mixVendorPct },
                  ].map((row) => (
                    <div key={row.m} className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] sm:gap-3 border-t border-line px-3 py-1.5 text-sm">
                      <span className="font-medium">{row.label}</span>
                      <div className="relative">
                        <input name={row.m} defaultValue={row.mv} inputMode="decimal" aria-label={`${row.label} margin`} className={input + " mt-0 py-1.5"} />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3">%</span>
                      </div>
                      <div className="relative">
                        <input name={row.x} defaultValue={row.xv} inputMode="decimal" aria-label={`${row.label} share of sales`} className={input + " mt-0 py-1.5"} />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3">%</span>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between border-t border-line bg-mist px-3 py-2 text-sm">
                    <span className="font-medium">Blended margin</span>
                    <span className="font-semibold tabular-nums">{c.fallbackMarginPct}%</span>
                  </div>
                </div>
                <p className="mt-2 text-xs text-ink-3">Shopify doesn&apos;t mark which model a bag is, so the three margins are averaged by their share of sales. Equal shares = simple average.</p>
              </Card>

              <Card title="Fees per order" subtitle="Leave a box empty to use the default. The badge shows which one the dashboard is using.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FeeField label="Payment fee" name="paymentFeePct" value={c.paymentFeePct} isDefault={c.feeIsDefault.paymentFeePct} def={FEE_DEFAULTS.paymentFeePct} suffix="%" help="Of total sales" />
                  <FeeField label="Fixed fee" name="paymentFeeFixed" value={c.paymentFeeFixed} isDefault={c.feeIsDefault.paymentFeeFixed} def={FEE_DEFAULTS.paymentFeeFixed} suffix="$" help="Per order" />
                  <FeeField label="Shipping you pay" name="shippingCostPerOrder" value={c.shippingCostPerOrder} isDefault={c.feeIsDefault.shippingCostPerOrder} def={FEE_DEFAULTS.shippingCostPerOrder} suffix="$" help="Per order, carrier cost" />
                  <FeeField label="Packaging" name="packagingPerOrder" value={c.packagingPerOrder} isDefault={c.feeIsDefault.packagingPerOrder} def={FEE_DEFAULTS.packagingPerOrder} suffix="$" help="Per order" />
                </div>
              </Card>

              <div className="flex items-center gap-3">
                <button className="shrink-0 whitespace-nowrap rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Save step 1</button>
                {c.updatedAt && (
                  <span className="text-xs text-ink-3">
                    Last saved {c.updatedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}
                    {c.updatedBy ? ` by ${c.updatedBy}` : ""}
                  </span>
                )}
              </div>
            </form>

            <Link href="/costs?tab=expenses" className="flex items-center justify-between gap-4 rounded-xl border-2 border-dashed border-brand/40 bg-mist px-5 py-4 hover:border-brand">
              <span>
                <span className="block font-semibold text-ink">Next: add your extra expenses</span>
                <span className="block text-sm text-ink-3">Team, apps, rent, authentication per bag, Google or TikTok ads. Each becomes a line in the P&amp;L.</span>
              </span>
              <span className="shrink-0 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white">Go to step 2 →</span>
            </Link>
          </>
        ) : (
          <>
            <Card title="Add an expense" subtitle="Anything not covered by Shopify or Meta: team, apps, rent, authentication per bag, other ad platforms.">
              <ExpenseForm inputClass={input} />
            </Card>

            <Card
              title="Your expenses"
              subtitle="Each one is its own line in the dashboard P&L, above Net profit, worked out for the selected date range. “Other ad spend” also counts in Ad spend and MER."
            >
              {expenses.length === 0 ? (
                <p className="text-sm text-ink-3">None yet.</p>
              ) : (
                <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-5">
                  {expenses.map((e) => {
                    const d = describeExpense(e);
                    return (
                      <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                        <div>
                          <span className="font-medium text-ink">{e.name}</span>
                          <span className="block text-xs text-ink-3">
                            {e.category} · {d.when}
                          </span>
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
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
