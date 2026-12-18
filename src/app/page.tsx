import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  // Shopify opens the App URL with ?shop=...&hmac=... after an install: hand off to OAuth.
  if (typeof sp.shop === "string" && typeof sp.hmac === "string") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") qs.set(k, v);
    redirect(`/api/shopify/auth?${qs.toString()}`);
  }
  redirect((await getSession()) ? "/dashboard" : "/login");
}
