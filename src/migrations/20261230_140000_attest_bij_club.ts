import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Een blanco medisch attest wacht eerst bij de club (lib/attest-club.ts): een nieuwe stand "Bij de club".
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TYPE "public"."enum_medische_attesten_status" ADD VALUE IF NOT EXISTS 'club' BEFORE 'goedgekeurd'`)
}

// Een waarde uit een Postgres-enum halen kan niet zonder de kolom om te bouwen. Wat nog bij een club ligt, gaat
// terug naar de federatie, zoals voordien.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`UPDATE "medische_attesten" SET "status" = 'nakijken' WHERE "status" = 'club'`)
}
