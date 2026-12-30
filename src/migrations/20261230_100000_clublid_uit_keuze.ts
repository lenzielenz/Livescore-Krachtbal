import { MigrateUpArgs, sql } from '@payloadcms/db-postgres'

// Wie een club koos, is er lid van (lib/clublid.ts). Vanaf nu zet het account die rol zelf; hier de accounts die hun club
// al kozen. Wie de federatie, een club of de site beheert, is meer dan een gewoon lid en houdt zijn rol.
export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  const erbij = await db.execute(sql`
    INSERT INTO "users_roles" ("order", "parent_id", "value")
    SELECT COALESCE((SELECT MAX(r."order") FROM "users_roles" r WHERE r."parent_id" = u."id"), 0) + 1, u."id", 'club-lid'
    FROM "users" u
    WHERE u."club_id" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "users_roles" r
        WHERE r."parent_id" = u."id" AND r."value"::text IN ('admin', 'federatie', 'club-beheerder', 'club-medewerker', 'club-lid')
      )`)
  await db.execute(sql`
    DELETE FROM "users_roles" v
    WHERE v."value"::text = 'viewer'
      AND EXISTS (SELECT 1 FROM "users_roles" r WHERE r."parent_id" = v."parent_id" AND r."value"::text = 'club-lid')`)
  payload.logger.info(`[clublid] ${erbij.rowCount ?? 0} accounts zijn nu lid van de club die ze kozen`)
}

// Wie zijn rol zelf koos of van de club kreeg, is achteraf niet meer te onderscheiden: er is niets terug te draaien.
export async function down(): Promise<void> {}
