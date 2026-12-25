import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Seizoen afsluiten (/beheer/seizoen): beslissingen per seizoen, en testwedstrijden op neutraal terrein.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "test_voor" varchar;
  ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "plaats" varchar;
  CREATE INDEX IF NOT EXISTS "matches_test_voor_idx" ON "matches" USING btree ("test_voor");
  CREATE TABLE IF NOT EXISTS "seizoenen" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"seizoen" varchar NOT NULL,
  	"keuzes" jsonb,
  	"besluit" jsonb,
  	"strafpunten" jsonb,
  	"vastgelegd_op" timestamp(3) with time zone,
  	"doorgeschoven_op" timestamp(3) with time zone,
  	"door_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "seizoenen" ADD CONSTRAINT "seizoenen_door_id_users_id_fk" FOREIGN KEY ("door_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  CREATE UNIQUE INDEX IF NOT EXISTS "seizoenen_seizoen_idx" ON "seizoenen" USING btree ("seizoen");
  CREATE INDEX IF NOT EXISTS "seizoenen_door_idx" ON "seizoenen" USING btree ("door_id");
  CREATE INDEX IF NOT EXISTS "seizoenen_updated_at_idx" ON "seizoenen" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "seizoenen_created_at_idx" ON "seizoenen" USING btree ("created_at");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "matches_test_voor_idx";
  ALTER TABLE "matches" DROP COLUMN IF EXISTS "plaats";
  ALTER TABLE "matches" DROP COLUMN IF EXISTS "test_voor";
  DROP TABLE IF EXISTS "seizoenen" CASCADE;`)
}
