import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_responses_institution" AS ENUM('uoft', 'york', 'other');
  CREATE TYPE "public"."enum_withdrawal_requests_outcome" AS ENUM('deleted', 'anonymized');
  CREATE TYPE "public"."enum_withdrawal_settings_mode" AS ENUM('delete', 'anonymize');
  CREATE TYPE "public"."enum__withdrawal_settings_v_version_mode" AS ENUM('delete', 'anonymize');
  CREATE TABLE "withdrawal_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"mode" "enum_withdrawal_settings_mode" DEFAULT 'delete' NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_withdrawal_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_mode" "enum__withdrawal_settings_v_version_mode" DEFAULT 'delete' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "responses" ALTER COLUMN "user_id" DROP NOT NULL;
  ALTER TABLE "withdrawal_requests" ALTER COLUMN "user_id" DROP NOT NULL;
  ALTER TABLE "responses" ADD COLUMN "participant_id" varchar;
  ALTER TABLE "responses" ADD COLUMN "cohort" varchar;
  ALTER TABLE "responses" ADD COLUMN "institution" "enum_responses_institution";
  ALTER TABLE "responses" ADD COLUMN "anonymized_at" timestamp(3) with time zone;
  ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false;
  ALTER TABLE "withdrawal_requests" ADD COLUMN "participant_id" varchar;
  ALTER TABLE "withdrawal_requests" ADD COLUMN "outcome" "enum_withdrawal_requests_outcome";
  ALTER TABLE "withdrawal_requests" ADD COLUMN "removed" jsonb;
  CREATE INDEX "_withdrawal_settings_v_created_at_idx" ON "_withdrawal_settings_v" USING btree ("created_at");
  CREATE INDEX "_withdrawal_settings_v_updated_at_idx" ON "_withdrawal_settings_v" USING btree ("updated_at");
  CREATE UNIQUE INDEX "responses_participant_id_idx" ON "responses" USING btree ("participant_id");
  CREATE INDEX "responses_cohort_idx" ON "responses" USING btree ("cohort");
  CREATE INDEX "responses_institution_idx" ON "responses" USING btree ("institution");
  CREATE INDEX "withdrawal_requests_participant_id_idx" ON "withdrawal_requests" USING btree ("participant_id");`)

  // Backfill: participant IDs, and cohort and institution copied from each account.
  await db.execute(sql`
  UPDATE "responses" r
     SET "participant_id" = 'P-' || lpad(r."user_id"::text, 4, '0'),
         "cohort" = u."cohort",
         "institution" = CASE WHEN r."status" = 'submitted' THEN u."institution"::text::"enum_responses_institution" END
    FROM "users" u
   WHERE u."id" = r."user_id" AND r."participant_id" IS NULL;
  UPDATE "withdrawal_requests"
     SET "participant_id" = 'P-' || lpad("user_id"::text, 4, '0')
   WHERE "participant_id" IS NULL AND "user_id" IS NOT NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "withdrawal_settings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_withdrawal_settings_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "withdrawal_settings" CASCADE;
  DROP TABLE "_withdrawal_settings_v" CASCADE;
  DROP INDEX "responses_participant_id_idx";
  DROP INDEX "responses_cohort_idx";
  DROP INDEX "responses_institution_idx";
  DROP INDEX "withdrawal_requests_participant_id_idx";
  ALTER TABLE "responses" ALTER COLUMN "user_id" SET NOT NULL;
  ALTER TABLE "withdrawal_requests" ALTER COLUMN "user_id" SET NOT NULL;
  ALTER TABLE "responses" DROP COLUMN "participant_id";
  ALTER TABLE "responses" DROP COLUMN "cohort";
  ALTER TABLE "responses" DROP COLUMN "institution";
  ALTER TABLE "responses" DROP COLUMN "anonymized_at";
  ALTER TABLE "users" DROP COLUMN "must_change_password";
  ALTER TABLE "withdrawal_requests" DROP COLUMN "participant_id";
  ALTER TABLE "withdrawal_requests" DROP COLUMN "outcome";
  ALTER TABLE "withdrawal_requests" DROP COLUMN "removed";
  DROP TYPE "public"."enum_responses_institution";
  DROP TYPE "public"."enum_withdrawal_requests_outcome";
  DROP TYPE "public"."enum_withdrawal_settings_mode";
  DROP TYPE "public"."enum__withdrawal_settings_v_version_mode";`)
}
