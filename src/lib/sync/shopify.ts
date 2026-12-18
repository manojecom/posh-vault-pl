import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { getShopifyToken, shopifyGraphql } from "../shopify";
import { sleep, tracked } from "./state";
import { ymdInTz } from "../dates";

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
      lineItems(first: 20) { nodes { currentQuantity discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } } variant { inventoryItem { unitCost { amount } } } } }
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
  lineItems: { nodes: { currentQuantity: number; discountedUnitPriceAfterAllDiscountsSet: Money; variant: { inventoryItem: { unitCost: { amount: string } | null } | null } | null }[] };
};

const amt = (m: Money) => Number(m?.shopMoney?.amount ?? 0);

function toRow(o: OrderNode): Prisma.ShopifyOrderCreateInput {
  const lv = o.customerJourneySummary?.lastVisit;
  let cogs = 0;
  let cogsKnown = true;
  let costedSales = 0; // sales value of items that have a cost in Shopify
  let uncostedSales = 0; // sales value of items with no cost in Shopify (estimated later)
  let units = 0; // product items still on the order (custom items without a product are not counted)
  for (const li of o.lineItems.nodes) {
    if (li.currentQuantity <= 0) continue;
    const cost = li.variant?.inventoryItem?.unitCost?.amount;
    const sale = amt(li.discountedUnitPriceAfterAllDiscountsSet) * li.currentQuantity;
    if (li.variant) units += li.currentQuantity;
    if (cost == null) {
      cogsKnown = false;
      uncostedSales += sale;
    } else {
      cogs += Number(cost) * li.currentQuantity;
      costedSales += sale;
    }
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
    costedSales: Math.round(costedSales * 100) / 100,
    uncostedSales: Math.round(uncostedSales * 100) / 100,
    units,
    linesSynced: true,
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
  const haveSaleDays = (await db.shopifySaleDay.count()) > 0;
  const missingLines = (await db.shopifyOrder.count({ where: { linesSynced: false } })) > 0;
  await tracked("shopify", async (prevCursor) => {
    // re-read every order on the first run with sale days, or when older rows lack item-level cost data
    const cursor = haveSaleDays && !missingLines ? prevCursor : null;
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
        await syncSaleDays(node.id, row.channel, node.test);
        if (node.updatedAt > maxUpdated) maxUpdated = node.updatedAt;
        count++;
      }
      if (!data.orders.pageInfo.hasNextPage) break;
      after = data.orders.pageInfo.endCursor;
    }
    if (count) {
      console.log(`[sync:shopify] upserted ${count} orders`);
      const today = ymdInTz(new Date());
      const y = new Date(Date.parse(today + "T12:00:00Z") - 86400_000).toISOString().slice(0, 10);
      for (const d of [y, today]) {
        const rows = await db.shopifySaleDay.findMany({ where: { date: d } });
        console.log(`[sync:shopify] ${d} total_sales=${rows.reduce((a, x) => a + Number(x.totalSales), 0).toFixed(2)} orders=${rows.reduce((a, x) => a + x.orders, 0)}`);
      }
    }
    return { cursor: maxUpdated };
  });
}

const AGREEMENTS_QUERY = `query Agreements($id: ID!, $after: String) {
  order(id: $id) {
    agreements(first: 10, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        happenedAt
        reason
        sales(first: 25) {
          nodes {
            actionType
            lineType
            totalAmount { shopMoney { amount } }
            totalDiscountAmountAfterTaxes { shopMoney { amount } }
            totalTaxAmount { shopMoney { amount } }
          }
        }
      }
    }
  }
}`;

type SaleNode = {
  actionType: string;
  lineType: string;
  totalAmount: Money;
  totalDiscountAmountAfterTaxes: Money;
  totalTaxAmount: Money;
};
type AgreementsResult = {
  order: { agreements: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: { happenedAt: string; reason: string; sales: { nodes: SaleNode[] } }[] } } | null;
};

async function gqlRetry<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await shopifyGraphql<T>(query, variables);
    } catch (e) {
      if (attempt < 5 && /THROTTLED|429|5\d\d/.test((e as Error).message)) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
}

/**
 * Rebuild one order's sale days the way Shopify Analytics counts them: every change (original sale,
 * edit, return) lands on the day it happened. Gift card sales are excluded, as in Shopify's reports.
 */
async function syncSaleDays(orderId: string, channel: string, isTest: boolean) {
  const days = new Map<string, { gross: number; discounts: number; returns: number; netSales: number; shipping: number; taxes: number; other: number; totalSales: number; orders: number }>();
  let after: string | null = null;
  let first = true;
  for (let page = 0; page < 10; page++) {
    const data: AgreementsResult = await gqlRetry<AgreementsResult>(AGREEMENTS_QUERY, { id: orderId, after });
    const ag = data.order?.agreements;
    if (!ag) break;
    for (const a of ag.nodes) {
      const date = ymdInTz(new Date(a.happenedAt));
      const d = days.get(date) ?? { gross: 0, discounts: 0, returns: 0, netSales: 0, shipping: 0, taxes: 0, other: 0, totalSales: 0, orders: 0 };
      if (first) {
        d.orders += 1;
        first = false;
      }
      for (const sale of a.sales.nodes) {
        if (sale.lineType === "GIFT_CARD") continue;
        const total = amt(sale.totalAmount);
        const tax = amt(sale.totalTaxAmount);
        const disc = amt(sale.totalDiscountAmountAfterTaxes);
        const exTax = total - tax;
        d.totalSales += total;
        d.taxes += tax;
        if (sale.lineType === "PRODUCT") {
          if (sale.actionType === "RETURN") {
            d.returns += -exTax;
            d.netSales += exTax;
          } else {
            d.gross += exTax + disc;
            d.discounts += disc;
            d.netSales += exTax;
          }
        } else if (sale.lineType === "SHIPPING") {
          d.shipping += exTax;
        } else {
          d.other += exTax;
        }
      }
      days.set(date, d);
    }
    if (!ag.pageInfo.hasNextPage) break;
    after = ag.pageInfo.endCursor;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  await db.$transaction([
    db.shopifySaleDay.deleteMany({ where: { orderId } }),
    db.shopifySaleDay.createMany({
      data: isTest
        ? []
        : [...days.entries()].map(([date, d]) => ({
            orderId,
            date,
            channel,
            gross: r(d.gross),
            discounts: r(d.discounts),
            returns: r(d.returns),
            netSales: r(d.netSales),
            shipping: r(d.shipping),
            taxes: r(d.taxes),
            other: r(d.other),
            totalSales: r(d.totalSales),
            orders: d.orders,
          })),
    }),
  ]);
}
