-- Отзывы гостей об официантах.
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "waiterId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Review_waiterId_idx" ON "Review"("waiterId");
CREATE INDEX "Review_createdAt_idx" ON "Review"("createdAt");
ALTER TABLE "Review" ADD CONSTRAINT "Review_waiterId_fkey" FOREIGN KEY ("waiterId") REFERENCES "Waiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
