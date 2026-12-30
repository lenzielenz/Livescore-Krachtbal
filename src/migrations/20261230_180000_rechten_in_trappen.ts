import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Rechten in trappen (lib/club-rechten.ts): wat de federatie bij een club uitzet, wat een club aan een lid geeft, en wat
// wacht op een lid zonder login. En: iedereen begint als lid, en wordt speler zodra zijn gegevens er zijn.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "clubs" ADD COLUMN IF NOT EXISTS "rechten_uit" varchar;
  ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "club_rechten" varchar;
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "wacht_rechten" varchar;
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "wordt_speler" boolean DEFAULT false;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "clubs" DROP COLUMN IF EXISTS "rechten_uit";
  ALTER TABLE "users" DROP COLUMN IF EXISTS "club_rechten";
  ALTER TABLE "players" DROP COLUMN IF EXISTS "wacht_rechten";
  ALTER TABLE "players" DROP COLUMN IF EXISTS "wordt_speler";`)
}
