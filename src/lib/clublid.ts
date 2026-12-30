import type { CollectionBeforeChangeHook } from 'payload'

import type { UserRole } from './access'

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

// Wie een club koos, is lid van die club. Niemand moet dat nog bevestigen of koppelen: de rol volgt uit de club, waar
// ze ook gezet wordt (registratie, profiel, accounts, clubteam). Geen club meer = geen lid meer.
//
// Een gewoon lid leest mee met zijn club (het clubgesprek in Berichten). Iedereen kan elke club kiezen, dus gegevens van
// andere leden ziet hij niet: daarvoor moet er een ledenfiche aan het account hangen (kentDeClub in lib/access.ts).

/** Met zo'n rol is iemand meer dan een gewoon lid; de rol clublid vervalt dan. */
const HOGER: UserRole[] = ['admin', 'federatie', 'club-beheerder', 'club-medewerker']

export function rollenMetClub(rollen: UserRole[], heeftClub: boolean): UserRole[] {
  const rest = rollen.filter((r) => r !== 'club-lid')
  if (!heeftClub || rest.some((r) => HOGER.includes(r))) return rest.length ? rest : ['viewer']
  return [...rest.filter((r) => r !== 'viewer'), 'club-lid']
}

const zelfde = (a: unknown, b: unknown) => {
  const l = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x && typeof x === 'object' ? (x as { id?: unknown }).id : x)) : []).sort().join()
  return l(a) === l(b)
}

export const lidVanGekozenClub: CollectionBeforeChangeHook = ({ data, originalDoc, operation }) => {
  const vroeger = relId(originalDoc?.club)
  const club = data.club === undefined ? vroeger : relId(data.club)
  data.roles = rollenMetClub((data.roles ?? originalDoc?.roles ?? []) as UserRole[], club != null)
  // Een functie (coach, trainer …) geldt in de club die ze gaf: ze verhuist niet mee, tenzij de nieuwe club er meteen een geeft.
  const velden = ['clubFuncties', 'functieTeams']
  if (operation === 'update' && club !== vroeger && velden.every((v) => data[v] === undefined || zelfde(data[v], originalDoc?.[v]))) for (const v of velden) data[v] = []
  return data
}
