"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { isYmd } from "@/lib/dates";
import { EXPENSE_CATEGORIES, isExpenseKind } from "@/lib/costs";

function num(v: FormDataEntryValue | null, min: number, max: number, fallback: number) {
  const n = Number(String(v ?? "").replace(/[$,%\s]/g, ""));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export async function saveCosts(form: FormData) {
  const session = await requireUser();
  const data = {
    cogsMode: form.get("cogsMode") === "margin" ? "margin" : "shopify",
    marginBuyoutPct: num(form.get("marginBuyoutPct"), 0, 100, 45),
    marginConsignPct: num(form.get("marginConsignPct"), 0, 100, 30),
    marginVendorPct: num(form.get("marginVendorPct"), 0, 100, 25),
    mixBuyoutPct: num(form.get("mixBuyoutPct"), 0, 100, 33.34),
    mixConsignPct: num(form.get("mixConsignPct"), 0, 100, 33.33),
    mixVendorPct: num(form.get("mixVendorPct"), 0, 100, 33.33),
    paymentFeePct: num(form.get("paymentFeePct"), 0, 20, 2.9),
    paymentFeeFixed: num(form.get("paymentFeeFixed"), 0, 10, 0.3),
    shippingCostPerOrder: num(form.get("shippingCostPerOrder"), 0, 10000, 0),
    packagingPerOrder: num(form.get("packagingPerOrder"), 0, 10000, 0),
    updatedBy: session.email,
  };
  await db.costSettings.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
  revalidatePath("/dashboard");
  redirect("/costs?saved=costs");
}

export async function addExpense(form: FormData) {
  await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const amount = num(form.get("amount"), 0, 10_000_000, NaN);
  const k = String(form.get("kind") ?? "monthly");
  const kind = isExpenseKind(k) ? k : "monthly";
  const cat = String(form.get("category") ?? "Other");
  const category = (EXPENSE_CATEGORIES as readonly string[]).includes(cat) ? cat : "Other";
  const back = String(form.get("back") ?? "") === "dashboard" ? String(form.get("backUrl") ?? "/dashboard") : null;
  const date = String(form.get("date") ?? "");
  const startDate = String(form.get("startDate") ?? "");
  const endDate = String(form.get("endDate") ?? "");
  if (!name || !Number.isFinite(amount) || amount <= 0) redirect("/costs?tab=expenses&error=expense");
  if (kind === "pct_sales" && amount > 100) redirect("/costs?tab=expenses&error=pct");
  if (kind === "one_time" && !isYmd(date)) redirect("/costs?tab=expenses&error=date");
  const safeBack = back && back.startsWith("/dashboard") ? back : null;
  await db.expense.create({
    data: {
      name,
      category,
      amount,
      kind,
      date: kind === "one_time" ? date : null,
      startDate: kind !== "one_time" && isYmd(startDate) ? startDate : null,
      endDate: kind !== "one_time" && isYmd(endDate) ? endDate : null,
    },
  });
  revalidatePath("/dashboard");
  redirect(safeBack ?? "/costs?tab=expenses&saved=expense");
}

export async function deleteExpense(form: FormData) {
  await requireUser();
  const id = String(form.get("id") ?? "");
  if (id) await db.expense.deleteMany({ where: { id } });
  revalidatePath("/dashboard");
  redirect("/costs?tab=expenses");
}
