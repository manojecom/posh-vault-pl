ALTER TABLE "ShopifyOrder" ADD COLUMN "units" INTEGER NOT NULL DEFAULT 0;
-- re-read every order once so item counts are filled in
UPDATE "ShopifyOrder" SET "linesSynced" = false;
