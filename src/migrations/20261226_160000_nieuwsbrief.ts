import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Nieuwsbrieven van de federatie en de clubs, en wie ze krijgt (/nieuwsbrief, /redactie/nieuwsbrief).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_nieuwsbrieven_status" AS ENUM('concept', 'bezig', 'klaar');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_nieuwsbrief_abonnees_status" AS ENUM('wacht', 'actief', 'uit');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE TABLE IF NOT EXISTS "nieuwsbrieven" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"club_id" integer,
  	"onderwerp" varchar NOT NULL,
  	"blokken" jsonb,
  	"status" "enum_nieuwsbrieven_status" DEFAULT 'concept' NOT NULL,
  	"html" varchar,
  	"platte_tekst" varchar,
  	"verstuurd_op" timestamp(3) with time zone,
  	"aantal" numeric DEFAULT 0,
  	"door_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "nieuwsbrieven_id" integer;
  CREATE TABLE IF NOT EXISTS "nieuwsbrief_abonnees" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"sleutel" varchar NOT NULL,
  	"email" varchar NOT NULL,
  	"club_id" integer,
  	"status" "enum_nieuwsbrief_abonnees_status" DEFAULT 'wacht' NOT NULL,
  	"token" varchar NOT NULL,
  	"bron" varchar,
  	"sinds" timestamp(3) with time zone,
  	"laatste" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "nieuwsbrief_abonnees_id" integer;
  DO $$ BEGIN
    ALTER TABLE "nieuwsbrieven" ADD CONSTRAINT "nieuwsbrieven_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "nieuwsbrieven" ADD CONSTRAINT "nieuwsbrieven_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "nieuwsbrief_abonnees" ADD CONSTRAINT "nieuwsbrief_abonnees_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_nieuwsbrieven_fk" FOREIGN KEY ("nieuwsbrieven_id") REFERENCES "public"."nieuwsbrieven"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_nieuwsbrief_abonnees_fk" FOREIGN KEY ("nieuwsbrief_abonnees_id") REFERENCES "public"."nieuwsbrief_abonnees"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE INDEX IF NOT EXISTS "nieuwsbrieven_club_idx" ON "nieuwsbrieven" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "nieuwsbrieven_verstuurd_op_idx" ON "nieuwsbrieven" USING btree ("verstuurd_op");
  CREATE INDEX IF NOT EXISTS "nieuwsbrieven_door_idx" ON "nieuwsbrieven" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "nieuwsbrieven_updated_at_idx" ON "nieuwsbrieven" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "nieuwsbrieven_created_at_idx" ON "nieuwsbrieven" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_nieuwsbrieven_id_idx" ON "payload_locked_documents_rels" USING btree ("nieuwsbrieven_id");
  CREATE UNIQUE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_sleutel_idx" ON "nieuwsbrief_abonnees" USING btree ("sleutel");
  CREATE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_email_idx" ON "nieuwsbrief_abonnees" USING btree ("email");
  CREATE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_club_idx" ON "nieuwsbrief_abonnees" USING btree ("club_id");
  CREATE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_status_idx" ON "nieuwsbrief_abonnees" USING btree ("status");
  CREATE UNIQUE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_token_idx" ON "nieuwsbrief_abonnees" USING btree ("token");
  CREATE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_updated_at_idx" ON "nieuwsbrief_abonnees" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "nieuwsbrief_abonnees_created_at_idx" ON "nieuwsbrief_abonnees" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_nieuwsbrief_abonnees_id_idx" ON "payload_locked_documents_rels" USING btree ("nieuwsbrief_abonnees_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_nieuwsbrieven_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_nieuwsbrieven_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "nieuwsbrieven_id";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_nieuwsbrief_abonnees_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_nieuwsbrief_abonnees_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "nieuwsbrief_abonnees_id";
  DROP TABLE IF EXISTS "nieuwsbrief_abonnees" CASCADE;
  DROP TABLE IF EXISTS "nieuwsbrieven" CASCADE;
  DROP TYPE IF EXISTS "public"."enum_nieuwsbrieven_status";
  DROP TYPE IF EXISTS "public"."enum_nieuwsbrief_abonnees_status";`)
}
