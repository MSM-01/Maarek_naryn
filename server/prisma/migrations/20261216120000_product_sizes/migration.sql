-- Размеры блюд: несколько строк Product с одним groupId, подпись размера в size.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "groupId" TEXT,
ADD COLUMN "size" JSONB;

-- CreateIndex
CREATE INDEX "Product_groupId_idx" ON "Product"("groupId");
