-- Значки блюд (вегетарианское, острое, хит продаж).

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "vegetarian" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "spicy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "popular" BOOLEAN NOT NULL DEFAULT false;
