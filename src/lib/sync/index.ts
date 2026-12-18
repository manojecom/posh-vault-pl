import "server-only";
import { syncKlaviyo } from "./klaviyo";
import { syncMeta, syncMetaCampaigns } from "./meta";
import { syncShopify } from "./shopify";
import { syncShopifySales } from "./shopifySales";

const g = globalThis as unknown as { __pvSync?: Promise<void> | null; __pvTimer?: NodeJS.Timeout };

/** Runs every source; overlapping calls share the same run. */
export function syncAll(): Promise<void> {
  if (g.__pvSync) return g.__pvSync;
  g.__pvSync = (async () => {
    const started = Date.now();
    await Promise.allSettled([syncShopify(), syncShopifySales(), syncMeta().then(syncMetaCampaigns), syncKlaviyo()]);
    console.log(`[sync] done in ${Math.round((Date.now() - started) / 1000)}s`);
  })().finally(() => {
    g.__pvSync = null;
  });
  return g.__pvSync;
}

export const SYNC_INTERVAL_MS = 5 * 60_000;

export function startScheduler() {
  if (g.__pvTimer) return;
  console.log("[sync] scheduler started, every 5 minutes");
  setTimeout(async () => {
    try {
      const { connectionStatuses } = await import("../integrations");
      for (const c of await connectionStatuses()) console.log(`[status] ${c.name}: ${c.state} - ${c.detail}`);
    } catch (e) {
      console.error("[status] check failed", (e as Error).message);
    }
    await syncAll();
    const { db } = await import("../db");
    for (const s of await db.syncState.findMany()) console.log(`[sync-state] ${s.source}: ok=${s.lastSuccessAt?.toISOString() ?? "never"} error=${s.lastError ?? "none"}`);
  }, 10_000);
  g.__pvTimer = setInterval(() => void syncAll(), SYNC_INTERVAL_MS);
}
