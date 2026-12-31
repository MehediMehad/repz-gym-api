-- CreateTable
CREATE TABLE "diet_plans" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "goal" TEXT,
    "dailyCalories" INTEGER,
    "waterLiters" DECIMAL(3,1),
    "description" TEXT,
    "meals" JSONB NOT NULL,
    "createdByTrainerId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "diet_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_diet_plans" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "dietPlanId" TEXT NOT NULL,
    "assignedByTrainerId" TEXT,
    "notes" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_diet_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "diet_plans_createdByTrainerId_idx" ON "diet_plans"("createdByTrainerId");

-- CreateIndex
CREATE INDEX "diet_plans_isActive_idx" ON "diet_plans"("isActive");

-- CreateIndex
CREATE INDEX "member_diet_plans_memberId_isActive_idx" ON "member_diet_plans"("memberId", "isActive");

-- CreateIndex
CREATE INDEX "member_diet_plans_dietPlanId_idx" ON "member_diet_plans"("dietPlanId");

-- AddForeignKey
ALTER TABLE "diet_plans" ADD CONSTRAINT "diet_plans_createdByTrainerId_fkey" FOREIGN KEY ("createdByTrainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_diet_plans" ADD CONSTRAINT "member_diet_plans_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_diet_plans" ADD CONSTRAINT "member_diet_plans_dietPlanId_fkey" FOREIGN KEY ("dietPlanId") REFERENCES "diet_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_diet_plans" ADD CONSTRAINT "member_diet_plans_assignedByTrainerId_fkey" FOREIGN KEY ("assignedByTrainerId") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
