-- Китайский язык меню (необязательные поля).
ALTER TABLE "Category" ADD COLUMN "nameZh" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "nameZh" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "descriptionZh" TEXT NOT NULL DEFAULT '';
