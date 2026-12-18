import Header from "@/components/Header";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireUser();
  return (
    <div className="min-h-screen bg-bg text-ink">
      <Header email={session.email} isAdmin={session.role === "ADMIN"} />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <h1 className="text-2xl font-semibold">Welcome</h1>
        <p className="mt-2 text-ink-3">
          The P&amp;L dashboard will appear here once Shopify, Meta and Klaviyo are connected.
        </p>
      </main>
    </div>
  );
}
