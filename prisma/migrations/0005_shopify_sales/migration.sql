-- CreateTable
CREATE TABLE "ShopifySalesDaily" (
    "date" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "gross" DECIMAL(12,2) NOT NULL,
    "discounts" DECIMAL(12,2) NOT NULL,
    "returns" DECIMAL(12,2) NOT NULL,
    "netSales" DECIMAL(12,2) NOT NULL,
    "shipping" DECIMAL(12,2) NOT NULL,
    "taxes" DECIMAL(12,2) NOT NULL,
    "totalSales" DECIMAL(12,2) NOT NULL,
    "orders" INTEGER NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifySalesDaily_pkey" PRIMARY KEY ("date","channel")
);

