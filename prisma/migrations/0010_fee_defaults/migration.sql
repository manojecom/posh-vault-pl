ALTER TABLE "CostSettings" ALTER COLUMN "paymentFeePct" DROP DEFAULT, ALTER COLUMN "paymentFeePct" DROP NOT NULL,
  ALTER COLUMN "paymentFeeFixed" DROP DEFAULT, ALTER COLUMN "paymentFeeFixed" DROP NOT NULL,
  ALTER COLUMN "shippingCostPerOrder" DROP DEFAULT, ALTER COLUMN "shippingCostPerOrder" DROP NOT NULL,
  ALTER COLUMN "packagingPerOrder" DROP DEFAULT, ALTER COLUMN "packagingPerOrder" DROP NOT NULL;
-- values equal to the old defaults were never really entered: mark them as "not set" (same number either way)
UPDATE "CostSettings" SET "paymentFeePct" = NULL WHERE "paymentFeePct" = 2.9;
UPDATE "CostSettings" SET "paymentFeeFixed" = NULL WHERE "paymentFeeFixed" = 0.30;
UPDATE "CostSettings" SET "shippingCostPerOrder" = NULL WHERE "shippingCostPerOrder" = 0;
UPDATE "CostSettings" SET "packagingPerOrder" = NULL WHERE "packagingPerOrder" = 0;
