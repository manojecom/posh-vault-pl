import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isValidShop, saveShopifyToken, tokenSetFromResponse, shopifyConfig, verifyShopifyQuery } from "@/lib/shopify";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cfg = shopifyConfig();
  const params = req.nextUrl.searchParams;
  const shop = (params.get("shop") ?? "").toLowerCase();
  const code = params.get("code");
  const state = params.get("state");
  const expected = req.cookies.get("shopify_oauth_state")?.value;

  if (!verifyShopifyQuery(params)) return new NextResponse("Invalid Shopify signature", { status: 401 });
  if (!state || !expected || state !== expected) return new NextResponse("Login session expired. Please try connecting again.", { status: 400 });
  if (!isValidShop(shop) || (cfg.shop && shop !== cfg.shop) || !code) return new NextResponse("Unexpected store", { status: 400 });

  let tokenRes: Response;
  try {
    tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code, expiring: 1 }),
      cache: "no-store",
    });
  } catch (e) {
    console.error("Shopify token exchange request failed", e);
    return new NextResponse("Could not reach Shopify. Please try again.", { status: 502 });
  }
  const body = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !body.access_token) {
    console.error("Shopify token exchange failed", tokenRes.status, JSON.stringify(body).slice(0, 300));
    return new NextResponse("Shopify did not return an access token. Please try again.", { status: 502 });
  }

  const session = await getSession();
  await saveShopifyToken(shop, tokenSetFromResponse(body), body.scope ?? "", session?.email);

  const res = NextResponse.redirect(new URL(session ? "/admin?shopify=connected" : "/shopify-connected", cfg.appUrl));
  res.cookies.delete({ name: "shopify_oauth_state", path: "/api/shopify" });
  return res;
}
