import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Bekerwedstrijden: welke beker (BHH, BHD, … BU12) en welke ronde (1/16 … finale) — zie lib/beker.ts.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "public"."enum_matches_beker_code" AS ENUM('BHH', 'BHD', 'BLH', 'BLD', 'BU18J', 'BU18M', 'BU16J', 'BU16M', 'BU14J', 'BU14M', 'BU12');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  DO $$ BEGIN
    CREATE TYPE "public"."enum_matches_beker_ronde" AS ENUM('1/16', '1/8', '1/4', '1/2', 'finale');
  EXCEPTION WHEN duplicate_object THEN null; END $$;
  ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "beker_code" "enum_matches_beker_code";
  ALTER TABLE "matches" ADD COLUMN IF NOT EXISTS "beker_ronde" "enum_matches_beker_ronde";
  CREATE INDEX IF NOT EXISTS "matches_beker_code_idx" ON "matches" USING btree ("beker_code");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "matches_beker_code_idx";
  ALTER TABLE "matches" DROP COLUMN IF EXISTS "beker_ronde";
  ALTER TABLE "matches" DROP COLUMN IF EXISTS "beker_code";
  DROP TYPE IF EXISTS "public"."enum_matches_beker_ronde";
  DROP TYPE IF EXISTS "public"."enum_matches_beker_code";`)
}
