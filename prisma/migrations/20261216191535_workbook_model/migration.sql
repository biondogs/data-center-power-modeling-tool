/*
  Warnings:

  - You are about to alter the column `quantity` on the `LineItem` table. The data in that column could be lost. The data in that column will be cast from `Int` to `Float`.

*/
-- AlterTable
ALTER TABLE "Scenario" ADD COLUMN "sourceSha256" TEXT;
ALTER TABLE "Scenario" ADD COLUMN "sourceVersion" INTEGER;

-- CreateTable
CREATE TABLE "LineItemActivity" (
    "lineItemId" TEXT NOT NULL,
    "quarter" TEXT NOT NULL,

    PRIMARY KEY ("lineItemId", "quarter"),
    CONSTRAINT "LineItemActivity_lineItemId_fkey" FOREIGN KEY ("lineItemId") REFERENCES "LineItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SiteQuarterProfile" (
    "siteId" TEXT NOT NULL,
    "quarter" TEXT NOT NULL,
    "totalItCapacityMw" REAL NOT NULL,
    "legacyItLoadMw" REAL NOT NULL,
    "mechanicalLoadMw" REAL,
    "adjustedMwOverride" REAL,

    PRIMARY KEY ("siteId", "quarter"),
    CONSTRAINT "SiteQuarterProfile_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SiteQuarterRate" (
    "siteId" TEXT NOT NULL,
    "quarter" TEXT NOT NULL,
    "ratePerKwh" REAL NOT NULL,

    PRIMARY KEY ("siteId", "quarter"),
    CONSTRAINT "SiteQuarterRate_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CatalogItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "model" TEXT,
    "vendor" TEXT,
    "powerKw" REAL NOT NULL,
    "cost" REAL NOT NULL,
    "serversPerBlock" INTEGER NOT NULL DEFAULT 1,
    "capacityType" TEXT,
    "capacityVal" REAL,
    "liquidCoolingCapacityKw" REAL,
    "airCoolingCapacityKw" REAL,
    "rackSpaceU" INTEGER,
    "electricalCapacityKw" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_CatalogItem" ("airCoolingCapacityKw", "capacityType", "capacityVal", "category", "cost", "createdAt", "electricalCapacityKw", "id", "liquidCoolingCapacityKw", "model", "name", "powerKw", "rackSpaceU", "updatedAt", "vendor") SELECT "airCoolingCapacityKw", "capacityType", "capacityVal", "category", "cost", "createdAt", "electricalCapacityKw", "id", "liquidCoolingCapacityKw", "model", "name", "powerKw", "rackSpaceU", "updatedAt", "vendor" FROM "CatalogItem";
DROP TABLE "CatalogItem";
ALTER TABLE "new_CatalogItem" RENAME TO "CatalogItem";
CREATE UNIQUE INDEX "CatalogItem_name_key" ON "CatalogItem"("name");
CREATE TABLE "new_LineItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "siteId" TEXT NOT NULL,
    "catalogItemId" TEXT NOT NULL,
    "projectTag" TEXT,
    "sourceRow" INTEGER,
    "startQuarter" TEXT,
    "endQuarter" TEXT,
    "quantity" REAL NOT NULL,
    "powerMwOverride" REAL,
    "typeOverride" TEXT,
    "capacityOverride" REAL,
    "capexWeight" INTEGER NOT NULL DEFAULT 1,
    "capacityWeight" INTEGER NOT NULL DEFAULT 1,
    "utilityExempt" BOOLEAN NOT NULL DEFAULT false,
    "actualStartQuarter" TEXT,
    "actualEndQuarter" TEXT,
    "actualQuantity" INTEGER,
    "varianceNotes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LineItem_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LineItem_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_LineItem" ("actualEndQuarter", "actualQuantity", "actualStartQuarter", "catalogItemId", "createdAt", "endQuarter", "id", "projectTag", "quantity", "siteId", "startQuarter", "updatedAt", "varianceNotes") SELECT "actualEndQuarter", "actualQuantity", "actualStartQuarter", "catalogItemId", "createdAt", "endQuarter", "id", "projectTag", "quantity", "siteId", "startQuarter", "updatedAt", "varianceNotes" FROM "LineItem";
DROP TABLE "LineItem";
ALTER TABLE "new_LineItem" RENAME TO "LineItem";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Preserve the active quarters of pre-V15 lines (old end was exclusive).
UPDATE "LineItem" SET "endQuarter" = CASE substr("endQuarter", 6, 1)
    WHEN '1' THEN printf('%04dQ4', substr("endQuarter", 1, 4) - 1)
    ELSE substr("endQuarter", 1, 5) || (substr("endQuarter", 6, 1) - 1)
END WHERE "endQuarter" GLOB '[0-9][0-9][0-9][0-9]Q[1-4]';

-- Old cooling values were multipliers, not incremental cost fractions.
UPDATE "Assumption" SET "value" = "value" - 1
WHERE "key" = 'cooling_overhead' AND "value" >= 1;
