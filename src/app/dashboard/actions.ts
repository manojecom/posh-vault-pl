"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { syncAll } from "@/lib/sync";

export async function syncNow() {
  await requireUser();
  await syncAll();
  revalidatePath("/dashboard");
}
