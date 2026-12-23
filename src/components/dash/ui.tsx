import type { ReactNode } from "react";
import { money, pct } from "@/lib/format";

export function Card({ title, subtitle, action, children, className = "" }: { title?: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h3 className="font-semibold text-ink">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, tone, hint }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "muted"; hint?: string }) {
  const color = tone === "good" ? "text-[#067647]" : tone === "bad" ? "text-[#b42318]" : tone === "muted" ? "text-ink-3" : "text-ink";
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface p-4" title={hint}>
      <div className="text-xs font-medium uppercase tracking-wide text-ink-3">{label}</div>
      <div className={`mt-1.5 text-xl font-semibold tabular-nums sm:text-2xl ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-3">{sub}</div>}
    </div>
  );
}

/** Ranked horizontal bars: one hue, value and share labelled in text. */
export function BarList({ rows, total, empty = "No orders in this range", color }: { rows: { name: string; revenue: number; orders: number }[]; total: number; empty?: string; color?: string }) {
  if (!rows.length) return <p className="text-sm text-ink-3">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.revenue), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink">{r.name}</span>
            <span className="shrink-0 tabular-nums text-ink">
              {money(r.revenue)} <span className="text-ink-3">· {pct(total ? (r.revenue / total) * 100 : 0, 0)} · {r.orders} orders</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-mist">
            <div className="h-1.5 rounded-full bg-brand" style={{ width: `${Math.max(1, (r.revenue / max) * 100)}%`, ...(color ? { background: color } : {}) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Table({ head, rows, empty = "Nothing to show yet", align }: { head: string[]; rows: ReactNode[][]; empty?: string; align?: ("l" | "r")[] }) {
  if (!rows.length) return <p className="text-sm text-ink-3">{empty}</p>;
  const cls = (i: number) => (align?.[i] === "r" || (align === undefined && i > 0) ? "text-right tabular-nums" : "text-left");
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={`whitespace-nowrap py-2 pr-3 font-medium last:pr-0 ${cls(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-b border-line last:border-0">
              {r.map((c, i) => (
                <td key={i} className={`py-2 pr-3 last:pr-0 ${cls(i)} ${i === 0 ? "max-w-[22rem] text-ink" : "whitespace-nowrap text-ink-2"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pill({ state, children }: { state: "ok" | "warn" | "off"; children: ReactNode }) {
  const c = state === "ok" ? "bg-[#ecfdf3] text-[#067647] border-[#abefc6]" : state === "warn" ? "bg-[#fffaeb] text-[#b54708] border-[#fedf89]" : "bg-bg text-ink-3 border-line";
  const icon = state === "ok" ? "●" : state === "warn" ? "▲" : "○";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs ${c}`}>
      <span aria-hidden>{icon}</span>
      {children}
    </span>
  );
}
