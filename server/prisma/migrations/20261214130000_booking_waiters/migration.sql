-- Фото раздела
ALTER TABLE "Category" ADD COLUMN "imageUrl" TEXT;

-- Зал: состояние, название и вместимость стола
ALTER TABLE "DiningTable" ADD COLUMN "hallStatus" TEXT NOT NULL DEFAULT 'FREE';
ALTER TABLE "DiningTable" ADD COLUMN "name" TEXT;
ALTER TABLE "DiningTable" ADD COLUMN "seatsMin" INTEGER;
ALTER TABLE "DiningTable" ADD COLUMN "seatsMax" INTEGER;

-- Официанты
CREATE TABLE "Waiter" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Waiter_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Waiter_username_key" ON "Waiter"("username");

CREATE TABLE "WaiterSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "waiterId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WaiterSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WaiterSession_tokenHash_key" ON "WaiterSession"("tokenHash");
CREATE INDEX "WaiterSession_waiterId_idx" ON "WaiterSession"("waiterId");
CREATE INDEX "WaiterSession_expiresAt_idx" ON "WaiterSession"("expiresAt");
ALTER TABLE "WaiterSession" ADD CONSTRAINT "WaiterSession_waiterId_fkey" FOREIGN KEY ("waiterId") REFERENCES "Waiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Заказы официанта
ALTER TABLE "Order" ADD COLUMN "waiterId" TEXT;
ALTER TABLE "Order" ADD COLUMN "sourceRef" TEXT;
CREATE UNIQUE INDEX "Order_sourceRef_key" ON "Order"("sourceRef");
CREATE INDEX "Order_waiterId_idx" ON "Order"("waiterId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_waiterId_fkey" FOREIGN KEY ("waiterId") REFERENCES "Waiter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD COLUMN "served" BOOLEAN NOT NULL DEFAULT false;

-- Брони
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "guests" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 120,
    "tableNumbers" INTEGER[],
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Reservation_startsAt_idx" ON "Reservation"("startsAt");

-- 25 столов в зале (Маарек)
INSERT INTO "DiningTable" ("id", "number")
SELECT 'table-' || n, n FROM generate_series(1, 25) AS n
ON CONFLICT ("number") DO NOTHING;
