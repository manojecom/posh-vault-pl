import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

/** ADMIN_EMAIL can hold one or more emails, separated by commas. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAIL ?? "").split(",").map(normalizeEmail).filter(Boolean);
}

export function isAdminEmail(email: string) {
  return adminEmails().includes(normalizeEmail(email));
}

export async function getSession() {
  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  // Make sure the user still exists (e.g. not removed by an admin).
  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user) return null;
  // Keep the admin role in sync with ADMIN_EMAIL.
  const role = isAdminEmail(user.email) ? "ADMIN" : user.role;
  if (role !== user.role) await db.user.update({ where: { id: user.id }, data: { role } });
  return { ...session, role };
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
  if (e && isAdminEmail(e)) return true;
  const row = await db.approvedEmail.findUnique({ where: { email: e } });
  return !!row;
}
