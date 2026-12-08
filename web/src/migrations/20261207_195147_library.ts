import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_documents_areas" AS ENUM('team', 'design', 'data', 'dissemination', 'grants');
  CREATE TYPE "public"."enum_documents_type" AS ENUM('pdf', 'web');
  CREATE TYPE "public"."enum_documents_institution" AS ENUM('uoft', 'york');
  CREATE TYPE "public"."enum_documents_licence" AS ENUM('open_access', 'tdm', 'cc_by');
  CREATE TYPE "public"."enum_documents_status" AS ENUM('pending', 'parsed', 'embedded', 'failed');
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'ingestDocument');
  CREATE TYPE "public"."enum_payload_jobs_log_state" AS ENUM('failed', 'succeeded');
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'ingestDocument');
  CREATE TABLE "documents_areas" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_documents_areas",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"type" "enum_documents_type" DEFAULT 'pdf' NOT NULL,
  	"source_url" varchar,
  	"authors" varchar,
  	"year" numeric,
  	"doi" varchar,
  	"publication" varchar,
  	"institution" "enum_documents_institution",
  	"licence" "enum_documents_licence",
  	"excluded" boolean DEFAULT false,
  	"exclusion_reason" varchar,
  	"status" "enum_documents_status" DEFAULT 'pending' NOT NULL,
  	"error" varchar,
  	"processing_started_at" timestamp(3) with time zone,
  	"source_id" varchar,
  	"page_count" numeric,
  	"chunk_count" numeric,
  	"embedding_model" varchar,
  	"processed_at" timestamp(3) with time zone,
  	"fetched_at" timestamp(3) with time zone,
  	"extracted_title" varchar,
  	"content_hash" varchar,
  	"text_hash" varchar,
  	"extraction_stats" jsonb,
  	"item_type" varchar,
  	"origin" varchar,
  	"import_notes" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "chunks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"document_id" integer NOT NULL,
  	"ordinal" numeric NOT NULL,
  	"page" numeric,
  	"page_end" numeric,
  	"heading" varchar,
  	"text" varchar NOT NULL,
  	"token_count" numeric,
  	"embedding_model" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_jobs_log" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"executed_at" timestamp(3) with time zone NOT NULL,
  	"completed_at" timestamp(3) with time zone NOT NULL,
  	"task_slug" "enum_payload_jobs_log_task_slug" NOT NULL,
  	"task_i_d" varchar NOT NULL,
  	"input" jsonb,
  	"output" jsonb,
  	"state" "enum_payload_jobs_log_state" NOT NULL,
  	"error" jsonb
  );
  
  CREATE TABLE "payload_jobs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"input" jsonb,
  	"completed_at" timestamp(3) with time zone,
  	"total_tried" numeric DEFAULT 0,
  	"has_error" boolean DEFAULT false,
  	"error" jsonb,
  	"task_slug" "enum_payload_jobs_task_slug",
  	"queue" varchar DEFAULT 'default',
  	"wait_until" timestamp(3) with time zone,
  	"processing" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documents_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "chunks_id" integer;
  ALTER TABLE "documents_areas" ADD CONSTRAINT "documents_areas_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "chunks" ADD CONSTRAINT "chunks_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_jobs_log" ADD CONSTRAINT "payload_jobs_log_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."payload_jobs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "documents_areas_order_idx" ON "documents_areas" USING btree ("order");
  CREATE INDEX "documents_areas_parent_idx" ON "documents_areas" USING btree ("parent_id");
  CREATE INDEX "documents_excluded_idx" ON "documents" USING btree ("excluded");
  CREATE INDEX "documents_status_idx" ON "documents" USING btree ("status");
  CREATE UNIQUE INDEX "documents_source_id_idx" ON "documents" USING btree ("source_id");
  CREATE INDEX "documents_content_hash_idx" ON "documents" USING btree ("content_hash");
  CREATE INDEX "documents_text_hash_idx" ON "documents" USING btree ("text_hash");
  CREATE INDEX "documents_updated_at_idx" ON "documents" USING btree ("updated_at");
  CREATE INDEX "documents_created_at_idx" ON "documents" USING btree ("created_at");
  CREATE UNIQUE INDEX "documents_filename_idx" ON "documents" USING btree ("filename");
  CREATE INDEX "chunks_document_idx" ON "chunks" USING btree ("document_id");
  CREATE INDEX "chunks_embedding_model_idx" ON "chunks" USING btree ("embedding_model");
  CREATE INDEX "chunks_updated_at_idx" ON "chunks" USING btree ("updated_at");
  CREATE INDEX "chunks_created_at_idx" ON "chunks" USING btree ("created_at");
  CREATE INDEX "payload_jobs_log_order_idx" ON "payload_jobs_log" USING btree ("_order");
  CREATE INDEX "payload_jobs_log_parent_id_idx" ON "payload_jobs_log" USING btree ("_parent_id");
  CREATE INDEX "payload_jobs_completed_at_idx" ON "payload_jobs" USING btree ("completed_at");
  CREATE INDEX "payload_jobs_total_tried_idx" ON "payload_jobs" USING btree ("total_tried");
  CREATE INDEX "payload_jobs_has_error_idx" ON "payload_jobs" USING btree ("has_error");
  CREATE INDEX "payload_jobs_task_slug_idx" ON "payload_jobs" USING btree ("task_slug");
  CREATE INDEX "payload_jobs_queue_idx" ON "payload_jobs" USING btree ("queue");
  CREATE INDEX "payload_jobs_wait_until_idx" ON "payload_jobs" USING btree ("wait_until");
  CREATE INDEX "payload_jobs_processing_idx" ON "payload_jobs" USING btree ("processing");
  CREATE INDEX "payload_jobs_updated_at_idx" ON "payload_jobs" USING btree ("updated_at");
  CREATE INDEX "payload_jobs_created_at_idx" ON "payload_jobs" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documents_fk" FOREIGN KEY ("documents_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chunks_fk" FOREIGN KEY ("chunks_id") REFERENCES "public"."chunks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_documents_id_idx" ON "payload_locked_documents_rels" USING btree ("documents_id");
  CREATE INDEX "payload_locked_documents_rels_chunks_id_idx" ON "payload_locked_documents_rels" USING btree ("chunks_id");`)

  // Hand-written (Payload has no vector field): deleting a document deletes its chunks, and
  // chunks get a 1024-dimension embedding with an HNSW index for cosine similarity.
  await db.execute(sql`
   ALTER TABLE "chunks" DROP CONSTRAINT "chunks_document_id_documents_id_fk";
  ALTER TABLE "chunks" ADD CONSTRAINT "chunks_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  CREATE EXTENSION IF NOT EXISTS vector;
  ALTER TABLE "chunks" ADD COLUMN "embedding" vector(1024);
  CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks" USING hnsw ("embedding" vector_cosine_ops);
  CREATE INDEX "documents_areas_value_idx" ON "documents_areas" USING btree ("value", "parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "chunks_embedding_hnsw_idx";
  DROP INDEX IF EXISTS "documents_areas_value_idx";`)
  await db.execute(sql`
   ALTER TABLE "documents_areas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "documents" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "chunks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_jobs_log" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_jobs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "documents_areas" CASCADE;
  DROP TABLE "documents" CASCADE;
  DROP TABLE "chunks" CASCADE;
  DROP TABLE "payload_jobs_log" CASCADE;
  DROP TABLE "payload_jobs" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_documents_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_chunks_fk";
  
  DROP INDEX "payload_locked_documents_rels_documents_id_idx";
  DROP INDEX "payload_locked_documents_rels_chunks_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documents_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "chunks_id";
  DROP TYPE "public"."enum_documents_areas";
  DROP TYPE "public"."enum_documents_type";
  DROP TYPE "public"."enum_documents_institution";
  DROP TYPE "public"."enum_documents_licence";
  DROP TYPE "public"."enum_documents_status";
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  DROP TYPE "public"."enum_payload_jobs_log_state";
  DROP TYPE "public"."enum_payload_jobs_task_slug";`)
}
