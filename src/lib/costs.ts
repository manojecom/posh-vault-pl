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
  updatedBy: string | null;
  updatedAt: Date | null;
};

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
    paymentFeePct: Number(row?.paymentFeePct ?? 2.9),
    paymentFeeFixed: Number(row?.paymentFeeFixed ?? 0.3),
    shippingCostPerOrder: Number(row?.shippingCostPerOrder ?? 0),
    packagingPerOrder: Number(row?.packagingPerOrder ?? 0),
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

export type ExpenseRow = { id: string; name: string; category: string; amount: number; kind: "monthly" | "one_time"; date: string | null; startDate: string | null; endDate: string | null };

export async function getExpenses(): Promise<ExpenseRow[]> {
  const rows = await db.expense.findMany({ orderBy: { createdAt: "asc" } });
  return rows.map((e) => ({
    id: e.id,
    name: e.name,
    category: e.category,
    amount: Number(e.amount),
    kind: e.kind === "one_time" ? "one_time" : "monthly",
    date: e.date,
    startDate: e.startDate,
    endDate: e.endDate,
  }));
}

/** Monthly expenses are spread evenly per day (amount x 12 / 365); one-time expenses land on their date. */
export function expenseForDay(e: ExpenseRow, ymd: string) {
  if (e.kind === "one_time") return e.date === ymd ? e.amount : 0;
  if (e.startDate && ymd < e.startDate) return 0;
  if (e.endDate && ymd > e.endDate) return 0;
  return (e.amount * 12) / 365;
}

export const EXPENSE_CATEGORIES = [
  "Other ad spend",
  "Team & salaries",
  "Agency & freelancers",
  "Software & apps",
  "Rent & utilities",
  "Shipping & logistics",
  "Other",
] as const;

export function blendedMargin(m: { marginBuyoutPct: number; marginConsignPct: number; marginVendorPct: number; mixBuyoutPct: number; mixConsignPct: number; mixVendorPct: number }) {
  const w = m.mixBuyoutPct + m.mixConsignPct + m.mixVendorPct;
  if (w <= 0) return Math.round(((m.marginBuyoutPct + m.marginConsignPct + m.marginVendorPct) / 3) * 10) / 10;
  return Math.round(((m.marginBuyoutPct * m.mixBuyoutPct + m.marginConsignPct * m.mixConsignPct + m.marginVendorPct * m.mixVendorPct) / w) * 10) / 10;
}
