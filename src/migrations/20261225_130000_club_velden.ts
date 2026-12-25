import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Aantal velden bij de club zelf. Clubs die het al opgaven bij een seizoensinschrijving, houden dat.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "velden" numeric DEFAULT 1;
  UPDATE "clubs" SET "velden" = i."aantal_velden"
  FROM (SELECT DISTINCT ON ("club_id") "club_id", "aantal_velden" FROM "inschrijvingen" WHERE "aantal_velden" IS NOT NULL ORDER BY "club_id", "updated_at" DESC) i
  WHERE i."club_id" = "clubs"."id";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "clubs" DROP COLUMN IF EXISTS "velden";`)
}
