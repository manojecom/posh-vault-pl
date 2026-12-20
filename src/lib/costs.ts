import "server-only";
import { db } from "./db";

export type Costs = {
  cogsMode: "shopify" | "margin";
  /** Blended gross margin: the client's three business-model margins weighted by their sales mix. */
  fallbackMarginPct: number;
  marginBuyoutPct: number;
  marginConsignPct: number;
  marginVendorPct: number;
  mixBuyoutPct: number;
  mixConsignPct: number;
  mixVendorPct: number;
  paymentFeePct: number;
  paymentFeeFixed: number;
  shippingCostPerOrder: number;
  packagingPerOrder: number;
  /** Which fee fields still use the default because the client hasn't entered a value. */
  feeIsDefault: Record<FeeField, boolean>;
  updatedBy: string | null;
  updatedAt: Date | null;
};

export const FEE_DEFAULTS = { paymentFeePct: 2.9, paymentFeeFixed: 0.3, shippingCostPerOrder: 0, packagingPerOrder: 0 } as const;
export type FeeField = keyof typeof FEE_DEFAULTS;

export async function getCosts(): Promise<Costs> {
  const row = await db.costSettings.findUnique({ where: { id: "default" } });
  const m = {
    marginBuyoutPct: Number(row?.marginBuyoutPct ?? 45),
    marginConsignPct: Number(row?.marginConsignPct ?? 30),
    marginVendorPct: Number(row?.marginVendorPct ?? 25),
    mixBuyoutPct: Number(row?.mixBuyoutPct ?? 33.34),
    mixConsignPct: Number(row?.mixConsignPct ?? 33.33),
    mixVendorPct: Number(row?.mixVendorPct ?? 33.33),
  };
  return {
    cogsMode: row?.cogsMode === "margin" ? "margin" : "shopify",
    fallbackMarginPct: blendedMargin(m),
    ...m,
    paymentFeePct: Number(row?.paymentFeePct ?? FEE_DEFAULTS.paymentFeePct),
    paymentFeeFixed: Number(row?.paymentFeeFixed ?? FEE_DEFAULTS.paymentFeeFixed),
    shippingCostPerOrder: Number(row?.shippingCostPerOrder ?? FEE_DEFAULTS.shippingCostPerOrder),
    packagingPerOrder: Number(row?.packagingPerOrder ?? FEE_DEFAULTS.packagingPerOrder),
    feeIsDefault: {
      paymentFeePct: row?.paymentFeePct == null,
      paymentFeeFixed: row?.paymentFeeFixed == null,
      shippingCostPerOrder: row?.shippingCostPerOrder == null,
      packagingPerOrder: row?.packagingPerOrder == null,
    },
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

export const EXPENSE_KINDS = {
  monthly: { label: "Monthly (fixed)", unit: "/month", help: "A fixed bill each month, e.g. rent, salaries, apps. Spread evenly over each day." },
  daily: { label: "Daily (fixed)", unit: "/day", help: "A fixed cost every day, e.g. a daily ad budget outside Meta." },
  per_item: { label: "Per item sold", unit: " per item", help: "Charged for every item (bag) sold, e.g. authentication $10–15 per bag." },
  per_order: { label: "Per order", unit: " per order", help: "Charged once for every order, e.g. insurance, inserts, handling." },
  pct_sales: { label: "% of net sales", unit: "% of net sales", help: "A percentage of net sales, e.g. a marketplace or affiliate commission." },
  one_time: { label: "One-time", unit: "", help: "A single cost on one date, e.g. a photo shoot or equipment." },
} as const;
export type ExpenseKind = keyof typeof EXPENSE_KINDS;
export const isExpenseKind = (k: string): k is ExpenseKind => k in EXPENSE_KINDS;

export type ExpenseRow = { id: string; name: string; category: string; amount: number; kind: ExpenseKind; date: string | null; startDate: string | null; endDate: string | null };
/** What happened on one day, used by the usage-based expense types. */
export type DayStats = { orders: number; units: number; netSales: number };

export async function getExpenses(): Promise<ExpenseRow[]> {
  const rows = await db.expense.findMany({ orderBy: { createdAt: "asc" } });
  return rows.map((e) => ({
    id: e.id,
    name: e.name,
    category: e.category,
    amount: Number(e.amount),
    kind: isExpenseKind(e.kind) ? e.kind : "monthly",
    date: e.date,
    startDate: e.startDate,
    endDate: e.endDate,
  }));
}

/**
 * One expense's cost on one day. Monthly = amount x 12 / 365 per day; daily = amount; per item / per order =
 * amount x items or orders that day; % of net sales = amount% of that day's net sales; one-time on its date.
 */
export function expenseForDay(e: ExpenseRow, ymd: string, day: DayStats) {
  if (e.kind === "one_time") return e.date === ymd ? e.amount : 0;
  if (e.startDate && ymd < e.startDate) return 0;
  if (e.endDate && ymd > e.endDate) return 0;
  switch (e.kind) {
    case "daily": return e.amount;
    case "per_item": return e.amount * day.units;
    case "per_order": return e.amount * day.orders;
    case "pct_sales": return (e.amount / 100) * Math.max(0, day.netSales);
    default: return (e.amount * 12) / 365;
  }
}

export const EXPENSE_CATEGORIES = [
  "Other ad spend",
  "Team & salaries",
  "Agency & freelancers",
  "Software & apps",
  "Rent & utilities",
  "Shipping & logistics",
  "Authentication & product prep",
  "Other",
] as const;

export function blendedMargin(m: { marginBuyoutPct: number; marginConsignPct: number; marginVendorPct: number; mixBuyoutPct: number; mixConsignPct: number; mixVendorPct: number }) {
  const w = m.mixBuyoutPct + m.mixConsignPct + m.mixVendorPct;
  if (w <= 0) return Math.round(((m.marginBuyoutPct + m.marginConsignPct + m.marginVendorPct) / 3) * 10) / 10;
  return Math.round(((m.marginBuyoutPct * m.mixBuyoutPct + m.marginConsignPct * m.mixConsignPct + m.marginVendorPct * m.mixVendorPct) / w) * 10) / 10;
}
