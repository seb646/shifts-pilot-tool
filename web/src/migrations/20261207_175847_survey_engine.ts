import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_survey_versions_status" AS ENUM('draft', 'published', 'archived');
  CREATE TYPE "public"."enum_survey_questions_type" AS ENUM('single', 'multi', 'yesno', 'likert', 'matrix');
  CREATE TYPE "public"."enum_survey_questions_scale" AS ENUM('withNA', 'noNA');
  CREATE TYPE "public"."enum_responses_status" AS ENUM('in_progress', 'submitted');
  CREATE TABLE "survey_versions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_label" varchar NOT NULL,
  	"status" "enum_survey_versions_status" DEFAULT 'draft' NOT NULL,
  	"published_at" timestamp(3) with time zone,
  	"preamble" varchar,
  	"data_notice" varchar,
  	"notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "survey_sections_subsections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"title" varchar NOT NULL,
  	"description" varchar,
  	"display_condition" jsonb
  );
  
  CREATE TABLE "survey_sections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"survey_version_id" integer NOT NULL,
  	"order" numeric DEFAULT 0 NOT NULL,
  	"numeral" varchar,
  	"title" varchar NOT NULL,
  	"key" varchar NOT NULL,
  	"scored" boolean DEFAULT false,
  	"description" varchar,
  	"display_condition" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "survey_questions_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"value" varchar,
  	"label" varchar
  );
  
  CREATE TABLE "survey_questions_items_citations" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"url" varchar
  );
  
  CREATE TABLE "survey_questions_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"text" varchar,
  	"archived" boolean DEFAULT false,
  	"display_condition" jsonb
  );
  
  CREATE TABLE "survey_questions_citations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar
  );
  
  CREATE TABLE "survey_questions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"section_id" integer NOT NULL,
  	"survey_version_id" integer NOT NULL,
  	"order" numeric DEFAULT 0 NOT NULL,
  	"archived" boolean DEFAULT false,
  	"optional" boolean DEFAULT false,
  	"key" varchar NOT NULL,
  	"type" "enum_survey_questions_type" NOT NULL,
  	"scale" "enum_survey_questions_scale",
  	"subsection" varchar,
  	"label" varchar,
  	"prompt" varchar NOT NULL,
  	"help_text" varchar,
  	"display_condition" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "responses" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"survey_version_id" integer NOT NULL,
  	"status" "enum_responses_status" DEFAULT 'in_progress' NOT NULL,
  	"started_at" timestamp(3) with time zone NOT NULL,
  	"submitted_at" timestamp(3) with time zone,
  	"last_section_key" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "answers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"response_id" integer NOT NULL,
  	"question_id" integer NOT NULL,
  	"answer_key" varchar NOT NULL,
  	"question_key" varchar NOT NULL,
  	"item_key" varchar,
  	"value" jsonb NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "survey_versions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "survey_sections_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "survey_questions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "responses_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "answers_id" integer;
  ALTER TABLE "survey_sections_subsections" ADD CONSTRAINT "survey_sections_subsections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."survey_sections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "survey_sections" ADD CONSTRAINT "survey_sections_survey_version_id_survey_versions_id_fk" FOREIGN KEY ("survey_version_id") REFERENCES "public"."survey_versions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "survey_questions_options" ADD CONSTRAINT "survey_questions_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."survey_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "survey_questions_items_citations" ADD CONSTRAINT "survey_questions_items_citations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."survey_questions_items"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "survey_questions_items" ADD CONSTRAINT "survey_questions_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."survey_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "survey_questions_citations" ADD CONSTRAINT "survey_questions_citations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."survey_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_section_id_survey_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."survey_sections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_survey_version_id_survey_versions_id_fk" FOREIGN KEY ("survey_version_id") REFERENCES "public"."survey_versions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "responses" ADD CONSTRAINT "responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "responses" ADD CONSTRAINT "responses_survey_version_id_survey_versions_id_fk" FOREIGN KEY ("survey_version_id") REFERENCES "public"."survey_versions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "answers" ADD CONSTRAINT "answers_response_id_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."responses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "answers" ADD CONSTRAINT "answers_question_id_survey_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."survey_questions"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "survey_versions_version_label_idx" ON "survey_versions" USING btree ("version_label");
  CREATE INDEX "survey_versions_status_idx" ON "survey_versions" USING btree ("status");
  CREATE INDEX "survey_versions_updated_at_idx" ON "survey_versions" USING btree ("updated_at");
  CREATE INDEX "survey_versions_created_at_idx" ON "survey_versions" USING btree ("created_at");
  CREATE INDEX "survey_sections_subsections_order_idx" ON "survey_sections_subsections" USING btree ("_order");
  CREATE INDEX "survey_sections_subsections_parent_id_idx" ON "survey_sections_subsections" USING btree ("_parent_id");
  CREATE INDEX "survey_sections_survey_version_idx" ON "survey_sections" USING btree ("survey_version_id");
  CREATE INDEX "survey_sections_order_idx" ON "survey_sections" USING btree ("order");
  CREATE INDEX "survey_sections_updated_at_idx" ON "survey_sections" USING btree ("updated_at");
  CREATE INDEX "survey_sections_created_at_idx" ON "survey_sections" USING btree ("created_at");
  CREATE INDEX "survey_questions_options_order_idx" ON "survey_questions_options" USING btree ("_order");
  CREATE INDEX "survey_questions_options_parent_id_idx" ON "survey_questions_options" USING btree ("_parent_id");
  CREATE INDEX "survey_questions_items_citations_order_idx" ON "survey_questions_items_citations" USING btree ("_order");
  CREATE INDEX "survey_questions_items_citations_parent_id_idx" ON "survey_questions_items_citations" USING btree ("_parent_id");
  CREATE INDEX "survey_questions_items_order_idx" ON "survey_questions_items" USING btree ("_order");
  CREATE INDEX "survey_questions_items_parent_id_idx" ON "survey_questions_items" USING btree ("_parent_id");
  CREATE INDEX "survey_questions_citations_order_idx" ON "survey_questions_citations" USING btree ("_order");
  CREATE INDEX "survey_questions_citations_parent_id_idx" ON "survey_questions_citations" USING btree ("_parent_id");
  CREATE INDEX "survey_questions_section_idx" ON "survey_questions" USING btree ("section_id");
  CREATE INDEX "survey_questions_survey_version_idx" ON "survey_questions" USING btree ("survey_version_id");
  CREATE INDEX "survey_questions_order_idx" ON "survey_questions" USING btree ("order");
  CREATE INDEX "survey_questions_key_idx" ON "survey_questions" USING btree ("key");
  CREATE INDEX "survey_questions_updated_at_idx" ON "survey_questions" USING btree ("updated_at");
  CREATE INDEX "survey_questions_created_at_idx" ON "survey_questions" USING btree ("created_at");
  CREATE UNIQUE INDEX "responses_user_idx" ON "responses" USING btree ("user_id");
  CREATE INDEX "responses_survey_version_idx" ON "responses" USING btree ("survey_version_id");
  CREATE INDEX "responses_status_idx" ON "responses" USING btree ("status");
  CREATE INDEX "responses_updated_at_idx" ON "responses" USING btree ("updated_at");
  CREATE INDEX "responses_created_at_idx" ON "responses" USING btree ("created_at");
  CREATE INDEX "answers_response_idx" ON "answers" USING btree ("response_id");
  CREATE INDEX "answers_question_idx" ON "answers" USING btree ("question_id");
  CREATE INDEX "answers_updated_at_idx" ON "answers" USING btree ("updated_at");
  CREATE INDEX "answers_created_at_idx" ON "answers" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_survey_versions_fk" FOREIGN KEY ("survey_versions_id") REFERENCES "public"."survey_versions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_survey_sections_fk" FOREIGN KEY ("survey_sections_id") REFERENCES "public"."survey_sections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_survey_questions_fk" FOREIGN KEY ("survey_questions_id") REFERENCES "public"."survey_questions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_responses_fk" FOREIGN KEY ("responses_id") REFERENCES "public"."responses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_answers_fk" FOREIGN KEY ("answers_id") REFERENCES "public"."answers"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_survey_versions_id_idx" ON "payload_locked_documents_rels" USING btree ("survey_versions_id");
  CREATE INDEX "payload_locked_documents_rels_survey_sections_id_idx" ON "payload_locked_documents_rels" USING btree ("survey_sections_id");
  CREATE INDEX "payload_locked_documents_rels_survey_questions_id_idx" ON "payload_locked_documents_rels" USING btree ("survey_questions_id");
  CREATE INDEX "payload_locked_documents_rels_responses_id_idx" ON "payload_locked_documents_rels" USING btree ("responses_id");
  CREATE INDEX "payload_locked_documents_rels_answers_id_idx" ON "payload_locked_documents_rels" USING btree ("answers_id");`)

  // Added by hand (not generated):
  // - one answer per (response, answer key), which the autosave upsert relies on;
  // - deleting a response deletes its answers, and deleting a user deletes their response.
  await db.execute(sql`
  CREATE UNIQUE INDEX "answers_response_answer_key_idx" ON "answers" USING btree ("response_id","answer_key");
  ALTER TABLE "answers" DROP CONSTRAINT "answers_response_id_responses_id_fk";
  ALTER TABLE "answers" ADD CONSTRAINT "answers_response_id_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."responses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "responses" DROP CONSTRAINT "responses_user_id_users_id_fk";
  ALTER TABLE "responses" ADD CONSTRAINT "responses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP INDEX IF EXISTS "answers_response_answer_key_idx";`)
  await db.execute(sql`
   ALTER TABLE "survey_versions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_sections_subsections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_sections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_questions_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_questions_items_citations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_questions_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_questions_citations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "survey_questions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "responses" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "answers" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "survey_versions" CASCADE;
  DROP TABLE "survey_sections_subsections" CASCADE;
  DROP TABLE "survey_sections" CASCADE;
  DROP TABLE "survey_questions_options" CASCADE;
  DROP TABLE "survey_questions_items_citations" CASCADE;
  DROP TABLE "survey_questions_items" CASCADE;
  DROP TABLE "survey_questions_citations" CASCADE;
  DROP TABLE "survey_questions" CASCADE;
  DROP TABLE "responses" CASCADE;
  DROP TABLE "answers" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_survey_versions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_survey_sections_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_survey_questions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_responses_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_answers_fk";
  
  DROP INDEX "payload_locked_documents_rels_survey_versions_id_idx";
  DROP INDEX "payload_locked_documents_rels_survey_sections_id_idx";
  DROP INDEX "payload_locked_documents_rels_survey_questions_id_idx";
  DROP INDEX "payload_locked_documents_rels_responses_id_idx";
  DROP INDEX "payload_locked_documents_rels_answers_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "survey_versions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "survey_sections_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "survey_questions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "responses_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "answers_id";
  DROP TYPE "public"."enum_survey_versions_status";
  DROP TYPE "public"."enum_survey_questions_type";
  DROP TYPE "public"."enum_survey_questions_scale";
  DROP TYPE "public"."enum_responses_status";`)
}
