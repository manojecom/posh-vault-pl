import "server-only";
import { db } from "./db";

export type Costs = {
  cogsMode: "shopify" | "margin";
  fallbackMarginPct: number;
  paymentFeePct: number;
  paymentFeeFixed: number;
  shippingCostPerOrder: number;
  packagingPerOrder: number;
  updatedBy: string | null;
  updatedAt: Date | null;
};

export async function getCosts(): Promise<Costs> {
  const row = await db.costSettings.findUnique({ where: { id: "default" } });
  return {
    cogsMode: row?.cogsMode === "margin" ? "margin" : "shopify",
    fallbackMarginPct: Number(row?.fallbackMarginPct ?? 60),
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
