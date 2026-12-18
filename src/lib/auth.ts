import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function adminEmail() {
  return normalizeEmail(process.env.ADMIN_EMAIL ?? "");
}

export async function getSession() {
  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  // Make sure the user still exists (e.g. not removed by an admin).
  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user) return null;
  return { ...session, role: user.role };
}

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireAdmin() {
  const session = await requireUser();
  if (session.role !== "ADMIN") redirect("/dashboard");
  return session;
}

export async function isEmailApproved(email: string) {
  const e = normalizeEmail(email);
  if (e && e === adminEmail()) return true;
  const row = await db.approvedEmail.findUnique({ where: { email: e } });
  return !!row;
}
