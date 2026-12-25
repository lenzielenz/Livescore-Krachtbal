import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Een nieuw recht op /beheer/rechten: in de supportersmodus aantekenen met vijf testspelers per ploeg
// (src/lib/testspelers.ts). Wat ermee gebeurt, zit in het bestaande JSON-veld matches.simpleScore.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_function_grants_functie" ADD VALUE IF NOT EXISTS 'testspelers';
  `)
}

// Een waarde uit een Postgres-enum halen kan niet zonder het type opnieuw te maken; ze ongebruikt laten staan is veilig.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "function_grants" WHERE "functie" = 'testspelers';
  `)
}
