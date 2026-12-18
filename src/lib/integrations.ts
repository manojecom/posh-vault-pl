import "server-only";
import { getShopifyToken, shopifyGraphql } from "./shopify";

export type ConnectionStatus = {
  name: string;
  state: "connected" | "missing" | "error";
  detail: string;
};

export const KLAVIYO_REVISION = process.env.KLAVIYO_REVISION ?? "2026-07-15";
export const META_API_VERSION = process.env.META_API_VERSION ?? "v24.0";

export function metaAdAccountIds() {
  return (process.env.META_AD_ACCOUNT_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

async function checkShopify(): Promise<ConnectionStatus> {
  const name = "Shopify";
  try {
    const creds = await getShopifyToken();
    if (!creds) return { name, state: "missing", detail: "Not connected yet. Use Connect Shopify." };
    const data = await shopifyGraphql<{ shop: { name: string } }>("{ shop { name } }");
    return { name, state: "connected", detail: `${data.shop.name} (${creds.shop}), key renews automatically` };
  } catch (e) {
    return { name, state: "error", detail: (e as Error).message.slice(0, 160) };
  }
}

async function checkKlaviyo(): Promise<ConnectionStatus> {
  const name = "Klaviyo";
  const key = process.env.KLAVIYO_PRIVATE_KEY;
  if (!key) return { name, state: "missing", detail: "KLAVIYO_PRIVATE_KEY not set in Railway." };
  try {
    const res = await fetch("https://a.klaviyo.com/api/accounts", {
      headers: { Authorization: `Klaviyo-API-Key ${key}`, revision: KLAVIYO_REVISION, Accept: "application/vnd.api+json" },
      cache: "no-store",
    });
    if (!res.ok) return { name, state: "error", detail: `Klaviyo rejected the key (HTTP ${res.status}).` };
    const json = await res.json();
    const org = json?.data?.[0]?.attributes?.contact_information?.organization_name ?? "account";
    return { name, state: "connected", detail: org };
  } catch (e) {
    return { name, state: "error", detail: (e as Error).message.slice(0, 160) };
  }
}

async function checkMeta(): Promise<ConnectionStatus> {
  const name = "Meta Ads";
  const token = process.env.META_ACCESS_TOKEN;
  const ids = metaAdAccountIds();
  if (!token) return { name, state: "missing", detail: "META_ACCESS_TOKEN not set in Railway." };
  try {
    const names: string[] = [];
    for (const id of ids) {
      const url = new URL(`https://graph.facebook.com/${META_API_VERSION}/${id}`);
      url.searchParams.set("fields", "name,account_status");
      url.searchParams.set("access_token", token);
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return { name, state: "error", detail: `${id}: ${json?.error?.message ?? res.status}`.slice(0, 160) };
      names.push(json.name);
    }
    return { name, state: "connected", detail: names.join(", ") };
  } catch (e) {
    return { name, state: "error", detail: (e as Error).message.slice(0, 160) };
  }
}

export async function connectionStatuses() {
  return Promise.all([checkShopify(), checkMeta(), checkKlaviyo()]);
}
