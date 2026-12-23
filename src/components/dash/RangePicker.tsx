"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const PRESETS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["this_month", "This month"],
  ["last_month", "Last month"],
] as const;

export default function RangePicker({ preset, from, to }: { preset: string; from: string; to: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(preset === "custom");
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const go = (q: string) => router.push(`/dashboard?${q}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap rounded-lg border border-line bg-surface p-0.5 text-sm">
        {PRESETS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => {
              setOpen(false);
              go(`range=${key}`);
            }}
            className={`rounded-md px-3 py-1.5 ${preset === key ? "bg-brand text-white" : "text-ink-2 hover:bg-mist"}`}
          >
            {label}
          </button>
        ))}
        <button onClick={() => setOpen((o) => !o)} className={`rounded-md px-3 py-1.5 ${preset === "custom" ? "bg-brand text-white" : "text-ink-2 hover:bg-mist"}`}>
          Custom
        </button>
      </div>
      {open && (
        <form
          className="flex w-full flex-wrap items-center gap-2 text-sm sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            go(`range=custom&from=${f}&to=${t}`);
          }}
        >
          <input type="date" value={f} max={t} onChange={(e) => setF(e.target.value)} className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 sm:flex-none" aria-label="From" />
          <span className="text-ink-3">to</span>
          <input type="date" value={t} min={f} onChange={(e) => setT(e.target.value)} className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 sm:flex-none" aria-label="To" />
          <button className="w-full rounded-md bg-brand px-3 py-1.5 text-white hover:bg-brand-700 sm:w-auto">Apply</button>
        </form>
      )}
    </div>
  );
}
