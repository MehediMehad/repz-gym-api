-- CreateEnum
CREATE TYPE "MemberExpenseCategory" AS ENUM ('GYM_FEE', 'SUPPLEMENTS', 'DIET_FOOD', 'GEAR', 'TRANSPORT', 'OTHER');

-- CreateTable
CREATE TABLE "member_expenses" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "MemberExpenseCategory" NOT NULL DEFAULT 'OTHER',
    "amount" DECIMAL(10,2) NOT NULL,
    "expenseDate" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "member_expenses_memberId_expenseDate_idx" ON "member_expenses"("memberId", "expenseDate");

-- CreateIndex
CREATE INDEX "member_expenses_memberId_category_idx" ON "member_expenses"("memberId", "category");

-- AddForeignKey
ALTER TABLE "member_expenses" ADD CONSTRAINT "member_expenses_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
