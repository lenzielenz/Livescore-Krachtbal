import type { Payload } from 'payload'

import { hasRole, userClubId } from './access'
import { hoortErbij } from './berichten'
import { bordSoorten, mijnBorden } from './borden'
import { catalogus, type TegelKeuze } from './dashboard'
import type { PlatformBlok } from './platform-nav'
import { eigenSpelers } from './wie-komt'

/** Alles waaruit deze gebruiker tegels kan kiezen, met zijn borden erbij. */
export async function mijnCatalogus(payload: Payload, user: unknown, blokken: PlatformBlok[]): Promise<{ keuzes: TegelKeuze[]; soorten: ReturnType<typeof bordSoorten> }> {
  const [borden, berichten] = await Promise.all([mijnBorden(payload, user as { id?: unknown } | null), hoortErbij(payload, user)])
  return {
    keuzes: catalogus(blokken, {
      ingelogd: user != null,
      speelt: eigenSpelers(user).length > 0,
      clubstaf: hasRole(user as never, 'club-beheerder', 'club-medewerker') && userClubId(user as never) != null,
      berichten,
      borden,
    }),
    soorten: bordSoorten(user),
  }
}
