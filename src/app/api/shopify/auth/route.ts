import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { SHOPIFY_SCOPES, isValidShop, shopifyConfig, verifyShopifyQuery } from "@/lib/shopify";

export const dynamic = "force-dynamic";

/**
 * Starts Shopify OAuth. Reached either from Shopify itself (App URL after install, signed with hmac)
 * or from the admin "Connect Shopify" button (logged-in admin).
 */
export async function GET(req: NextRequest) {
  const cfg = shopifyConfig();
  const params = req.nextUrl.searchParams;
  const fromShopify = params.has("hmac");

  if (fromShopify) {
    if (!verifyShopifyQuery(params)) return new NextResponse("Invalid Shopify signature", { status: 401 });
  } else {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return NextResponse.redirect(new URL("/login", cfg.appUrl));
  }

  const shop = (params.get("shop") ?? cfg.shop).toLowerCase();
  if (!isValidShop(shop) || (cfg.shop && shop !== cfg.shop)) {
    return new NextResponse("This app only connects to The Posh Vault store.", { status: 400 });
  }
  if (!cfg.clientId || !cfg.clientSecret) {
    return new NextResponse("Shopify app keys are not configured.", { status: 500 });
  }

  const state = randomBytes(16).toString("hex");
  const authorize = new URL(`https://${shop}/admin/oauth/authorize`);
  authorize.searchParams.set("client_id", cfg.clientId);
  authorize.searchParams.set("scope", SHOPIFY_SCOPES);
  authorize.searchParams.set("redirect_uri", `${cfg.appUrl}/api/shopify/callback`);
  authorize.searchParams.set("state", state);

  const res = NextResponse.redirect(authorize);
  res.cookies.set("shopify_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/shopify",
    maxAge: 600,
  });
  return res;
}
