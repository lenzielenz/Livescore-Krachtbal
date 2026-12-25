import type { Payload } from 'payload'

import { dateStrBE } from './datetime'
import { persoonSleutel } from './ledenbestand'
import { relId } from './meldingen'

const DAG = 86_400_000
const naam = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '')

/**
 * Bestaat deze persoon al ergens? Enkel op volledige naam én geboortedatum: zo kan niemand in de leden van een
 * andere club grasduinen. Volgorde en accenten van de naam maken niet uit.
 */
export async function zoekLid(payload: Payload, voornaam: string, achternaam: string, geboren: string): Promise<{ id: number; naam: string; clubId: number | null; club: string } | null> {
  const dag = new Date(`${geboren.slice(0, 10)}T12:00:00Z`).getTime()
  const k = persoonSleutel(`${voornaam} ${achternaam}`)
  if (!Number.isFinite(dag) || k.split(' ').length < 2) return null
  const res = await payload.find({
    collection: 'players',
    where: { and: [{ birthDate: { greater_than_equal: new Date(dag - DAG).toISOString() } }, { birthDate: { less_than_equal: new Date(dag + DAG).toISOString() } }, { analyseOnly: { not_equals: true } }] },
    depth: 1,
    limit: 0,
    pagination: false,
    overrideAccess: true,
  })
  const p = res.docs.find((x) => persoonSleutel(String(x.name)) === k && x.birthDate && dateStrBE(new Date(x.birthDate)) === geboren.slice(0, 10))
  if (!p) return null
  const team = p.team && typeof p.team === 'object' ? p.team : null
  const clubId = relId(p.club) ?? relId(team?.club)
  const club = naam(p.club) || (clubId != null ? naam(await payload.findByID({ collection: 'clubs', id: clubId, depth: 0, disableErrors: true, overrideAccess: true })) : '')
  return { id: Number(p.id), naam: String(p.name), clubId, club }
}
