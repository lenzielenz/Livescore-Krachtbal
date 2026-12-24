import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Trainingsuren met "Kom je?", vervoer en taken per wedstrijd, feedback van de coach en clubmateriaal.
// Enkel nieuwe tabellen.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_training_komt_antwoord" AS ENUM('ja', 'nee');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_speler_feedback_soort" AS ENUM('top', 'werkpunt');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "training_uren" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"team_id" integer,
  	"weekdag" numeric,
  	"datum" varchar,
  	"uur" varchar NOT NULL,
  	"plaats" varchar,
  	"afgelast" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "training_uren_id" integer;
  CREATE TABLE IF NOT EXISTS "training_komt" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"uren_id" integer NOT NULL,
  	"player_id" integer NOT NULL,
  	"datum" varchar NOT NULL,
  	"antwoord" "enum_training_komt_antwoord" NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "training_komt_id" integer;
  CREATE TABLE IF NOT EXISTS "match_ritten" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"match_id" integer NOT NULL,
  	"team_id" integer,
  	"user_id" integer,
  	"plaatsen" numeric NOT NULL,
  	"vertrek" varchar,
  	"spelers" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "match_ritten_id" integer;
  CREATE TABLE IF NOT EXISTS "match_taken" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"match_id" integer NOT NULL,
  	"team_id" integer,
  	"wat" varchar NOT NULL,
  	"aantal" numeric NOT NULL,
  	"wie" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "match_taken_id" integer;
  CREATE TABLE IF NOT EXISTS "speler_feedback" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"player_id" integer NOT NULL,
  	"door_id" integer,
  	"naam" varchar,
  	"soort" "enum_speler_feedback_soort" NOT NULL,
  	"tekst" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "speler_feedback_id" integer;
  CREATE TABLE IF NOT EXISTS "club_materiaal" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"club_id" integer,
  	"naam" varchar NOT NULL,
  	"aantal" numeric NOT NULL,
  	"uit" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "club_materiaal_id" integer;
  DO $$ BEGIN
    ALTER TABLE "training_uren" ADD CONSTRAINT "training_uren_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "training_komt" ADD CONSTRAINT "training_komt_uren_id_training_uren_id_fk" FOREIGN KEY ("uren_id") REFERENCES "public"."training_uren"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "training_komt" ADD CONSTRAINT "training_komt_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_ritten" ADD CONSTRAINT "match_ritten_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_ritten" ADD CONSTRAINT "match_ritten_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_ritten" ADD CONSTRAINT "match_ritten_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_taken" ADD CONSTRAINT "match_taken_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "match_taken" ADD CONSTRAINT "match_taken_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "speler_feedback" ADD CONSTRAINT "speler_feedback_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "speler_feedback" ADD CONSTRAINT "speler_feedback_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "club_materiaal" ADD CONSTRAINT "club_materiaal_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_training_uren_fk" FOREIGN KEY ("training_uren_id") REFERENCES "public"."training_uren"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_training_komt_fk" FOREIGN KEY ("training_komt_id") REFERENCES "public"."training_komt"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_match_ritten_fk" FOREIGN KEY ("match_ritten_id") REFERENCES "public"."match_ritten"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_match_taken_fk" FOREIGN KEY ("match_taken_id") REFERENCES "public"."match_taken"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_speler_feedback_fk" FOREIGN KEY ("speler_feedback_id") REFERENCES "public"."speler_feedback"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_club_materiaal_fk" FOREIGN KEY ("club_materiaal_id") REFERENCES "public"."club_materiaal"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "training_uren_team_idx" ON "training_uren" USING btree ("team_id");
  CREATE INDEX IF NOT EXISTS "training_uren_updated_at_idx" ON "training_uren" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "training_uren_created_at_idx" ON "training_uren" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_training_uren_id_idx" ON "payload_locked_documents_rels" USING btree ("training_uren_id");
  CREATE INDEX IF NOT EXISTS "training_komt_uren_idx" ON "training_komt" USING btree ("uren_id");
  CREATE INDEX IF NOT EXISTS "training_komt_player_idx" ON "training_komt" USING btree ("player_id");
  CREATE INDEX IF NOT EXISTS "training_komt_datum_idx" ON "training_komt" USING btree ("datum");
  CREATE UNIQUE INDEX IF NOT EXISTS "training_komt_sleutel_idx" ON "training_komt" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "training_komt_updated_at_idx" ON "training_komt" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "training_komt_created_at_idx" ON "training_komt" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_training_komt_id_idx" ON "payload_locked_documents_rels" USING btree ("training_komt_id");
  CREATE INDEX IF NOT EXISTS "match_ritten_match_idx" ON "match_ritten" USING btree ("match_id");
  CREATE INDEX IF NOT EXISTS "match_ritten_team_idx" ON "match_ritten" USING btree ("team_id");
  CREATE INDEX IF NOT EXISTS "match_ritten_user_idx" ON "match_ritten" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "match_ritten_updated_at_idx" ON "match_ritten" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "match_ritten_created_at_idx" ON "match_ritten" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_match_ritten_id_idx" ON "payload_locked_documents_rels" USING btree ("match_ritten_id");
  CREATE INDEX IF NOT EXISTS "match_taken_match_idx" ON "match_taken" USING btree ("match_id");
  CREATE INDEX IF NOT EXISTS "match_taken_team_idx" ON "match_taken" USING btree ("team_id");
  CREATE INDEX IF NOT EXISTS "match_taken_updated_at_idx" ON "match_taken" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "match_taken_created_at_idx" ON "match_taken" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_match_taken_id_idx" ON "payload_locked_documents_rels" USING btree ("match_taken_id");
  CREATE INDEX IF NOT EXISTS "speler_feedback_player_idx" ON "speler_feedback" USING btree ("player_id");
  CREATE INDEX IF NOT EXISTS "speler_feedback_door_idx" ON "speler_feedback" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "speler_feedback_updated_at_idx" ON "speler_feedback" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "speler_feedback_created_at_idx" ON "speler_feedback" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_speler_feedback_id_idx" ON "payload_locked_documents_rels" USING btree ("speler_feedback_id");
  CREATE INDEX IF NOT EXISTS "club_materiaal_club_idx" ON "club_materiaal" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "club_materiaal_updated_at_idx" ON "club_materiaal" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "club_materiaal_created_at_idx" ON "club_materiaal" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_club_materiaal_id_idx" ON "payload_locked_documents_rels" USING btree ("club_materiaal_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_training_uren_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_training_uren_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "training_uren_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_training_komt_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_training_komt_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "training_komt_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_match_ritten_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_match_ritten_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "match_ritten_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_match_taken_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_match_taken_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "match_taken_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_speler_feedback_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_speler_feedback_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "speler_feedback_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_club_materiaal_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_club_materiaal_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "club_materiaal_id";
  DROP TABLE IF EXISTS "club_materiaal" CASCADE;
  DROP TABLE IF EXISTS "speler_feedback" CASCADE;
  DROP TABLE IF EXISTS "match_taken" CASCADE;
  DROP TABLE IF EXISTS "match_ritten" CASCADE;
  DROP TABLE IF EXISTS "training_komt" CASCADE;
  DROP TABLE IF EXISTS "training_uren" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_training_komt_antwoord";
  DROP TYPE IF EXISTS "public"."enum_speler_feedback_soort";`)
}
