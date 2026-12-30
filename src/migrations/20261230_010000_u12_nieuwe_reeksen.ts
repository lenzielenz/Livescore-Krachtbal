import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Na de heenronde verdeelt de federatie U12 A en B over drie nieuwe reeksen: U12-1, U12-2 en U12-3. De ploegen
// verhuizen mee; teams.vroeger onthoudt waar ze begonnen (lib/ploeg-reeksen.ts). Elke ADD VALUE apart, zoals in
// 20260815_090000. De kalender staat in een eigen migratie: Postgres laat een nieuwe waarde pas toe na de commit.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const type of ['enum_teams_reeks', 'enum_matches_reeks', 'enum_trainingen_reeks', 'enum_competitieregels_bron_reeksen', 'enum_inschrijvingen_ploegen_reeks']) {
    for (const reeks of ['U12-1', 'U12-2', 'U12-3']) await db.execute(sql.raw(`ALTER TYPE "public"."${type}" ADD VALUE IF NOT EXISTS '${reeks}'`))
  }
  await db.execute(sql`ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "vroeger" varchar`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "teams" DROP COLUMN IF EXISTS "vroeger"`)
}
