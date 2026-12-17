-- Смены и посадки по столам.
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "summary" JSONB,
    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Shift_endedAt_idx" ON "Shift"("endedAt");

CREATE TABLE "TableVisit" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "tableNumber" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "TableVisit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TableVisit_shiftId_tableNumber_idx" ON "TableVisit"("shiftId", "tableNumber");
ALTER TABLE "TableVisit" ADD CONSTRAINT "TableVisit_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;
