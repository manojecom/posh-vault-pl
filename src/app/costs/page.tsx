import Header from "@/components/Header";
import { Card } from "@/components/dash/ui";
import { requireUser } from "@/lib/auth";
import { getCosts, getExpenses } from "@/lib/costs";
import { money, prettyDay } from "@/lib/format";
import { addExpense, deleteExpense, saveCosts } from "./actions";
import ExpenseKind from "./ExpenseKind";

export const dynamic = "force-dynamic";

const input = "mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none";

function Field({ label, name, value, suffix, help }: { label: string; name: string; value: number; suffix?: string; help?: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-ink">{label}</span>
      <div className="relative">
        <input name={name} defaultValue={value} inputMode="decimal" className={input} />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-ink-3">{suffix}</span>}
      </div>
      {help && <span className="mt-1 block text-xs text-ink-3">{help}</span>}
    </label>
  );
}

export default async function CostsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireUser();
  const sp = await searchParams;
  const [c, expenses] = await Promise.all([getCosts(), getExpenses()]);
  const monthlyTotal = expenses.filter((e) => e.kind === "monthly").reduce((a, e) => a + e.amount, 0);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold">Costs &amp; expenses</h1>
          <p className="mt-1 text-sm text-ink-3">These numbers turn revenue into real net profit on the dashboard, for any date range you pick.</p>
        </div>
        {sp.saved && <p className="rounded-lg border border-[#abefc6] bg-[#ecfdf3] px-4 py-2 text-sm text-[#067647]">Saved. The dashboard uses the new numbers right away.</p>}
        {sp.error && (
          <p className="rounded-lg border border-[#fecdca] bg-[#fef3f2] px-4 py-2 text-sm text-[#b42318]">
            {sp.error === "date" ? "A one-time expense needs a date." : "Please give the expense a name and an amount above zero."}
          </p>
        )}

        <Card title="Product cost and fees" subtitle={c.updatedAt ? `Last changed ${c.updatedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}${c.updatedBy ? ` by ${c.updatedBy}` : ""}` : undefined}>
          <form action={saveCosts} className="space-y-5">
            <fieldset>
              <legend className="text-sm font-medium text-ink">Cost of goods</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                  <input type="radio" name="cogsMode" value="shopify" defaultChecked={c.cogsMode === "shopify"} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium">Use Shopify product costs</span>
                    <span className="mt-0.5 block text-xs text-ink-3">The &quot;Cost per item&quot; on each product. Items with no cost use the gross margin below.</span>
                  </span>
                </label>
                <label className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-mist">
                  <input type="radio" name="cogsMode" value="margin" defaultChecked={c.cogsMode === "margin"} className="mt-0.5 accent-[var(--brand)]" />
                  <span>
                    <span className="font-medium">Use one gross margin for everything</span>
                    <span className="mt-0.5 block text-xs text-ink-3">Ignores Shopify costs and applies the margin below to all sales.</span>
                  </span>
                </label>
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Gross margin" name="fallbackMarginPct" value={c.fallbackMarginPct} suffix="%" help="Share of the sale price you keep after product cost." />
              <div />
              <Field label="Payment fee" name="paymentFeePct" value={c.paymentFeePct} suffix="%" help="Shopify Payments online rate is usually 2.9%." />
              <Field label="Fixed fee per order" name="paymentFeeFixed" value={c.paymentFeeFixed} suffix="$" help="Usually $0.30 per transaction." />
              <Field label="Shipping cost per order" name="shippingCostPerOrder" value={c.shippingCostPerOrder} suffix="$" help="What you pay the carrier, on average." />
              <Field label="Packaging per order" name="packagingPerOrder" value={c.packagingPerOrder} suffix="$" help="Boxes, tissue, inserts, etc." />
            </div>
            <button className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Save costs</button>
          </form>
        </Card>

        <Card title="Extra expenses" subtitle={`Monthly expenses are spread evenly over each day (${money(monthlyTotal)} a month in total). One-time expenses count on their date.`}>
          {expenses.length > 0 && (
            <ul className="mb-5 divide-y divide-line rounded-lg border border-line">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-ink">{e.name}</div>
                    <div className="text-xs text-ink-3">
                      {e.kind === "monthly"
                        ? `Every month${e.startDate ? ` from ${prettyDay(e.startDate, true)}` : ""}${e.endDate ? ` until ${prettyDay(e.endDate, true)}` : ""}`
                        : `One-time on ${prettyDay(e.date!, true)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="tabular-nums">
                      {money(e.amount, true)}
                      {e.kind === "monthly" ? "/mo" : ""}
                    </span>
                    <form action={deleteExpense}>
                      <input type="hidden" name="id" value={e.id} />
                      <button className="text-xs text-ink-3 hover:text-[#b42318]">Remove</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form action={addExpense} className="grid gap-3 sm:grid-cols-6">
            <label className="text-sm sm:col-span-3">
              <span className="font-medium">Name</span>
              <input name="name" required placeholder="e.g. Shopify plan, rent, salaries" className={input} />
            </label>
            <label className="text-sm sm:col-span-3">
              <span className="font-medium">Amount ($)</span>
              <input name="amount" required inputMode="decimal" placeholder="0.00" className={input} />
            </label>
            <ExpenseKind inputClass={input} />
            <div className="sm:col-span-6">
              <button className="rounded-md border border-brand px-4 py-2 text-sm font-medium text-brand hover:bg-mist">Add expense</button>
            </div>
          </form>
        </Card>
      </main>
    </div>
  );
}
