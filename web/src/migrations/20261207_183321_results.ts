import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_scores_sections_section_key" AS ENUM('team', 'design', 'data', 'dissemination', 'grants');
  CREATE TYPE "public"."enum_scores_sections_band" AS ENUM('beginning', 'emerging', 'progressing', 'leading', 'transforming');
  CREATE TYPE "public"."enum_scores_scale_mode" AS ENUM('spec', 'rescaled');
  CREATE TYPE "public"."enum_scores_matrix_scoring" AS ENUM('mean', 'perRow');
  CREATE TYPE "public"."enum_scoring_settings_scale_mode" AS ENUM('spec', 'rescaled');
  CREATE TYPE "public"."enum_scoring_settings_matrix_scoring" AS ENUM('mean', 'perRow');
  CREATE TYPE "public"."enum_results_content_resources_institution" AS ENUM('uoft', 'york');
  CREATE TYPE "public"."enum_results_content_resources_section_key" AS ENUM('team', 'design', 'data', 'dissemination', 'grants');
  CREATE TYPE "public"."enum__results_content_v_version_resources_institution" AS ENUM('uoft', 'york');
  CREATE TYPE "public"."enum__results_content_v_version_resources_section_key" AS ENUM('team', 'design', 'data', 'dissemination', 'grants');
  CREATE TABLE "scores_sections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"section_key" "enum_scores_sections_section_key" NOT NULL,
  	"percent" numeric,
  	"band" "enum_scores_sections_band",
  	"scorable_count" numeric NOT NULL,
  	"assessed" boolean,
  	"strongest" boolean,
  	"growth" boolean,
  	"share_successes" boolean,
  	"detail" jsonb
  );
  
  CREATE TABLE "scores" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"response_id" integer NOT NULL,
  	"summary" varchar,
  	"scale_mode" "enum_scores_scale_mode" NOT NULL,
  	"matrix_scoring" "enum_scores_matrix_scoring" NOT NULL,
  	"computed_at" timestamp(3) with time zone NOT NULL,
  	"consistent" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "scoring_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"scale_mode" "enum_scoring_settings_scale_mode" DEFAULT 'spec' NOT NULL,
  	"matrix_scoring" "enum_scoring_settings_matrix_scoring" DEFAULT 'mean' NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "results_content_resources_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar
  );
  
  CREATE TABLE "results_content_resources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"institution" "enum_results_content_resources_institution" NOT NULL,
  	"section_key" "enum_results_content_resources_section_key" NOT NULL,
  	"intro" varchar
  );
  
  CREATE TABLE "results_content" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"share_successes_heading" varchar DEFAULT 'Share your successes' NOT NULL,
  	"share_successes_body" varchar NOT NULL,
  	"share_successes_tide_text" varchar,
  	"share_successes_cta_label" varchar,
  	"share_successes_cta_url" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_results_content_v_version_resources_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_results_content_v_version_resources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"institution" "enum__results_content_v_version_resources_institution" NOT NULL,
  	"section_key" "enum__results_content_v_version_resources_section_key" NOT NULL,
  	"intro" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_results_content_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_share_successes_heading" varchar DEFAULT 'Share your successes' NOT NULL,
  	"version_share_successes_body" varchar NOT NULL,
  	"version_share_successes_tide_text" varchar,
  	"version_share_successes_cta_label" varchar,
  	"version_share_successes_cta_url" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "scores_id" integer;
  ALTER TABLE "scores_sections" ADD CONSTRAINT "scores_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."scores"("id") ON DELETE cascade ON UPDATE no action;
  -- Scores are derived from a response: deleting (or resetting) the response deletes them.
  ALTER TABLE "scores" ADD CONSTRAINT "scores_response_id_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."responses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "results_content_resources_links" ADD CONSTRAINT "results_content_resources_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."results_content_resources"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "results_content_resources" ADD CONSTRAINT "results_content_resources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."results_content"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_results_content_v_version_resources_links" ADD CONSTRAINT "_results_content_v_version_resources_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_results_content_v_version_resources"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_results_content_v_version_resources" ADD CONSTRAINT "_results_content_v_version_resources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_results_content_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "scores_sections_order_idx" ON "scores_sections" USING btree ("_order");
  CREATE INDEX "scores_sections_parent_id_idx" ON "scores_sections" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "scores_response_idx" ON "scores" USING btree ("response_id");
  CREATE INDEX "scores_updated_at_idx" ON "scores" USING btree ("updated_at");
  CREATE INDEX "scores_created_at_idx" ON "scores" USING btree ("created_at");
  CREATE INDEX "results_content_resources_links_order_idx" ON "results_content_resources_links" USING btree ("_order");
  CREATE INDEX "results_content_resources_links_parent_id_idx" ON "results_content_resources_links" USING btree ("_parent_id");
  CREATE INDEX "results_content_resources_order_idx" ON "results_content_resources" USING btree ("_order");
  CREATE INDEX "results_content_resources_parent_id_idx" ON "results_content_resources" USING btree ("_parent_id");
  CREATE INDEX "_results_content_v_version_resources_links_order_idx" ON "_results_content_v_version_resources_links" USING btree ("_order");
  CREATE INDEX "_results_content_v_version_resources_links_parent_id_idx" ON "_results_content_v_version_resources_links" USING btree ("_parent_id");
  CREATE INDEX "_results_content_v_version_resources_order_idx" ON "_results_content_v_version_resources" USING btree ("_order");
  CREATE INDEX "_results_content_v_version_resources_parent_id_idx" ON "_results_content_v_version_resources" USING btree ("_parent_id");
  CREATE INDEX "_results_content_v_created_at_idx" ON "_results_content_v" USING btree ("created_at");
  CREATE INDEX "_results_content_v_updated_at_idx" ON "_results_content_v" USING btree ("updated_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_scores_fk" FOREIGN KEY ("scores_id") REFERENCES "public"."scores"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_scores_id_idx" ON "payload_locked_documents_rels" USING btree ("scores_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "scores_sections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "scores" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "scoring_settings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "results_content_resources_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "results_content_resources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "results_content" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_results_content_v_version_resources_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_results_content_v_version_resources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_results_content_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "scores_sections" CASCADE;
  DROP TABLE "scores" CASCADE;
  DROP TABLE "scoring_settings" CASCADE;
  DROP TABLE "results_content_resources_links" CASCADE;
  DROP TABLE "results_content_resources" CASCADE;
  DROP TABLE "results_content" CASCADE;
  DROP TABLE "_results_content_v_version_resources_links" CASCADE;
  DROP TABLE "_results_content_v_version_resources" CASCADE;
  DROP TABLE "_results_content_v" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_scores_fk";
  
  DROP INDEX "payload_locked_documents_rels_scores_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "scores_id";
  DROP TYPE "public"."enum_scores_sections_section_key";
  DROP TYPE "public"."enum_scores_sections_band";
  DROP TYPE "public"."enum_scores_scale_mode";
  DROP TYPE "public"."enum_scores_matrix_scoring";
  DROP TYPE "public"."enum_scoring_settings_scale_mode";
  DROP TYPE "public"."enum_scoring_settings_matrix_scoring";
  DROP TYPE "public"."enum_results_content_resources_institution";
  DROP TYPE "public"."enum_results_content_resources_section_key";
  DROP TYPE "public"."enum__results_content_v_version_resources_institution";
  DROP TYPE "public"."enum__results_content_v_version_resources_section_key";`)
}
