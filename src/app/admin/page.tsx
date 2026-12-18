import Header from "@/components/Header";
import AddEmailForm from "./AddEmailForm";
import { removeApprovedEmail } from "@/app/actions";
import { adminEmails, isAdminEmail, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { connectionStatuses } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ shopify?: string }> }) {
  const { shopify } = await searchParams;
  const session = await requireAdmin();
  const [approved, users, connections] = await Promise.all([
    db.approvedEmail.findMany({ orderBy: { createdAt: "desc" } }),
    db.user.findMany({ select: { email: true } }),
    connectionStatuses(),
  ]);
  const signedUp = new Set(users.map((u) => u.email));

  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin />
      <main className="mx-auto max-w-3xl px-6 py-10">
        {shopify === "connected" && (
          <p className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            Shopify connected successfully.
          </p>
        )}
        <h1 className="text-2xl font-semibold">Data connections</h1>
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
          {connections.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="font-medium">{c.name}</p>
                <p className="text-xs text-ink-4">{c.detail}</p>
              </div>
              <div className="flex items-center gap-3">
                {c.name === "Shopify" && (
                  <a href="/api/shopify/auth" className="text-sm font-medium text-brand hover:underline">
                    {c.state === "connected" ? "Reconnect" : "Connect Shopify"}
                  </a>
                )}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    c.state === "connected"
                      ? "bg-emerald-50 text-emerald-700"
                      : c.state === "error"
                        ? "bg-red-50 text-red-700"
                        : "bg-mist text-deep"
                  }`}
                >
                  {c.state === "connected" ? "Connected" : c.state === "error" ? "Error" : "Not set up"}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <h1 className="mt-12 text-2xl font-semibold">Access</h1>
        <p className="mt-1 text-ink-3">
          Only emails on this list can create an account. Removing an email also removes that account.
        </p>
        <div className="mt-6">
          <AddEmailForm />
        </div>
        <ul className="mt-8 divide-y divide-line rounded-xl border border-line bg-surface">
          {adminEmails().map((e) => (
            <li key={e} className="flex items-center justify-between px-4 py-3">
              <span>{e}</span>
              <span className="text-xs font-medium text-brand">Admin</span>
            </li>
          ))}
          {approved
            .filter((a) => !isAdminEmail(a.email))
            .map((a) => (
              <li key={a.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p>{a.email}</p>
                  <p className="text-xs text-ink-4">
                    {signedUp.has(a.email) ? "Has an account" : "Not signed up yet"}
                  </p>
                </div>
                <form action={removeApprovedEmail}>
                  <input type="hidden" name="email" value={a.email} />
                  <button className="text-sm text-red-600 hover:underline">Remove</button>
                </form>
              </li>
            ))}
        </ul>
      </main>
    </div>
  );
}
