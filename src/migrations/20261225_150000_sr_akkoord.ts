import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Het akkoord van de aangeduide scheidsrechter: wie bevestigde, en voor welke dag.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "matchsheets" ADD COLUMN IF NOT EXISTS "sr_akkoord_door" numeric;
  ALTER TABLE "matchsheets" ADD COLUMN IF NOT EXISTS "sr_akkoord_dag" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "matchsheets" DROP COLUMN IF EXISTS "sr_akkoord_door";
  ALTER TABLE "matchsheets" DROP COLUMN IF EXISTS "sr_akkoord_dag";`)
}
