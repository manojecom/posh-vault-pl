import "server-only";
import { db } from "../db";

export async function tracked<T>(source: string, fn: (cursor: string | null) => Promise<{ cursor?: string | null; result?: T }>) {
  const prev = await db.syncState.findUnique({ where: { source } });
  await db.syncState.upsert({ where: { source }, update: { lastRunAt: new Date() }, create: { source, lastRunAt: new Date() } });
  try {
    const out = await fn(prev?.cursor ?? null);
    await db.syncState.update({
      where: { source },
      data: { lastSuccessAt: new Date(), lastError: null, ...(out.cursor !== undefined ? { cursor: out.cursor } : {}) },
    });
    return out.result;
  } catch (e) {
    const msg = (e as Error).message?.slice(0, 500) ?? String(e);
    console.error(`[sync:${source}]`, msg);
    await db.syncState.update({ where: { source }, data: { lastError: msg } });
    return undefined;
  }
}

export async function lastSuccess(source: string) {
  return (await db.syncState.findUnique({ where: { source } }))?.lastSuccessAt ?? null;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
