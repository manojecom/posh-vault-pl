import Header from "@/components/Header";
import AddEmailForm from "./AddEmailForm";
import { removeApprovedEmail } from "@/app/actions";
import { adminEmails, isAdminEmail, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await requireAdmin();
  const [approved, users] = await Promise.all([
    db.approvedEmail.findMany({ orderBy: { createdAt: "desc" } }),
    db.user.findMany({ select: { email: true } }),
  ]);
  const signedUp = new Set(users.map((u) => u.email));

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <Header email={session.email} isAdmin />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-2xl font-semibold">Access</h1>
        <p className="mt-1 text-neutral-400">
          Only emails on this list can create an account. Removing an email also removes that account.
        </p>
        <div className="mt-6">
          <AddEmailForm />
        </div>
        <ul className="mt-8 divide-y divide-neutral-800 rounded-xl border border-neutral-800">
          {adminEmails().map((e) => (
            <li key={e} className="flex items-center justify-between px-4 py-3">
              <span>{e}</span>
              <span className="text-xs text-amber-400">Admin</span>
            </li>
          ))}
          {approved
            .filter((a) => !isAdminEmail(a.email))
            .map((a) => (
              <li key={a.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p>{a.email}</p>
                  <p className="text-xs text-neutral-500">
                    {signedUp.has(a.email) ? "Has an account" : "Not signed up yet"}
                  </p>
                </div>
                <form action={removeApprovedEmail}>
                  <input type="hidden" name="email" value={a.email} />
                  <button className="text-sm text-red-400 hover:underline">Remove</button>
                </form>
              </li>
            ))}
        </ul>
      </main>
    </div>
  );
}
