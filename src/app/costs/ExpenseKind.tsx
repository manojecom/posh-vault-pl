"use client";
import { useState } from "react";
import { addExpense } from "./actions";

const CATEGORIES = ["Other ad spend", "Team & salaries", "Agency & freelancers", "Software & apps", "Rent & utilities", "Shipping & logistics", "Other"];

/** Add-expense form, used on the Costs page and inline on the dashboard. */
export default function ExpenseForm({ inputClass, backUrl, compact = false }: { inputClass: string; backUrl?: string; compact?: boolean }) {
  const [kind, setKind] = useState<"monthly" | "one_time">("monthly");
  const col = compact ? "sm:col-span-3" : "sm:col-span-2";
  return (
    <form action={addExpense} className="grid gap-3 sm:grid-cols-6">
      {backUrl && (
        <>
          <input type="hidden" name="back" value="dashboard" />
          <input type="hidden" name="backUrl" value={backUrl} />
        </>
      )}
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">Name</span>
        <input name="name" required placeholder="e.g. Shopify plan, rent, Google Ads" className={inputClass} />
      </label>
      <label className="text-sm sm:col-span-3">
        <span className="font-medium">Amount ($)</span>
        <input name="amount" required inputMode="decimal" placeholder="0.00" className={inputClass} />
      </label>
      <label className={`text-sm ${col}`}>
        <span className="font-medium">Category</span>
        <select name="category" defaultValue="Other" className={inputClass}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className={`text-sm ${col}`}>
        <span className="font-medium">Type</span>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "monthly" | "one_time")} className={inputClass}>
          <option value="monthly">Monthly (recurring)</option>
          <option value="one_time">One-time</option>
        </select>
      </label>
      {kind === "monthly" ? (
        <>
          <label className={`text-sm ${compact ? "sm:col-span-3" : "sm:col-span-1"}`}>
            <span className="font-medium">Starts</span>
            <input type="date" name="startDate" className={inputClass} />
          </label>
          <label className={`text-sm ${compact ? "sm:col-span-3" : "sm:col-span-1"}`}>
            <span className="font-medium">Ends</span>
            <input type="date" name="endDate" className={inputClass} />
          </label>
        </>
      ) : (
        <label className={`text-sm ${compact ? "sm:col-span-6" : "sm:col-span-2"}`}>
          <span className="font-medium">Date</span>
          <input type="date" name="date" required className={inputClass} />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <button className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Add expense</button>
        <span className="text-xs text-ink-3">Monthly amounts are spread evenly per day. &quot;Other ad spend&quot; also counts toward MER.</span>
      </div>
    </form>
  );
}
