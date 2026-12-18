import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { getShopifyToken, shopifyGraphql } from "../shopify";
import { sleep, tracked } from "./state";

const ORDERS_QUERY = `query Orders($after: String, $q: String!) {
  orders(first: 25, after: $after, sortKey: UPDATED_AT, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt processedAt updatedAt cancelledAt test displayFinancialStatus sourceName
      attribution { displayName handle }
      customerJourneySummary { customerOrderIndex lastVisit { source sourceType utmParameters { source medium campaign } } }
      currentTotalPriceSet { shopMoney { amount } }
      currentSubtotalPriceSet { shopMoney { amount } }
      currentTotalDiscountsSet { shopMoney { amount } }
      currentShippingPriceSet { shopMoney { amount } }
      currentTotalTaxSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      totalPriceSet { shopMoney { amount } }
      lineItems(first: 20) { nodes { currentQuantity variant { inventoryItem { unitCost { amount } } } } }
    }
  }
}`;

type Money = { shopMoney: { amount: string } } | null;
type OrderNode = {
  id: string;
  name: string;
  createdAt: string;
  processedAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  test: boolean;
  displayFinancialStatus: string | null;
  sourceName: string | null;
  attribution: { displayName: string; handle: string } | null;
  customerJourneySummary: {
    customerOrderIndex: number | null;
    lastVisit: { source: string | null; sourceType: string | null; utmParameters: { source: string | null; medium: string | null; campaign: string | null } | null } | null;
  } | null;
  currentTotalPriceSet: Money;
  currentSubtotalPriceSet: Money;
  currentTotalDiscountsSet: Money;
  currentShippingPriceSet: Money;
  currentTotalTaxSet: Money;
  totalRefundedSet: Money;
  totalPriceSet: Money;
  lineItems: { nodes: { currentQuantity: number; variant: { inventoryItem: { unitCost: { amount: string } | null } | null } | null }[] };
};

const amt = (m: Money) => Number(m?.shopMoney?.amount ?? 0);

function toRow(o: OrderNode): Prisma.ShopifyOrderCreateInput {
  const lv = o.customerJourneySummary?.lastVisit;
  let cogs = 0;
  let cogsKnown = true;
  for (const li of o.lineItems.nodes) {
    if (li.currentQuantity <= 0) continue;
    const cost = li.variant?.inventoryItem?.unitCost?.amount;
    if (cost == null) cogsKnown = false;
    else cogs += Number(cost) * li.currentQuantity;
  }
  return {
    id: o.id,
    name: o.name,
    createdAt: new Date(o.createdAt),
    processedAt: new Date(o.processedAt),
    updatedAt: new Date(o.updatedAt),
    cancelledAt: o.cancelledAt ? new Date(o.cancelledAt) : null,
    test: o.test,
    financial: o.displayFinancialStatus,
    channel: o.attribution?.displayName ?? o.sourceName ?? "Unknown",
    source: lv ? (lv.source ?? "unknown") : "",
    utmSource: lv?.utmParameters?.source ?? null,
    utmMedium: lv?.utmParameters?.medium ?? null,
    utmCampaign: lv?.utmParameters?.campaign ?? null,
    orderIndex: o.customerJourneySummary?.customerOrderIndex ?? null,
    totalPrice: amt(o.currentTotalPriceSet),
    subtotal: amt(o.currentSubtotalPriceSet),
    discounts: amt(o.currentTotalDiscountsSet),
    shipping: amt(o.currentShippingPriceSet),
    tax: amt(o.currentTotalTaxSet),
    refunded: amt(o.totalRefundedSet),
    grossTotal: amt(o.totalPriceSet),
    cogs: Math.round(cogs * 100) / 100,
    cogsKnown,
    syncedAt: new Date(),
  };
}

async function fetchPage(q: string, after: string | null) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await shopifyGraphql<{ orders: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: OrderNode[] } }>(ORDERS_QUERY, { q, after });
    } catch (e) {
      if (attempt < 4 && /THROTTLED|429|5\d\d/.test((e as Error).message)) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
}

/** Incremental: every order updated since the last run (first run: last 60 days, the most Shopify allows without read_all_orders). */
export async function syncShopify() {
  if (!(await getShopifyToken())) return;
  await tracked("shopify", async (cursor) => {
    const since = cursor ? new Date(new Date(cursor).getTime() - 10 * 60 * 1000) : new Date(Date.now() - 61 * 86400_000);
    const q = `updated_at:>='${since.toISOString()}'`;
    let after: string | null = null;
    let maxUpdated = cursor ?? since.toISOString();
    let count = 0;
    for (let page = 0; page < 400; page++) {
      const data = await fetchPage(q, after);
      for (const node of data.orders.nodes) {
        const row = toRow(node);
        await db.shopifyOrder.upsert({ where: { id: row.id }, update: row, create: row });
        if (node.updatedAt > maxUpdated) maxUpdated = node.updatedAt;
        count++;
      }
      if (!data.orders.pageInfo.hasNextPage) break;
      after = data.orders.pageInfo.endCursor;
    }
    if (count) console.log(`[sync:shopify] upserted ${count} orders`);
    return { cursor: maxUpdated };
  });
}
