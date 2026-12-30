import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Een scheidsrechter vult zelf in hoe hij komt, hoe ver hij wil rijden en voor welke clubs hij openstaat.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TYPE "public"."enum_sr_profielen_vervoer" ADD VALUE IF NOT EXISTS 'tevoet'`)
  await db.execute(sql`ALTER TABLE "sr_profielen" ADD COLUMN IF NOT EXISTS "max_km" numeric`)
  await db.execute(sql`ALTER TABLE "sr_profielen" ADD COLUMN IF NOT EXISTS "zelf_op" timestamp(3) with time zone`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`ALTER TABLE "sr_profielen" DROP COLUMN IF EXISTS "max_km"`)
  await db.execute(sql`ALTER TABLE "sr_profielen" DROP COLUMN IF EXISTS "zelf_op"`)
}
