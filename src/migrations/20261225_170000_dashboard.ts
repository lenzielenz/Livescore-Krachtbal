import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Een eigen indeling van Start per gebruiker, en kanbanborden met kaarten.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "dashboard" jsonb;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_borden_soort" AS ENUM('eigen', 'club', 'federatie');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "borden" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"naam" varchar NOT NULL,
  	"soort" "enum_borden_soort" NOT NULL,
  	"user_id" integer,
  	"club_id" integer,
  	"kolommen" jsonb NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "borden_id" integer;
  CREATE TABLE IF NOT EXISTS "bord_kaarten" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"bord_id" integer NOT NULL,
  	"kolom" varchar NOT NULL,
  	"volgorde" numeric NOT NULL,
  	"titel" varchar NOT NULL,
  	"wie_id" integer,
  	"tegen" varchar,
  	"kleur" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "bord_kaarten_id" integer;
  DO $$ BEGIN
    ALTER TABLE "borden" ADD CONSTRAINT "borden_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "borden" ADD CONSTRAINT "borden_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "bord_kaarten" ADD CONSTRAINT "bord_kaarten_bord_id_borden_id_fk" FOREIGN KEY ("bord_id") REFERENCES "public"."borden"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "bord_kaarten" ADD CONSTRAINT "bord_kaarten_wie_id_users_id_fk" FOREIGN KEY ("wie_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_borden_fk" FOREIGN KEY ("borden_id") REFERENCES "public"."borden"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_bord_kaarten_fk" FOREIGN KEY ("bord_kaarten_id") REFERENCES "public"."bord_kaarten"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "borden_user_idx" ON "borden" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "borden_club_idx" ON "borden" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "borden_updated_at_idx" ON "borden" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "borden_created_at_idx" ON "borden" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_borden_id_idx" ON "payload_locked_documents_rels" USING btree ("borden_id");
  CREATE INDEX IF NOT EXISTS "bord_kaarten_bord_idx" ON "bord_kaarten" USING btree ("bord_id");
  CREATE INDEX IF NOT EXISTS "bord_kaarten_wie_idx" ON "bord_kaarten" USING btree ("wie_id");
  CREATE INDEX IF NOT EXISTS "bord_kaarten_updated_at_idx" ON "bord_kaarten" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "bord_kaarten_created_at_idx" ON "bord_kaarten" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_bord_kaarten_id_idx" ON "payload_locked_documents_rels" USING btree ("bord_kaarten_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "users" DROP COLUMN IF EXISTS "dashboard";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_borden_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_borden_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "borden_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_bord_kaarten_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_bord_kaarten_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "bord_kaarten_id";
  DROP TABLE IF EXISTS "bord_kaarten" CASCADE;
  DROP TABLE IF EXISTS "borden" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_borden_soort";`)
}
