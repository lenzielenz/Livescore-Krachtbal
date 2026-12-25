import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Scheidsrechters die enkel vanuit hun account gekoppeld waren (users.official), kregen geen aanduidingen of
// herinneringen: die zoeken het account langs het dossier (officials.user). Vult die kant aan.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  UPDATE "officials" o SET "user_id" = u.id
    FROM (SELECT "official_id", min("id") AS id FROM "users" WHERE "official_id" IS NOT NULL GROUP BY "official_id") u
    WHERE u."official_id" = o."id" AND o."user_id" IS NULL;`)
}

export async function down(_: MigrateDownArgs): Promise<void> {
  // De koppeling klopt en blijft staan.
}
