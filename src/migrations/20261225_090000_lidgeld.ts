import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Online inschrijven en lidgeld van een club: instellingen, aanvragen, lidgelden en hun betalingen.
// Enkel nieuwe tabellen.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_lid_aanvragen_soort_lid" AS ENUM('speler', 'lid');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_lid_aanvragen_geslacht" AS ENUM('m', 'v');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_lidgeld_betalingen_bron" AS ENUM('cash', 'overschrijving', 'bank');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "club_lidgeld" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"club_id" integer,
  	"open" boolean DEFAULT false,
  	"rekeninghouder" varchar,
  	"iban" varchar,
  	"tarieven" jsonb,
  	"schijven" numeric DEFAULT 1,
  	"binnen_dagen" numeric DEFAULT 14,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "club_lidgeld_id" integer;
  CREATE TABLE IF NOT EXISTS "lid_aanvragen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"club_id" integer,
  	"soort_lid" "enum_lid_aanvragen_soort_lid" DEFAULT 'speler',
  	"voornaam" varchar NOT NULL,
  	"achternaam" varchar NOT NULL,
  	"birth_date" varchar NOT NULL,
  	"geslacht" "enum_lid_aanvragen_geslacht" NOT NULL,
  	"email" varchar,
  	"ouder_email" varchar,
  	"telefoon" varchar,
  	"straat" varchar,
  	"postcode" varchar,
  	"gemeente" varchar,
  	"toestemming_foto" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "lid_aanvragen_id" integer;
  CREATE TABLE IF NOT EXISTS "lidgelden" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"club_id" integer,
  	"player_id" integer,
  	"naam" varchar NOT NULL,
  	"seizoen" varchar NOT NULL,
  	"soort" varchar,
  	"schijven" jsonb NOT NULL,
  	"kwijt" boolean DEFAULT false,
  	"sleutel" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "lidgelden_id" integer;
  CREATE TABLE IF NOT EXISTS "lidgeld_betalingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"lidgeld_id" integer NOT NULL,
  	"bedrag" numeric NOT NULL,
  	"datum" varchar NOT NULL,
  	"bron" "enum_lidgeld_betalingen_bron" NOT NULL,
  	"sleutel" varchar,
  	"door_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "lidgeld_betalingen_id" integer;
  DO $$ BEGIN
    ALTER TABLE "club_lidgeld" ADD CONSTRAINT "club_lidgeld_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "lid_aanvragen" ADD CONSTRAINT "lid_aanvragen_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "lidgelden" ADD CONSTRAINT "lidgelden_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "lidgelden" ADD CONSTRAINT "lidgelden_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "lidgeld_betalingen" ADD CONSTRAINT "lidgeld_betalingen_lidgeld_id_lidgelden_id_fk" FOREIGN KEY ("lidgeld_id") REFERENCES "public"."lidgelden"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "lidgeld_betalingen" ADD CONSTRAINT "lidgeld_betalingen_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_club_lidgeld_fk" FOREIGN KEY ("club_lidgeld_id") REFERENCES "public"."club_lidgeld"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lid_aanvragen_fk" FOREIGN KEY ("lid_aanvragen_id") REFERENCES "public"."lid_aanvragen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lidgelden_fk" FOREIGN KEY ("lidgelden_id") REFERENCES "public"."lidgelden"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_lidgeld_betalingen_fk" FOREIGN KEY ("lidgeld_betalingen_id") REFERENCES "public"."lidgeld_betalingen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "club_lidgeld_club_idx" ON "club_lidgeld" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "club_lidgeld_updated_at_idx" ON "club_lidgeld" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "club_lidgeld_created_at_idx" ON "club_lidgeld" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_club_lidgeld_id_idx" ON "payload_locked_documents_rels" USING btree ("club_lidgeld_id");
  CREATE INDEX IF NOT EXISTS "lid_aanvragen_club_idx" ON "lid_aanvragen" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "lid_aanvragen_updated_at_idx" ON "lid_aanvragen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "lid_aanvragen_created_at_idx" ON "lid_aanvragen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_lid_aanvragen_id_idx" ON "payload_locked_documents_rels" USING btree ("lid_aanvragen_id");
  CREATE INDEX IF NOT EXISTS "lidgelden_club_idx" ON "lidgelden" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "lidgelden_player_idx" ON "lidgelden" USING btree ("player_id");
  CREATE INDEX IF NOT EXISTS "lidgelden_seizoen_idx" ON "lidgelden" USING btree ("seizoen");
  CREATE UNIQUE INDEX IF NOT EXISTS "lidgelden_sleutel_idx" ON "lidgelden" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "lidgelden_updated_at_idx" ON "lidgelden" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "lidgelden_created_at_idx" ON "lidgelden" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_lidgelden_id_idx" ON "payload_locked_documents_rels" USING btree ("lidgelden_id");
  CREATE INDEX IF NOT EXISTS "lidgeld_betalingen_lidgeld_idx" ON "lidgeld_betalingen" USING btree ("lidgeld_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "lidgeld_betalingen_sleutel_idx" ON "lidgeld_betalingen" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "lidgeld_betalingen_door_idx" ON "lidgeld_betalingen" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "lidgeld_betalingen_updated_at_idx" ON "lidgeld_betalingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "lidgeld_betalingen_created_at_idx" ON "lidgeld_betalingen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_lidgeld_betalingen_id_idx" ON "payload_locked_documents_rels" USING btree ("lidgeld_betalingen_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_club_lidgeld_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_club_lidgeld_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "club_lidgeld_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_lid_aanvragen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_lid_aanvragen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "lid_aanvragen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_lidgelden_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_lidgelden_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "lidgelden_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_lidgeld_betalingen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_lidgeld_betalingen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "lidgeld_betalingen_id";
  DROP TABLE IF EXISTS "lidgeld_betalingen" CASCADE;
  DROP TABLE IF EXISTS "lidgelden" CASCADE;
  DROP TABLE IF EXISTS "lid_aanvragen" CASCADE;
  DROP TABLE IF EXISTS "club_lidgeld" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_lid_aanvragen_soort_lid";
  DROP TYPE IF EXISTS "public"."enum_lid_aanvragen_geslacht";
  DROP TYPE IF EXISTS "public"."enum_lidgeld_betalingen_bron";`)
}
