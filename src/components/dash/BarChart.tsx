"use client";
import { useState } from "react";
import { compactMoney, money, prettyDay } from "@/lib/format";

type Point = { date: string; value: number; note?: string };

/** Single-series daily bars with a hover tooltip. Negative values hang below the zero line. */
export default function BarChart({
  data,
  label,
  color = "var(--brand)",
  negColor = "#b42318",
  height = 180,
}: {
  data: Point[];
  label: string;
  color?: string;
  negColor?: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const padL = 46;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const max = Math.max(0, ...data.map((d) => d.value));
  const min = Math.min(0, ...data.map((d) => d.value));
  const span = max - min || 1;
  const y = (v: number) => padT + ((max - v) / span) * (H - padT - padB);
  const n = Math.max(1, data.length);
  const slot = (W - padL - padR) / n;
  const bw = Math.max(2, Math.min(28, slot - 2));
  const ticks = [...new Set([max, min < 0 ? 0 : max / 2, min])];
  const labelEvery = Math.ceil(n / 7);
  const empty = data.every((d) => d.value === 0);
  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ink-4)" : "var(--line)"} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--ink-3)">
              {compactMoney(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          const top = Math.min(y(d.value), y(0));
          const h = d.value === 0 ? 0 : Math.max(1, Math.abs(y(d.value) - y(0)));
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * slot} y={padT} width={slot} height={H - padT - padB} fill="transparent" />
              <rect x={x} y={top} width={bw} height={h} rx={Math.min(3, bw / 3)} fill={d.value < 0 ? negColor : color} opacity={hover === null || hover === i ? 1 : 0.45} />
              {i % labelEvery === 0 && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--ink-3)">
                  {prettyDay(d.date)}
                </text>
              )}
            </g>
          );
        })}
        {empty && (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={13} fill="var(--ink-3)">
            No data for this range yet
          </text>
        )}
      </svg>
      {hover !== null && data[hover] && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-sm"
          style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%` }}
        >
          <div className="text-ink-3">{prettyDay(data[hover].date, true)}</div>
          <div className="font-semibold text-ink">{money(data[hover].value, true)}</div>
          {data[hover].note && <div className="text-ink-3">{data[hover].note}</div>}
        </div>
      )}
    </figure>
  );
}
