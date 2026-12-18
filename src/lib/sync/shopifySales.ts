import "server-only";
import { db } from "../db";
import { getShopifyToken, shopifyGraphql } from "../shopify";
import { addDays, ymdInTz } from "../dates";
import { tracked } from "./state";

type QlResult = { shopifyqlQuery: { tableData: { rows: Record<string, string>[] } | null; parseErrors: string[] } };

const num = (v: string | undefined) => Math.round(Number(v ?? 0) * 100) / 100;

async function pull(from: string, to: string) {
  const q = `FROM sales SHOW gross_sales, discounts, returns, net_sales, shipping_charges, taxes, total_sales, orders GROUP BY day, sales_channel SINCE ${from} UNTIL ${to} ORDER BY day`;
  const data = await shopifyGraphql<QlResult>(`query($q: String!) { shopifyqlQuery(query: $q) { tableData { rows } parseErrors } }`, { q });
  const r = data.shopifyqlQuery;
  if (r.parseErrors?.length) throw new Error(`ShopifyQL: ${r.parseErrors.join("; ").slice(0, 300)}`);
  const rows = (r.tableData?.rows ?? []).map((x) => ({
    date: String(x.day).slice(0, 10),
    channel: x.sales_channel || "Other",
    gross: num(x.gross_sales),
    discounts: num(x.discounts),
    returns: num(x.returns),
    netSales: num(x.net_sales),
    shipping: num(x.shipping_charges),
    taxes: num(x.taxes),
    totalSales: num(x.total_sales),
    orders: Math.round(Number(x.orders ?? 0)),
  }));
  await db.$transaction([
    db.shopifySalesDaily.deleteMany({ where: { date: { gte: from, lte: to } } }),
    db.shopifySalesDaily.createMany({ data: rows, skipDuplicates: true }),
  ]);
  return rows.length;
}

/** Revenue exactly as Shopify Analytics reports it. Recent days every run; the last 60 days every 6 hours; first run back-fills a year. */
export async function syncShopifySales() {
  if (!(await getShopifyToken())) return;
  await tracked("shopify_sales", async (cursor) => {
    const today = ymdInTz(new Date());
    const deep = !cursor || Date.now() - new Date(cursor).getTime() > 6 * 3600_000;
    if (!cursor) {
      // back-fill in quarters to keep each report small
      for (let end = today; end > addDays(today, -400); end = addDays(end, -92)) await pull(addDays(end, -91), end);
    } else {
      await pull(addDays(today, deep ? -60 : -3), today);
    }
    const y = addDays(today, -1);
    const yRows = await db.shopifySalesDaily.findMany({ where: { date: y } });
    console.log(`[sync:shopify_sales] ${y} total_sales=${yRows.reduce((a, r) => a + Number(r.totalSales), 0).toFixed(2)} orders=${yRows.reduce((a, r) => a + r.orders, 0)}`);
    return { cursor: deep ? new Date().toISOString() : cursor };
  });
}
