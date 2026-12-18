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

/** Shopify now issues expiring offline tokens (1h) with a rotating refresh token (90d). */
export type ShopifyTokenSet = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number; // epoch ms
  refreshExpiresAt?: number; // epoch ms
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
};

export function tokenSetFromResponse(body: TokenResponse): ShopifyTokenSet {
  const now = Date.now();
  return {
    accessToken: body.access_token ?? "",
    refreshToken: body.refresh_token,
    expiresAt: body.expires_in ? now + body.expires_in * 1000 : undefined,
    refreshExpiresAt: body.refresh_token_expires_in ? now + body.refresh_token_expires_in * 1000 : undefined,
  };
}

export async function saveShopifyToken(shop: string, set: ShopifyTokenSet, scopes: string, by?: string) {
  const secretCipher = encrypt(JSON.stringify(set));
  await db.integration.upsert({
    where: { provider: "shopify" },
    update: { account: shop, secretCipher, scopes, connectedBy: by ?? null, connectedAt: new Date() },
    create: { provider: "shopify", account: shop, secretCipher, scopes, connectedBy: by ?? null },
  });
}

async function updateShopifyTokenSet(set: ShopifyTokenSet) {
  await db.integration.update({ where: { provider: "shopify" }, data: { secretCipher: encrypt(JSON.stringify(set)) } });
}

function parseStored(cipher: string): ShopifyTokenSet {
  const plain = decrypt(cipher);
  try {
    const parsed = JSON.parse(plain);
    if (parsed && typeof parsed.accessToken === "string") return parsed;
  } catch {
    // older format: a bare token string
  }
  return { accessToken: plain };
}

let refreshing: Promise<ShopifyTokenSet> | null = null;

async function refreshTokenSet(shop: string, set: ShopifyTokenSet): Promise<ShopifyTokenSet> {
  const { clientId, clientSecret } = shopifyConfig();
  if (!set.refreshToken) throw new Error("Shopify key expired. Please click Reconnect.");
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: set.refreshToken,
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !body.access_token) {
    throw new Error(`Shopify key refresh failed (HTTP ${res.status}). Please click Reconnect.`);
  }
  const next = tokenSetFromResponse(body);
  if (!next.refreshToken) next.refreshToken = set.refreshToken;
  await updateShopifyTokenSet(next);
  return next;
}

export async function getShopifyToken() {
  const row = await db.integration.findUnique({ where: { provider: "shopify" } });
  if (!row) return null;
  let set = parseStored(row.secretCipher);
  const soon = Date.now() + 5 * 60 * 1000;
  if (set.expiresAt && set.expiresAt < soon) {
    refreshing ??= refreshTokenSet(row.account, set).finally(() => {
      refreshing = null;
    });
    set = await refreshing;
  }
  return { shop: row.account, token: set.accessToken, scopes: row.scopes, connectedAt: row.connectedAt, expiring: !!set.expiresAt };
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
