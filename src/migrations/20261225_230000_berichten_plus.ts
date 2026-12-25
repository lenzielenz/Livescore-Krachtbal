import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Berichten: belangrijk met gelezen, polls, reacties, foto's en gesprekken op enkel lezen.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "chats" ADD COLUMN IF NOT EXISTS "enkel_lezen" boolean DEFAULT false;
  ALTER TABLE "chat_berichten" ADD COLUMN IF NOT EXISTS "belangrijk" boolean DEFAULT false;
  ALTER TABLE "chat_berichten" ADD COLUMN IF NOT EXISTS "poll" jsonb;
  ALTER TABLE "chat_berichten" ADD COLUMN IF NOT EXISTS "foto" varchar;
  CREATE INDEX IF NOT EXISTS "chat_berichten_belangrijk_idx" ON "chat_berichten" USING btree ("belangrijk");
  DO $$ BEGIN
    CREATE TYPE "public"."enum_chat_reacties_soort" AS ENUM('emoji', 'stem', 'gelezen');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "chat_reacties" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"bericht_id" integer NOT NULL,
  	"user_id" integer NOT NULL,
  	"soort" "enum_chat_reacties_soort" NOT NULL,
  	"waarde" varchar,
  	"sleutel" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "chat_reacties_id" integer;
  DO $$ BEGIN
    ALTER TABLE "chat_reacties" ADD CONSTRAINT "chat_reacties_bericht_id_chat_berichten_id_fk" FOREIGN KEY ("bericht_id") REFERENCES "public"."chat_berichten"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "chat_reacties" ADD CONSTRAINT "chat_reacties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_chat_reacties_fk" FOREIGN KEY ("chat_reacties_id") REFERENCES "public"."chat_reacties"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "chat_reacties_bericht_idx" ON "chat_reacties" USING btree ("bericht_id");
  CREATE INDEX IF NOT EXISTS "chat_reacties_user_idx" ON "chat_reacties" USING btree ("user_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "chat_reacties_sleutel_idx" ON "chat_reacties" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "chat_reacties_updated_at_idx" ON "chat_reacties" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "chat_reacties_created_at_idx" ON "chat_reacties" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_chat_reacties_id_idx" ON "payload_locked_documents_rels" USING btree ("chat_reacties_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "chats" DROP COLUMN IF EXISTS "enkel_lezen";
  ALTER TABLE "chat_berichten" DROP COLUMN IF EXISTS "belangrijk";
  ALTER TABLE "chat_berichten" DROP COLUMN IF EXISTS "poll";
  ALTER TABLE "chat_berichten" DROP COLUMN IF EXISTS "foto";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_chat_reacties_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_chat_reacties_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "chat_reacties_id";
  DROP TABLE IF EXISTS "chat_reacties" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_chat_reacties_soort";`)
}
