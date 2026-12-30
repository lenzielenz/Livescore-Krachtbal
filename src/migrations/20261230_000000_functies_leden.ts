import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Functies van een lid dat nog geen login heeft (coach, trainer … met zijn ploegen). Zodra er een account aan het lid
// hangt, gaan ze daarheen (lib/lid-functies.ts).
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "wacht_functies" varchar;
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "wacht_teams" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "players" DROP COLUMN IF EXISTS "wacht_functies";
  ALTER TABLE "players" DROP COLUMN IF EXISTS "wacht_teams";`)
}
