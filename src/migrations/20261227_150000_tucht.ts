import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Tuchtzaken (/beheer/tucht): van uitsluiting tot beslissing en beroep.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_tuchtzaken_status" AS ENUM('open', 'beslist', 'gesloten');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "tuchtzaken" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"speler_id" integer,
  	"naam" varchar NOT NULL,
  	"club_id" integer,
  	"tegen_club_id" integer,
  	"match_id" integer,
  	"beker" boolean DEFAULT false,
  	"bron" varchar,
  	"sleutel" varchar,
  	"feiten" varchar NOT NULL,
  	"ontvangen" timestamp(3) with time zone NOT NULL,
  	"status" "enum_tuchtzaken_status" DEFAULT 'open' NOT NULL,
  	"rondes" jsonb,
  	"verweer" jsonb,
  	"boete_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "tuchtzaken" ADD CONSTRAINT "tuchtzaken_speler_id_players_id_fk" FOREIGN KEY ("speler_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "tuchtzaken" ADD CONSTRAINT "tuchtzaken_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "tuchtzaken" ADD CONSTRAINT "tuchtzaken_tegen_club_id_clubs_id_fk" FOREIGN KEY ("tegen_club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "tuchtzaken" ADD CONSTRAINT "tuchtzaken_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "tuchtzaken" ADD CONSTRAINT "tuchtzaken_boete_id_boetes_id_fk" FOREIGN KEY ("boete_id") REFERENCES "public"."boetes"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "tuchtzaken_speler_idx" ON "tuchtzaken" USING btree ("speler_id");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_club_idx" ON "tuchtzaken" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_tegen_club_idx" ON "tuchtzaken" USING btree ("tegen_club_id");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_match_idx" ON "tuchtzaken" USING btree ("match_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "tuchtzaken_sleutel_idx" ON "tuchtzaken" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_status_idx" ON "tuchtzaken" USING btree ("status");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_boete_idx" ON "tuchtzaken" USING btree ("boete_id");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_updated_at_idx" ON "tuchtzaken" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "tuchtzaken_created_at_idx" ON "tuchtzaken" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE IF EXISTS "tuchtzaken" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_tuchtzaken_status";`)
}
