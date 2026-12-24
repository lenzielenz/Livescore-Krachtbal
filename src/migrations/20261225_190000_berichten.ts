import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Berichten: gesprekken, deelnemers met wat ze lazen, de berichten zelf en wie er online is.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "chats" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"naam" varchar,
  	"ploeg_a" numeric,
  	"ploeg_b" numeric,
  	"laatste" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "chats_id" integer;
  CREATE TABLE IF NOT EXISTS "chat_leden" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"chat_id" integer NOT NULL,
  	"user_id" integer NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"lid" boolean DEFAULT false,
  	"gelezen" numeric DEFAULT 0,
  	"gedempt" boolean DEFAULT false,
  	"blok" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "chat_leden_id" integer;
  CREATE TABLE IF NOT EXISTS "chat_berichten" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"chat_id" integer NOT NULL,
  	"user_id" integer,
  	"tekst" varchar,
  	"weg" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "chat_berichten_id" integer;
  CREATE TABLE IF NOT EXISTS "chat_aanwezig" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"op" timestamp(3) with time zone NOT NULL,
  	"stil" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "chat_aanwezig_id" integer;
  DO $$ BEGIN
    ALTER TABLE "chat_leden" ADD CONSTRAINT "chat_leden_chat_id_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "chat_leden" ADD CONSTRAINT "chat_leden_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "chat_berichten" ADD CONSTRAINT "chat_berichten_chat_id_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."chats"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "chat_berichten" ADD CONSTRAINT "chat_berichten_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "chat_aanwezig" ADD CONSTRAINT "chat_aanwezig_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chats_fk" FOREIGN KEY ("chats_id") REFERENCES "public"."chats"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chat_leden_fk" FOREIGN KEY ("chat_leden_id") REFERENCES "public"."chat_leden"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chat_berichten_fk" FOREIGN KEY ("chat_berichten_id") REFERENCES "public"."chat_berichten"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chat_aanwezig_fk" FOREIGN KEY ("chat_aanwezig_id") REFERENCES "public"."chat_aanwezig"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "chats_sleutel_idx" ON "chats" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "chats_ploeg_a_idx" ON "chats" USING btree ("ploeg_a");
  CREATE INDEX IF NOT EXISTS "chats_ploeg_b_idx" ON "chats" USING btree ("ploeg_b");
  CREATE INDEX IF NOT EXISTS "chats_updated_at_idx" ON "chats" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "chats_created_at_idx" ON "chats" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_chats_id_idx" ON "payload_locked_documents_rels" USING btree ("chats_id");
  CREATE INDEX IF NOT EXISTS "chat_leden_chat_idx" ON "chat_leden" USING btree ("chat_id");
  CREATE INDEX IF NOT EXISTS "chat_leden_user_idx" ON "chat_leden" USING btree ("user_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "chat_leden_sleutel_idx" ON "chat_leden" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "chat_leden_updated_at_idx" ON "chat_leden" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "chat_leden_created_at_idx" ON "chat_leden" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_chat_leden_id_idx" ON "payload_locked_documents_rels" USING btree ("chat_leden_id");
  CREATE INDEX IF NOT EXISTS "chat_berichten_chat_idx" ON "chat_berichten" USING btree ("chat_id");
  CREATE INDEX IF NOT EXISTS "chat_berichten_user_idx" ON "chat_berichten" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "chat_berichten_updated_at_idx" ON "chat_berichten" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "chat_berichten_created_at_idx" ON "chat_berichten" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_chat_berichten_id_idx" ON "payload_locked_documents_rels" USING btree ("chat_berichten_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "chat_aanwezig_user_idx" ON "chat_aanwezig" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "chat_aanwezig_op_idx" ON "chat_aanwezig" USING btree ("op");
  CREATE INDEX IF NOT EXISTS "chat_aanwezig_updated_at_idx" ON "chat_aanwezig" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "chat_aanwezig_created_at_idx" ON "chat_aanwezig" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_chat_aanwezig_id_idx" ON "payload_locked_documents_rels" USING btree ("chat_aanwezig_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_chats_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_chats_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "chats_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_chat_leden_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_chat_leden_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "chat_leden_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_chat_berichten_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_chat_berichten_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "chat_berichten_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_chat_aanwezig_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_chat_aanwezig_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "chat_aanwezig_id";
  DROP TABLE IF EXISTS "chat_aanwezig" CASCADE;
  DROP TABLE IF EXISTS "chat_berichten" CASCADE;
  DROP TABLE IF EXISTS "chat_leden" CASCADE;
  DROP TABLE IF EXISTS "chats" CASCADE;`)
}
