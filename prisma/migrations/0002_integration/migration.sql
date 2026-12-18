-- CreateTable
CREATE TABLE "Integration" (
    "provider" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "secretCipher" TEXT NOT NULL,
    "scopes" TEXT,
    "connectedBy" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("provider")
);

