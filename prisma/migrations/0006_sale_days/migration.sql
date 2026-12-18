-- DropTable
DROP TABLE "ShopifySalesDaily";

-- CreateTable
CREATE TABLE "ShopifySaleDay" (
    "orderId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "gross" DECIMAL(12,2) NOT NULL,
    "discounts" DECIMAL(12,2) NOT NULL,
    "returns" DECIMAL(12,2) NOT NULL,
    "netSales" DECIMAL(12,2) NOT NULL,
    "shipping" DECIMAL(12,2) NOT NULL,
    "taxes" DECIMAL(12,2) NOT NULL,
    "other" DECIMAL(12,2) NOT NULL,
    "totalSales" DECIMAL(12,2) NOT NULL,
    "orders" INTEGER NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifySaleDay_pkey" PRIMARY KEY ("orderId","date")
);

-- CreateIndex
CREATE INDEX "ShopifySaleDay_date_idx" ON "ShopifySaleDay"("date");

