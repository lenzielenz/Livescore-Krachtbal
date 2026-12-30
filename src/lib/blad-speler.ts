import type { Payload } from 'payload'

import type { Matchsheet } from '@/payload-types'
import { withLock } from './async-mutex'
import { withDbLock } from './db-lock'
import type { Kant } from './wedstrijd-selectie'

// Eén speler op het wedstrijdblad: zijn rugnummer voor deze wedstrijd, en of hij zijn identiteitsbewijs toonde. Allebei
// achter hetzelfde slot, want de coach, de scheidsrechter en de tafel tikken tegelijk en elke tik schrijft de hele lijst.

export const NUMMER_MAX = 999
type Nee = { ok: false; status: number; error: string }
const nee = (status: number, error: string): Nee => ({ ok: false, status, error })
const idVan = (v: unknown) => Number(v && typeof v === 'object' ? (v as { id: number }).id : v)

type Rijen = NonNullable<Matchsheet['homeLineup']>
type Blad = { rijen: Rijen; gespeeld: boolean; bewaar: (rijen: Rijen) => Promise<unknown> }

/** Het blad lezen en bewaren als één geheel. Een ingediend blad gaat niet meer open. */
function opBlad<T extends { ok: true }>(payload: Payload, matchId: number, kant: Kant, doe: (b: Blad) => Promise<T | Nee>): Promise<T | Nee> {
  return withLock(`blad:${matchId}`, () =>
    withDbLock(payload, 'wedstrijdblad', matchId, async () => {
      const [blad, match] = await Promise.all([
        payload.find({ collection: 'matchsheets', where: { match: { equals: matchId } }, depth: 0, limit: 1, overrideAccess: true }).then((r) => r.docs[0]),
        payload.findByID({ collection: 'matches', id: matchId, depth: 0, disableErrors: true, overrideAccess: true }),
      ])
      if (!blad || !match) return nee(404, 'Er is nog geen opstelling.')
      if (blad.status === 'ingediend') return nee(409, 'Het blad is ingediend: er verandert niets meer (item 37).')
      const sleutel = kant === 'home' ? 'homeLineup' : 'awayLineup'
      return doe({ rijen: blad[sleutel] ?? [], gespeeld: match.status === 'finished', bewaar: (rijen) => payload.update({ collection: 'matchsheets', id: blad.id, data: { [sleutel]: rijen }, depth: 0, overrideAccess: true }) })
    }),
  )
}

/**
 * Iemand vergat zijn tenue: een ander rugnummer, enkel voor deze wedstrijd (de spelersfiche blijft zoals ze is). Dat mag
 * op elk moment, ook als de opstelling vrijgegeven is en terwijl er gespeeld wordt. Na het eindsignaal past enkel de
 * scheidsrechter of de federatie (`naEinde`) nog een nummer aan.
 */
export const zetRugnummer = (payload: Payload, matchId: number, kant: Kant, speler: number, nummer: number, naEinde: boolean) =>
  opBlad(payload, matchId, kant, async ({ rijen, gespeeld, bewaar }) => {
    if (!Number.isInteger(nummer) || nummer < 1 || nummer > NUMMER_MAX) return nee(400, `Geef een nummer van 1 tot ${NUMMER_MAX}.`)
    if (!rijen.some((r) => idVan(r.player) === speler)) return nee(404, 'Deze speler staat niet in de opstelling.')
    if (gespeeld && !naEinde) return nee(409, 'De wedstrijd is gespeeld: enkel de scheidsrechter past nog een nummer aan.')
    const zelfde = rijen.find((r) => r.rugnummer === nummer && idVan(r.player) !== speler)
    if (zelfde) {
      const p = await payload.findByID({ collection: 'players', id: idVan(zelfde.player), depth: 0, disableErrors: true, overrideAccess: true })
      return nee(409, `Nummer ${nummer} is al van ${p?.name ?? 'iemand anders'}.`)
    }
    await bewaar(rijen.map((r) => (idVan(r.player) === speler ? { ...r, rugnummer: nummer } : r)))
    return { ok: true as const, rugnummer: nummer }
  })

/** De speler (of iedereen van deze ploeg) toonde de scheidsrechter zijn paspoort of een ander bewijs van identiteit. */
export const bevestigIdentiteit = (payload: Payload, matchId: number, kant: Kant, wie: number | 'alle', ok: boolean) =>
  opBlad(payload, matchId, kant, async ({ rijen, bewaar }) => {
    const nieuw = rijen.map((r) => (wie === 'alle' || idVan(r.player) === wie ? { ...r, ibGecontroleerd: ok } : r))
    await bewaar(nieuw)
    return { ok: true as const, gecontroleerd: nieuw.filter((r) => r.ibGecontroleerd).map((r) => idVan(r.player)) }
  })
