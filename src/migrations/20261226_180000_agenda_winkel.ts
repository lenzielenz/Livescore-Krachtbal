import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// De agenda met inschrijvingen (/agenda) en het bestellen van ballen (/bestellen).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_activiteiten_soort" AS ENUM('instap', 'opleiding', 'activiteit');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_activiteiten_inschrijven" AS ENUM('nee', 'personen', 'ploegen');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_bestellingen_levering" AS ENUM('afhalen', 'verzenden');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_bestellingen_status" AS ENUM('nieuw', 'klaar', 'afgerond', 'geannuleerd');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "activiteiten" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"soort" "enum_activiteiten_soort" NOT NULL,
  	"club_id" integer,
  	"titel" varchar NOT NULL,
  	"dag" varchar NOT NULL,
  	"uur" varchar,
  	"tot" varchar,
  	"plaats" varchar,
  	"info" varchar,
  	"link" varchar,
  	"inschrijven" "enum_activiteiten_inschrijven" DEFAULT 'nee' NOT NULL,
  	"sluit" varchar,
  	"max" numeric,
  	"prijs" numeric,
  	"afgelast" boolean DEFAULT false,
  	"bron" varchar,
  	"weg" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "activiteiten_id" integer;
  CREATE TABLE IF NOT EXISTS "activiteit_inschrijvingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"activiteit_id" integer NOT NULL,
  	"club_id" integer,
  	"user_id" integer,
  	"naam" varchar NOT NULL,
  	"aantallen" jsonb,
  	"personen" numeric DEFAULT 1,
  	"opmerking" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "activiteit_inschrijvingen_id" integer;
  CREATE TABLE IF NOT EXISTS "artikelen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code" varchar NOT NULL,
  	"prijs" numeric,
  	"voorraad" boolean,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "artikelen_id" integer;
  CREATE TABLE IF NOT EXISTS "bestellingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer,
  	"club_id" integer,
  	"naam" varchar NOT NULL,
  	"email" varchar NOT NULL,
  	"telefoon" varchar,
  	"levering" "enum_bestellingen_levering" NOT NULL,
  	"adres" varchar,
  	"opmerking" varchar,
  	"lijnen" jsonb NOT NULL,
  	"verzend_prijs" numeric DEFAULT 0,
  	"status" "enum_bestellingen_status" DEFAULT 'nieuw' NOT NULL,
  	"betaald" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "bestellingen_id" integer;
  DO $$ BEGIN
    ALTER TABLE "activiteiten" ADD CONSTRAINT "activiteiten_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "activiteit_inschrijvingen" ADD CONSTRAINT "activiteit_inschrijvingen_activiteit_id_activiteiten_id_fk" FOREIGN KEY ("activiteit_id") REFERENCES "public"."activiteiten"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "activiteit_inschrijvingen" ADD CONSTRAINT "activiteit_inschrijvingen_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "activiteit_inschrijvingen" ADD CONSTRAINT "activiteit_inschrijvingen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "bestellingen" ADD CONSTRAINT "bestellingen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "bestellingen" ADD CONSTRAINT "bestellingen_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_activiteiten_fk" FOREIGN KEY ("activiteiten_id") REFERENCES "public"."activiteiten"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_activiteit_inschrijvingen_fk" FOREIGN KEY ("activiteit_inschrijvingen_id") REFERENCES "public"."activiteit_inschrijvingen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_artikelen_fk" FOREIGN KEY ("artikelen_id") REFERENCES "public"."artikelen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_bestellingen_fk" FOREIGN KEY ("bestellingen_id") REFERENCES "public"."bestellingen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "activiteiten_club_idx" ON "activiteiten" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "activiteiten_dag_idx" ON "activiteiten" USING btree ("dag");
  CREATE UNIQUE INDEX IF NOT EXISTS "activiteiten_bron_idx" ON "activiteiten" USING btree ("bron");
  CREATE INDEX IF NOT EXISTS "activiteiten_updated_at_idx" ON "activiteiten" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "activiteiten_created_at_idx" ON "activiteiten" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_activiteiten_id_idx" ON "payload_locked_documents_rels" USING btree ("activiteiten_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "activiteit_inschrijvingen_sleutel_idx" ON "activiteit_inschrijvingen" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "activiteit_inschrijvingen_activiteit_idx" ON "activiteit_inschrijvingen" USING btree ("activiteit_id");
  CREATE INDEX IF NOT EXISTS "activiteit_inschrijvingen_club_idx" ON "activiteit_inschrijvingen" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "activiteit_inschrijvingen_user_idx" ON "activiteit_inschrijvingen" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "activiteit_inschrijvingen_updated_at_idx" ON "activiteit_inschrijvingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "activiteit_inschrijvingen_created_at_idx" ON "activiteit_inschrijvingen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_activiteit_inschrijvingen_id_idx" ON "payload_locked_documents_rels" USING btree ("activiteit_inschrijvingen_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "artikelen_code_idx" ON "artikelen" USING btree ("code");
  CREATE INDEX IF NOT EXISTS "artikelen_updated_at_idx" ON "artikelen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "artikelen_created_at_idx" ON "artikelen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_artikelen_id_idx" ON "payload_locked_documents_rels" USING btree ("artikelen_id");
  CREATE INDEX IF NOT EXISTS "bestellingen_user_idx" ON "bestellingen" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "bestellingen_club_idx" ON "bestellingen" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "bestellingen_status_idx" ON "bestellingen" USING btree ("status");
  CREATE INDEX IF NOT EXISTS "bestellingen_updated_at_idx" ON "bestellingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "bestellingen_created_at_idx" ON "bestellingen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_bestellingen_id_idx" ON "payload_locked_documents_rels" USING btree ("bestellingen_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_activiteiten_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_activiteiten_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "activiteiten_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_activiteit_inschrijvingen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_activiteit_inschrijvingen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "activiteit_inschrijvingen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_artikelen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_artikelen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "artikelen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_bestellingen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_bestellingen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "bestellingen_id";
  DROP TABLE IF EXISTS "bestellingen" CASCADE;
  DROP TABLE IF EXISTS "artikelen" CASCADE;
  DROP TABLE IF EXISTS "activiteit_inschrijvingen" CASCADE;
  DROP TABLE IF EXISTS "activiteiten" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_activiteiten_soort";
  DROP TYPE IF EXISTS "public"."enum_activiteiten_inschrijven";
  DROP TYPE IF EXISTS "public"."enum_bestellingen_levering";
  DROP TYPE IF EXISTS "public"."enum_bestellingen_status";`)
}
