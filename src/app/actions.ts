"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { adminEmail, isEmailApproved, normalizeEmail, requireAdmin } from "@/lib/auth";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/session";

export type FormState = { error?: string; ok?: string; email?: string; name?: string } | undefined;

const emailSchema = z.string().trim().toLowerCase().email();

async function startSession(user: { id: string; email: string; role: "ADMIN" | "USER" }) {
  const token = await createSessionToken({ userId: user.id, email: user.email, role: user.role });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      name: z.string().trim().max(100).optional(),
      email: emailSchema,
      password: z.string().min(8, "Password must be at least 8 characters"),
    })
    .safeParse({
      name: formData.get("name") || undefined,
      email: formData.get("email"),
      password: formData.get("password"),
    });
  const keep = { email: String(formData.get("email") ?? ""), name: String(formData.get("name") ?? "") };
  if (!parsed.success) return { ...keep, error: parsed.error.issues[0]?.message ?? "Invalid details" };
  const { name, email, password } = parsed.data;

  if (!(await isEmailApproved(email))) {
    return { ...keep, error: "This email isn't approved for access. Ask the admin to add it." };
  }
  if (await db.user.findUnique({ where: { email } })) {
    return { ...keep, error: "An account with this email already exists. Please log in." };
  }

  const role = email === adminEmail() ? "ADMIN" : "USER";
  const user = await db.user.create({
    data: { email, name, role, passwordHash: await bcrypt.hash(password, 12) },
  });
  await startSession(user);
  redirect("/dashboard");
}

export async function logIn(_: FormState, formData: FormData): Promise<FormState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return { email, error: "Wrong email or password." };
  }
  await startSession(user);
  redirect("/dashboard");
}

export async function logOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function addApprovedEmail(_: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email." };
  await db.approvedEmail.upsert({
    where: { email: parsed.data },
    update: {},
    create: { email: parsed.data, addedBy: admin.email },
  });
  revalidatePath("/admin");
  return { ok: `${parsed.data} can now sign up.` };
}

export async function removeApprovedEmail(formData: FormData) {
  await requireAdmin();
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  if (!email || email === adminEmail()) return;
  await db.approvedEmail.deleteMany({ where: { email } });
  // Removing approval also removes the account, so access stops immediately.
  await db.user.deleteMany({ where: { email, role: "USER" } });
  revalidatePath("/admin");
}
