-- Размеры блюд, зона стола, размер в заказе, настройки сайта и журнал действий.
ALTER TABLE "Product" ADD COLUMN "variants" JSONB;
ALTER TABLE "DiningTable" ADD COLUMN "zone" TEXT NOT NULL DEFAULT 'hall';
ALTER TABLE "Reservation" ADD COLUMN "lang" TEXT NOT NULL DEFAULT 'ru';
ALTER TABLE "OrderItem" ADD COLUMN "variantKey" TEXT;

CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "tableNumber" INTEGER,
    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt");
