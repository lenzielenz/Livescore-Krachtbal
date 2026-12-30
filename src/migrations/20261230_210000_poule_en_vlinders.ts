import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Spelers verdelen (lib/indeling.ts): bij een ploeg, in de poule (nog te verdelen) of vlinder (vult overal aan).
// Wie door een ledenbestand in de ploeg "In te delen" belandde, staat meteen in de poule.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`DO $$ BEGIN CREATE TYPE "public"."enum_players_indeling" AS ENUM('ploeg', 'poule', 'vlinder'); EXCEPTION WHEN duplicate_object THEN null; END $$;
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "indeling" "enum_players_indeling" DEFAULT 'ploeg';
  UPDATE "players" p SET "indeling" = 'poule' FROM "teams" t WHERE p."team_id" = t."id" AND t."name" LIKE 'In te delen%' AND p."soort_lid" IS DISTINCT FROM 'lid';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "players" DROP COLUMN IF EXISTS "indeling";
  DROP TYPE IF EXISTS "public"."enum_players_indeling";`)
}
