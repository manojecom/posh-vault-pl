/** Date helpers. Every report day is a calendar day in the store's timezone. */
export const TZ = process.env.REPORT_TIMEZONE || "America/New_York";

export function ymdInTz(d: Date, tz = TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function tzOffsetMs(at: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The UTC instant at which a calendar day starts in tz. */
export function startOfDay(ymd: string, tz = TZ): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - tzOffsetMs(new Date(guess), tz);
  const off2 = tzOffsetMs(new Date(t), tz);
  t = guess - off2;
  return new Date(t);
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysInRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 1000; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export type RangePreset = "today" | "yesterday" | "7d" | "30d" | "this_month" | "last_month" | "custom";

export const PRESETS: { key: RangePreset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
];

export function presetRange(key: RangePreset, now = new Date()): { from: string; to: string } {
  const today = ymdInTz(now);
  const monthStart = today.slice(0, 8) + "01";
  switch (key) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "this_month":
      return { from: monthStart, to: today };
    case "last_month": {
      const lastEnd = addDays(monthStart, -1);
      return { from: lastEnd.slice(0, 8) + "01", to: lastEnd };
    }
    case "30d":
    default:
      return { from: addDays(today, -29), to: today };
  }
}

export function resolveRange(params: { range?: string; from?: string; to?: string }) {
  const today = ymdInTz(new Date());
  if (params.range === "custom" && isYmd(params.from) && isYmd(params.to)) {
    let { from, to } = params as { from: string; to: string };
    if (from > to) [from, to] = [to, from];
    if (to > today) to = today;
    return { preset: "custom" as RangePreset, from, to };
  }
  const preset = (PRESETS.find((p) => p.key === params.range)?.key ?? "30d") as RangePreset;
  return { preset, ...presetRange(preset) };
}
