import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Vergaderingen met hun verslag, de comités van de federatie en de documentenbibliotheek (/documenten).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_vergaderingen_status" AS ENUM('open', 'klaar');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_vergaderingen_zicht" AS ENUM('intern', 'clubs', 'leden', 'iedereen');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_documenten_soort" AS ENUM('verslag', 'formulier', 'reglement', 'draaiboek', 'folder', 'ander');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_documenten_zicht" AS ENUM('intern', 'clubs', 'leden', 'iedereen');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "organen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code" varchar NOT NULL,
  	"naam" varchar NOT NULL,
  	"kort" varchar,
  	"leden" jsonb,
  	"publiek" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "organen_id" integer;
  CREATE TABLE IF NOT EXISTS "vergaderingen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"orgaan" varchar,
  	"club_id" integer,
  	"titel" varchar NOT NULL,
  	"datum" timestamp(3) with time zone NOT NULL,
  	"plaats" varchar,
  	"status" "enum_vergaderingen_status" DEFAULT 'open' NOT NULL,
  	"zicht" "enum_vergaderingen_zicht" DEFAULT 'intern' NOT NULL,
  	"aanwezig" jsonb,
  	"punten" jsonb,
  	"door_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "vergaderingen_id" integer;
  CREATE TABLE IF NOT EXISTS "documenten" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titel" varchar NOT NULL,
  	"soort" "enum_documenten_soort" NOT NULL,
  	"orgaan" varchar,
  	"club_id" integer,
  	"datum" varchar,
  	"seizoen" varchar,
  	"zicht" "enum_documenten_zicht" DEFAULT 'intern' NOT NULL,
  	"ext" varchar NOT NULL,
  	"bestand" varchar,
  	"grootte" numeric,
  	"bron" varchar,
  	"door_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "documenten_id" integer;
  DO $$ BEGIN
    ALTER TABLE "vergaderingen" ADD CONSTRAINT "vergaderingen_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "vergaderingen" ADD CONSTRAINT "vergaderingen_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "documenten" ADD CONSTRAINT "documenten_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "documenten" ADD CONSTRAINT "documenten_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_organen_fk" FOREIGN KEY ("organen_id") REFERENCES "public"."organen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_vergaderingen_fk" FOREIGN KEY ("vergaderingen_id") REFERENCES "public"."vergaderingen"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documenten_fk" FOREIGN KEY ("documenten_id") REFERENCES "public"."documenten"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "organen_code_idx" ON "organen" USING btree ("code");
  CREATE INDEX IF NOT EXISTS "organen_updated_at_idx" ON "organen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "organen_created_at_idx" ON "organen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_organen_id_idx" ON "payload_locked_documents_rels" USING btree ("organen_id");
  CREATE INDEX IF NOT EXISTS "vergaderingen_orgaan_idx" ON "vergaderingen" USING btree ("orgaan");
  CREATE INDEX IF NOT EXISTS "vergaderingen_club_idx" ON "vergaderingen" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "vergaderingen_datum_idx" ON "vergaderingen" USING btree ("datum");
  CREATE INDEX IF NOT EXISTS "vergaderingen_door_idx" ON "vergaderingen" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "vergaderingen_updated_at_idx" ON "vergaderingen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "vergaderingen_created_at_idx" ON "vergaderingen" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_vergaderingen_id_idx" ON "payload_locked_documents_rels" USING btree ("vergaderingen_id");
  CREATE INDEX IF NOT EXISTS "documenten_soort_idx" ON "documenten" USING btree ("soort");
  CREATE INDEX IF NOT EXISTS "documenten_club_idx" ON "documenten" USING btree ("club_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "documenten_bron_idx" ON "documenten" USING btree ("bron");
  CREATE INDEX IF NOT EXISTS "documenten_door_idx" ON "documenten" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "documenten_updated_at_idx" ON "documenten" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "documenten_created_at_idx" ON "documenten" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_documenten_id_idx" ON "payload_locked_documents_rels" USING btree ("documenten_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_organen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_organen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "organen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_vergaderingen_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_vergaderingen_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "vergaderingen_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_documenten_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_documenten_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "documenten_id";
  DROP TABLE IF EXISTS "documenten" CASCADE;
  DROP TABLE IF EXISTS "vergaderingen" CASCADE;
  DROP TABLE IF EXISTS "organen" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_vergaderingen_status";
  DROP TYPE IF EXISTS "public"."enum_vergaderingen_zicht";
  DROP TYPE IF EXISTS "public"."enum_documenten_soort";
  DROP TYPE IF EXISTS "public"."enum_documenten_zicht";`)
}
