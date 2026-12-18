import "server-only";
import { db } from "./db";
import { decrypt, encrypt, hmacHex, safeEqualHex } from "./crypto";

export const SHOPIFY_API_VERSION = "2026-10";

const DEFAULT_SCOPES = [
  "read_analytics",
  "read_channels",
  "read_customers",
  "read_discounts",
  "read_inventory",
  "read_marketing_events",
  "read_orders",
  "read_all_orders",
  "read_products",
  "read_reports",
  "read_returns",
  "read_shopify_payments_payouts",
].join(",");

/** Must be a subset of the scopes configured on the app in the Dev Dashboard. */
export const SHOPIFY_SCOPES = process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES;

export function shopifyConfig() {
  return {
    clientId: process.env.SHOPIFY_CLIENT_ID ?? "",
    clientSecret: process.env.SHOPIFY_CLIENT_SECRET ?? "",
    shop: (process.env.SHOPIFY_STORE_DOMAIN ?? "").toLowerCase(),
    appUrl: (process.env.APP_URL ?? "https://theposhvault.manofy.com").replace(/\/$/, ""),
  };
}

export function isValidShop(shop: string | null): shop is string {
  return !!shop && /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop);
}

/** Verify the hmac Shopify adds to install/callback query strings. */
export function verifyShopifyQuery(params: URLSearchParams) {
  const { clientSecret } = shopifyConfig();
  const hmac = params.get("hmac");
  if (!hmac || !clientSecret) return false;
  const message = [...params.entries()]
    .filter(([k]) => k !== "hmac" && k !== "signature")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return safeEqualHex(hmacHex(clientSecret, message), hmac);
}

export async function saveShopifyToken(shop: string, token: string, scopes: string, by?: string) {
  await db.integration.upsert({
    where: { provider: "shopify" },
    update: { account: shop, secretCipher: encrypt(token), scopes, connectedBy: by ?? null, connectedAt: new Date() },
    create: { provider: "shopify", account: shop, secretCipher: encrypt(token), scopes, connectedBy: by ?? null },
  });
}

export async function getShopifyToken() {
  const row = await db.integration.findUnique({ where: { provider: "shopify" } });
  if (!row) return null;
  return { shop: row.account, token: decrypt(row.secretCipher), scopes: row.scopes, connectedAt: row.connectedAt };
}

export async function shopifyGraphql<T = unknown>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const creds = await getShopifyToken();
  if (!creds) throw new Error("Shopify is not connected");
  const res = await fetch(`https://${creds.shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": creds.token },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(json.errors ?? json).slice(0, 300)}`);
  return json.data as T;
}
