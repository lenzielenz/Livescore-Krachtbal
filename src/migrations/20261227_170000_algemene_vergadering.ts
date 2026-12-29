import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// De algemene vergadering: oproep, aanwezigheid, volmachten en stemmingen (/algemene-vergadering).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_algemene_vergaderingen_soort" AS ENUM('gewoon', 'buitengewoon', 'tweede');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_algemene_vergaderingen_status" AS ENUM('voorbereiding', 'opgeroepen', 'bezig', 'gesloten');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "algemene_vergaderingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"datum" timestamp(3) with time zone NOT NULL,
  	"plaats" varchar,
  	"soort" "enum_algemene_vergaderingen_soort" DEFAULT 'gewoon' NOT NULL,
  	"status" "enum_algemene_vergaderingen_status" DEFAULT 'voorbereiding' NOT NULL,
  	"opgeroepen_op" timestamp(3) with time zone,
  	"leden" jsonb,
  	"punten" jsonb,
  	"komt" jsonb,
  	"aanwezig" jsonb,
  	"volmachten" jsonb,
  	"stemmen" jsonb,
  	"voorstellen" jsonb,
  	"boete_op" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  CREATE INDEX IF NOT EXISTS "algemene_vergaderingen_datum_idx" ON "algemene_vergaderingen" USING btree ("datum");
  CREATE INDEX IF NOT EXISTS "algemene_vergaderingen_status_idx" ON "algemene_vergaderingen" USING btree ("status");
  CREATE INDEX IF NOT EXISTS "algemene_vergaderingen_updated_at_idx" ON "algemene_vergaderingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "algemene_vergaderingen_created_at_idx" ON "algemene_vergaderingen" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "algemene_vergaderingen" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_algemene_vergaderingen_soort";
  DROP TYPE IF EXISTS "public"."enum_algemene_vergaderingen_status";`)
}
