"use client";
import { useState } from "react";

export default function ExpenseKind({ inputClass }: { inputClass: string }) {
  const [kind, setKind] = useState<"monthly" | "one_time">("monthly");
  return (
    <>
      <label className="text-sm sm:col-span-2">
        <span className="font-medium">Type</span>
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "monthly" | "one_time")} className={inputClass}>
          <option value="monthly">Monthly</option>
          <option value="one_time">One-time</option>
        </select>
      </label>
      {kind === "monthly" ? (
        <>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium">Starts (optional)</span>
            <input type="date" name="startDate" className={inputClass} />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium">Ends (optional)</span>
            <input type="date" name="endDate" className={inputClass} />
          </label>
        </>
      ) : (
        <label className="text-sm sm:col-span-4">
          <span className="font-medium">Date</span>
          <input type="date" name="date" required className={inputClass} />
        </label>
      )}
    </>
  );
}
