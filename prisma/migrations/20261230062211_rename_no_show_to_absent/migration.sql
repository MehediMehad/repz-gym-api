/*
  Warnings:

  - The values [NO_SHOW] on the enum `SessionStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "SessionStatus_new" AS ENUM ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'ABSENT');
ALTER TABLE "public"."training_sessions" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "training_sessions" ALTER COLUMN "status" TYPE "SessionStatus_new" USING ("status"::text::"SessionStatus_new");
ALTER TYPE "SessionStatus" RENAME TO "SessionStatus_old";
ALTER TYPE "SessionStatus_new" RENAME TO "SessionStatus";
DROP TYPE "public"."SessionStatus_old";
ALTER TABLE "training_sessions" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;
