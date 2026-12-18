import Image from "next/image";
import Link from "next/link";

export default function ShopifyConnected() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm">
        <Image src="/manofy-logo-blue.png" alt="Manofy" width={140} height={25} className="mx-auto" />
        <h1 className="mt-6 text-2xl font-semibold">Shopify connected</h1>
        <p className="mt-2 text-ink-3">The Posh Vault store is now linked to the P&amp;L dashboard. You can close this tab.</p>
        <Link href="/login" className="mt-6 inline-block rounded-lg bg-brand px-4 py-2 font-medium text-white hover:bg-brand-700">
          Go to the dashboard
        </Link>
      </div>
    </main>
  );
}
