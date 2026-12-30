-- CreateTable
CREATE TABLE "body_progress" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "recordedAt" DATE NOT NULL,
    "weightKg" DECIMAL(5,2) NOT NULL,
    "heightCm" DECIMAL(5,2),
    "bmi" DECIMAL(4,1),
    "bodyFatPct" DECIMAL(4,1),
    "chestCm" DECIMAL(5,2),
    "waistCm" DECIMAL(5,2),
    "armCm" DECIMAL(5,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "body_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "body_progress_memberId_recordedAt_idx" ON "body_progress"("memberId", "recordedAt");

-- AddForeignKey
ALTER TABLE "body_progress" ADD CONSTRAINT "body_progress_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
