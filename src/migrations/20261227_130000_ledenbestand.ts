import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Kenmerk van de invoer waarmee een lid binnenkwam (/beheer/ledenbestand), om die te kunnen terugdraaien.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "import_ref" varchar;
  CREATE INDEX IF NOT EXISTS "players_import_ref_idx" ON "players" USING btree ("import_ref");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "players_import_ref_idx";
  ALTER TABLE "players" DROP COLUMN IF EXISTS "import_ref";`)
}
