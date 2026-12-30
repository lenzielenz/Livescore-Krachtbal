import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Referendum (lib/referendum.ts): eerst geven de clubs hun namen door, dan pas start het stemmen. Per deelnemer het spoor
// van zijn bericht (verstuurd, toegekomen, geopend, gestemd) en zijn persoonlijke link; een stem is definitief. Rondes die
// nog niet bekendgemaakt zijn, beginnen opnieuw bij de namen. Het minimum aantal wedstrijden vervalt.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TYPE "public"."enum_referendum_rondes_status" ADD VALUE IF NOT EXISTS 'doorgeven' BEFORE 'open';`)
  await db.execute(sql`DO $$ BEGIN CREATE TYPE "public"."enum_referendum_rondes_stemmers" AS ENUM('doorgegeven', 'reeks'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_referendum_deelnemers_competitie" AS ENUM('heren', 'dames'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "aantal_namen" numeric DEFAULT 4;
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "stemmers" "enum_referendum_rondes_stemmers" DEFAULT 'doorgegeven';
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "doorgeven_tot" timestamp(3) with time zone;
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "stemmen_tot" timestamp(3) with time zone;
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "gevraagd_op" timestamp(3) with time zone;
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "min_wedstrijden";
  UPDATE "referendum_rondes" SET "status" = 'voorbereiding', "peildatum" = NULL WHERE "status" IN ('open', 'gesloten');
  ALTER TABLE "referendum_stemmen" ADD COLUMN IF NOT EXISTS "sleutel" varchar;
  CREATE TABLE IF NOT EXISTS "referendum_deelnemers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"ronde_id" integer NOT NULL,
  	"speler_id" integer NOT NULL,
  	"club_id" integer,
  	"competitie" "enum_referendum_deelnemers_competitie" NOT NULL,
  	"kandidaat" boolean DEFAULT true,
  	"sleutel" varchar NOT NULL,
  	"token" varchar,
  	"email" varchar,
  	"mail_id" varchar,
  	"mail_fout" varchar,
  	"verstuurd_op" timestamp(3) with time zone,
  	"toegekomen_op" timestamp(3) with time zone,
  	"geopend_op" timestamp(3) with time zone,
  	"gestemd_op" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "referendum_deelnemers_id" integer;
  DO $$ BEGIN
    ALTER TABLE "referendum_deelnemers" ADD CONSTRAINT "referendum_deelnemers_ronde_id_referendum_rondes_id_fk" FOREIGN KEY ("ronde_id") REFERENCES "public"."referendum_rondes"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "referendum_deelnemers" ADD CONSTRAINT "referendum_deelnemers_speler_id_players_id_fk" FOREIGN KEY ("speler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "referendum_deelnemers" ADD CONSTRAINT "referendum_deelnemers_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_referendum_deelnemers_fk" FOREIGN KEY ("referendum_deelnemers_id") REFERENCES "public"."referendum_deelnemers"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "referendum_deelnemers_ronde_idx" ON "referendum_deelnemers" USING btree ("ronde_id");
  CREATE INDEX IF NOT EXISTS "referendum_deelnemers_speler_idx" ON "referendum_deelnemers" USING btree ("speler_id");
  CREATE INDEX IF NOT EXISTS "referendum_deelnemers_club_idx" ON "referendum_deelnemers" USING btree ("club_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "referendum_deelnemers_sleutel_idx" ON "referendum_deelnemers" USING btree ("sleutel");
  CREATE UNIQUE INDEX IF NOT EXISTS "referendum_deelnemers_token_idx" ON "referendum_deelnemers" USING btree ("token");
  CREATE INDEX IF NOT EXISTS "referendum_deelnemers_updated_at_idx" ON "referendum_deelnemers" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "referendum_deelnemers_created_at_idx" ON "referendum_deelnemers" USING btree ("created_at");
  CREATE UNIQUE INDEX IF NOT EXISTS "referendum_stemmen_sleutel_idx" ON "referendum_stemmen" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_referendum_deelnemers_id_idx" ON "payload_locked_documents_rels" USING btree ("referendum_deelnemers_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // De status 'doorgeven' blijft in de lijst staan (Postgres haalt er geen waarde uit); rondes gaan wel terug.
  await db.execute(sql`UPDATE "referendum_rondes" SET "status" = 'voorbereiding' WHERE "status"::text = 'doorgeven';
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "referendum_deelnemers_id";
  DROP TABLE IF EXISTS "referendum_deelnemers" CASCADE;
  ALTER TABLE "referendum_stemmen" DROP COLUMN IF EXISTS "sleutel";
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "aantal_namen";
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "stemmers";
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "doorgeven_tot";
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "stemmen_tot";
  ALTER TABLE "referendum_rondes" DROP COLUMN IF EXISTS "gevraagd_op";
  ALTER TABLE "referendum_rondes" ADD COLUMN IF NOT EXISTS "min_wedstrijden" numeric DEFAULT 5;
  DROP TYPE IF EXISTS "public"."enum_referendum_deelnemers_competitie";
  DROP TYPE IF EXISTS "public"."enum_referendum_rondes_stemmers";`)
}
