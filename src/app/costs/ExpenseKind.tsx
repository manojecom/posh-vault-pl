"use client";
import { useState } from "react";
import { addExpense } from "./actions";

const CATEGORIES = [
  "Other ad spend",
  "Team & salaries",
  "Agency & freelancers",
  "Software & apps",
  "Rent & utilities",
  "Shipping & logistics",
  "Authentication & product prep",
  "Other",
];

// Mirrors EXPENSE_KINDS in lib/costs.ts (that file is server-only).
const KINDS = {
  monthly: { label: "Monthly (fixed)", amount: "Amount per month ($)", hint: "Spread evenly over each day of the month." },
  daily: { label: "Daily (fixed)", amount: "Amount per day ($)", hint: "Counted on every day in the range." },
  per_item: { label: "Per item sold", amount: "Cost per item ($)", hint: "Multiplied by the number of items (bags) sold each day, e.g. authentication $12 per bag." },
  per_order: { label: "Per order", amount: "Cost per order ($)", hint: "Multiplied by the number of orders each day." },
  pct_sales: { label: "% of net sales", amount: "Percent of net sales (%)", hint: "Taken from each day's net sales, e.g. a 5% affiliate commission." },
  one_time: { label: "One-time", amount: "Amount ($)", hint: "Counted once, on its date." },
} as const;
type Kind = keyof typeof KINDS;

const EXAMPLES: Partial<Record<Kind, { name: string; category: string }>> = {
  per_item: { name: "Authentication per bag", category: "Authentication & product prep" },
};

/** Add-expense form, used on the Costs page and inline on the dashboard. */
export default function ExpenseForm({ inputClass, backUrl, compact = false }: { inputClass: string; backUrl?: string; compact?: boolean }) {
  const [kind, setKind] = useState<Kind>("monthly");
  const [category, setCategory] = useState("Other");
  const half = compact ? "sm:col-span-3" : "sm:col-span-2";
  const k = KINDS[kind];
  return (
    <form action={addExpense} className="grid gap-3 sm:grid-cols-6">
      {backUrl && (
        <>
          <input type="hidden" name="back" value="dashboard" />
          <input type="hidden" name="backUrl" value={backUrl} />
        </>
      )}
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">Type</span>
        <select
          name="kind"
          value={kind}
          onChange={(e) => {
            const next = e.target.value as Kind;
            setKind(next);
            if (EXAMPLES[next]) setCategory(EXAMPLES[next]!.category);
          }}
          className={inputClass}
        >
          {Object.entries(KINDS).map(([v, o]) => (
            <option key={v} value={v}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">Category</span>
        <select name="category" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">Name</span>
        <input name="name" required placeholder={EXAMPLES[kind]?.name ?? "e.g. Shopify plan, rent, Google Ads"} className={inputClass} />
      </label>
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">{k.amount}</span>
        <input name="amount" required inputMode="decimal" placeholder={kind === "pct_sales" ? "5" : "0.00"} className={inputClass} />
      </label>
      {kind === "one_time" ? (
        <label className={`text-sm ${half}`}>
          <span className="font-medium">Date</span>
          <input type="date" name="date" required className={inputClass} />
        </label>
      ) : (
        <>
          <label className={`text-sm ${half}`}>
            <span className="font-medium">Starts (optional)</span>
            <input type="date" name="startDate" className={inputClass} />
          </label>
          <label className={`text-sm ${half}`}>
            <span className="font-medium">Ends (optional)</span>
            <input type="date" name="endDate" className={inputClass} />
          </label>
        </>
      )}
      <p className="text-xs text-ink-3 sm:col-span-6">{k.hint} It shows as its own line in the P&amp;L and lowers net profit.</p>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <button className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Add expense</button>
        <span className="text-xs text-ink-3">&quot;Other ad spend&quot; also counts toward Ad spend and MER.</span>
      </div>
    </form>
  );
}
