import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Scheidsrechters: per speeldag doorgeven wanneer je kan (sr_beschikbaarheid) en de afspraken per
// scheidsrechter (sr_profielen: vervoer, vertrekplaats, toegelaten terreinen, clubs en reeksen). Plus de
// functietoekenning "Scheidsrechters verdelen" voor wie dat in het comité doet. Enkel nieuwe tabellen en
// één extra enum-waarde: niets van de bestaande gegevens verandert.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_function_grants_functie" ADD VALUE IF NOT EXISTS 'beheer/scheidsrechters';

  DO $$ BEGIN
    CREATE TYPE "public"."enum_sr_profielen_vervoer" AS ENUM('auto', 'fiets', 'openbaar', 'meerijden');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_sr_beschikbaarheid_voormiddag" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_sr_beschikbaarheid_namiddag" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_sr_beschikbaarheid_avond" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;

  CREATE TABLE IF NOT EXISTS "sr_profielen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"official_id" integer NOT NULL,
  	"vervoer" "enum_sr_profielen_vervoer",
  	"plaats" varchar,
  	"lat" numeric,
  	"lng" numeric,
  	"beperkt" boolean DEFAULT false,
  	"terreinen" jsonb,
  	"niet_clubs" jsonb,
  	"reeksen" jsonb,
  	"max_per_dag" numeric,
  	"notitie" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "sr_beschikbaarheid" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"official_id" integer NOT NULL,
  	"dag" varchar NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"voormiddag" "enum_sr_beschikbaarheid_voormiddag",
  	"namiddag" "enum_sr_beschikbaarheid_namiddag",
  	"avond" "enum_sr_beschikbaarheid_avond",
  	"opmerking" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "sr_profielen_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "sr_beschikbaarheid_id" integer;

  DO $$ BEGIN
    ALTER TABLE "sr_profielen" ADD CONSTRAINT "sr_profielen_official_id_officials_id_fk" FOREIGN KEY ("official_id") REFERENCES "public"."officials"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "sr_beschikbaarheid" ADD CONSTRAINT "sr_beschikbaarheid_official_id_officials_id_fk" FOREIGN KEY ("official_id") REFERENCES "public"."officials"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sr_profielen_fk" FOREIGN KEY ("sr_profielen_id") REFERENCES "public"."sr_profielen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sr_beschikbaarheid_fk" FOREIGN KEY ("sr_beschikbaarheid_id") REFERENCES "public"."sr_beschikbaarheid"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "sr_profielen_official_idx" ON "sr_profielen" USING btree ("official_id");
  CREATE INDEX IF NOT EXISTS "sr_profielen_updated_at_idx" ON "sr_profielen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "sr_profielen_created_at_idx" ON "sr_profielen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "sr_beschikbaarheid_official_idx" ON "sr_beschikbaarheid" USING btree ("official_id");
  CREATE INDEX IF NOT EXISTS "sr_beschikbaarheid_dag_idx" ON "sr_beschikbaarheid" USING btree ("dag");
  CREATE UNIQUE INDEX IF NOT EXISTS "sr_beschikbaarheid_sleutel_idx" ON "sr_beschikbaarheid" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "sr_beschikbaarheid_updated_at_idx" ON "sr_beschikbaarheid" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "sr_beschikbaarheid_created_at_idx" ON "sr_beschikbaarheid" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_sr_profielen_id_idx" ON "payload_locked_documents_rels" USING btree ("sr_profielen_id");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_sr_beschikbaarheid_id_idx" ON "payload_locked_documents_rels" USING btree ("sr_beschikbaarheid_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // De enum-waarde 'beheer/scheidsrechters' kan Postgres niet weghalen; ze blijft onschadelijk staan.
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_sr_profielen_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_sr_beschikbaarheid_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_sr_profielen_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_sr_beschikbaarheid_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "sr_profielen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "sr_beschikbaarheid_id";
  DROP TABLE IF EXISTS "sr_beschikbaarheid" CASCADE;
  DROP TABLE IF EXISTS "sr_profielen" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_sr_beschikbaarheid_voormiddag";
  DROP TYPE IF EXISTS "public"."enum_sr_beschikbaarheid_namiddag";
  DROP TYPE IF EXISTS "public"."enum_sr_beschikbaarheid_avond";
  DROP TYPE IF EXISTS "public"."enum_sr_profielen_vervoer";`)
}
