import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Inschrijven compleet: ouder, helpers en opmerking, toeslag bij laat betalen, en "Blijf je?" voor bestaande leden.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "helpt" jsonb;
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "helpt_nota" varchar;
  ALTER TABLE "club_lidgeld" ADD COLUMN IF NOT EXISTS "toeslagen" jsonb;
  ALTER TABLE "club_lidgeld" ADD COLUMN IF NOT EXISTS "verleng_seizoen" varchar;
  ALTER TABLE "club_lidgeld" ADD COLUMN IF NOT EXISTS "verleng_tegen" varchar;
  ALTER TABLE "lidgelden" ADD COLUMN IF NOT EXISTS "toeslagen" jsonb;
  ALTER TABLE "lid_aanvragen" ADD COLUMN IF NOT EXISTS "ouder_naam" varchar;
  ALTER TABLE "lid_aanvragen" ADD COLUMN IF NOT EXISTS "ouder_telefoon" varchar;
  ALTER TABLE "lid_aanvragen" ADD COLUMN IF NOT EXISTS "ouder2_email" varchar;
  ALTER TABLE "lid_aanvragen" ADD COLUMN IF NOT EXISTS "helpt" jsonb;
  ALTER TABLE "lid_aanvragen" ADD COLUMN IF NOT EXISTS "opmerking" varchar;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_lid_verlengingen_antwoord" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "lid_verlengingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"player_id" integer NOT NULL,
  	"seizoen" varchar NOT NULL,
  	"antwoord" "enum_lid_verlengingen_antwoord" NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "lid_verlengingen_id" integer;
  DO $$ BEGIN
    ALTER TABLE "lid_verlengingen" ADD CONSTRAINT "lid_verlengingen_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lid_verlengingen_fk" FOREIGN KEY ("lid_verlengingen_id") REFERENCES "public"."lid_verlengingen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "lid_verlengingen_player_idx" ON "lid_verlengingen" USING btree ("player_id");
  CREATE INDEX IF NOT EXISTS "lid_verlengingen_seizoen_idx" ON "lid_verlengingen" USING btree ("seizoen");
  CREATE UNIQUE INDEX IF NOT EXISTS "lid_verlengingen_sleutel_idx" ON "lid_verlengingen" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "lid_verlengingen_updated_at_idx" ON "lid_verlengingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "lid_verlengingen_created_at_idx" ON "lid_verlengingen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_lid_verlengingen_id_idx" ON "payload_locked_documents_rels" USING btree ("lid_verlengingen_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "players" DROP COLUMN IF EXISTS "helpt";
  ALTER TABLE "players" DROP COLUMN IF EXISTS "helpt_nota";
  ALTER TABLE "club_lidgeld" DROP COLUMN IF EXISTS "toeslagen";
  ALTER TABLE "club_lidgeld" DROP COLUMN IF EXISTS "verleng_seizoen";
  ALTER TABLE "club_lidgeld" DROP COLUMN IF EXISTS "verleng_tegen";
  ALTER TABLE "lidgelden" DROP COLUMN IF EXISTS "toeslagen";
  ALTER TABLE "lid_aanvragen" DROP COLUMN IF EXISTS "ouder_naam";
  ALTER TABLE "lid_aanvragen" DROP COLUMN IF EXISTS "ouder_telefoon";
  ALTER TABLE "lid_aanvragen" DROP COLUMN IF EXISTS "ouder2_email";
  ALTER TABLE "lid_aanvragen" DROP COLUMN IF EXISTS "helpt";
  ALTER TABLE "lid_aanvragen" DROP COLUMN IF EXISTS "opmerking";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_lid_verlengingen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_lid_verlengingen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "lid_verlengingen_id";
  DROP TABLE IF EXISTS "lid_verlengingen" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_lid_verlengingen_antwoord";`)
}
