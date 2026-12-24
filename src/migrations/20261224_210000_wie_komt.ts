import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// "Kom je?": één antwoord per speler per wedstrijd (match_komt). Enkel een nieuwe tabel.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_match_komt_antwoord" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "match_komt" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"match_id" integer NOT NULL,
  	"player_id" integer NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"antwoord" "enum_match_komt_antwoord" NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "match_komt_id" integer;
  DO $$ BEGIN
    ALTER TABLE "match_komt" ADD CONSTRAINT "match_komt_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_komt" ADD CONSTRAINT "match_komt_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_match_komt_fk" FOREIGN KEY ("match_komt_id") REFERENCES "public"."match_komt"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "match_komt_match_idx" ON "match_komt" USING btree ("match_id");
  CREATE INDEX IF NOT EXISTS "match_komt_player_idx" ON "match_komt" USING btree ("player_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "match_komt_sleutel_idx" ON "match_komt" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "match_komt_updated_at_idx" ON "match_komt" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "match_komt_created_at_idx" ON "match_komt" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_match_komt_id_idx" ON "payload_locked_documents_rels" USING btree ("match_komt_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_match_komt_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_match_komt_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "match_komt_id";
  DROP TABLE IF EXISTS "match_komt" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_match_komt_antwoord";`)
}
