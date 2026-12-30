import type { Payload, Where } from 'payload'

import { withLock } from './async-mutex'
import { brusselsWallUtc, dateStrBE, formatDateBE, formatTimeBE } from './datetime'
import { withDbLock } from './db-lock'
import { isZicht, type Kijker, magBeheren, magZien, type Zicht, zichtKeuzes } from './documenten'
import { accountsVanPloegen, clubStaf, federatieAccounts, meld, relId } from './meldingen'
import { kijkerVan, laadOrganen } from './organen-server'
import type { VerslagPdf } from './submit/pdf-verslag'
import { isDag } from './sr-beschikbaarheid'
import { type Aanwezig, type Actie, heeftVerslag, leesAanwezig, leesActie, leesPunt, leesPunten, MAX_ACTIES, MAX_PUNTEN, type OpenActie, type Punt, schuif, STANDAARD_PUNTEN } from './vergadering'

// Vergaderingen, de serverkant. Een vergadering is van een comité van de federatie of van een club (haar staf).
// Elke wijziging is één stukje (een punt, een naam, een taak) onder een slot: twee mensen kunnen samen het
// verslag schrijven. Elke actie geeft de verse vergadering terug.

type Ik = { id?: unknown }
export type VergRij = { id: number; titel: string; wie: string; van: string; datum: string; plaats: string | null; status: 'open' | 'klaar'; zicht: Zicht }
export type MijnTaak = OpenActie & { wat: string }
export type Verg = {
  id: number
  titel: string
  wie: string
  vanClub: boolean
  datum: string
  dag: string
  uur: string
  plaats: string
  status: 'open' | 'klaar'
  zicht: Zicht
  aanwezig: Aanwezig[]
  punten: Punt[]
  open: OpenActie[]
  mensen: { id: number; naam: string }[]
}
export type VergUitkomst = { ok: true; verg: Verg | null } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): VergUitkomst => ({ ok: false, status, error })

type Doc = { id: number; titel: string; orgaan?: string | null; club?: unknown; datum: string; plaats?: string | null; status: 'open' | 'klaar'; zicht: Zicht; aanwezig?: unknown; punten?: unknown }
const eigenaar = (d: Doc) => ({ club: relId(d.club), orgaan: d.orgaan ?? null })
const tekst = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
const zelfde = (d: Doc): Where => (relId(d.club) != null ? { club: { equals: relId(d.club) } } : { orgaan: { equals: d.orgaan ?? '' } })

const doc = async (payload: Payload, id: number, depth = 0) => (await payload.findByID({ collection: 'vergaderingen', id, depth, disableErrors: true, overrideAccess: true })) as unknown as Doc | null

async function wieNaam(payload: Payload, d: Doc): Promise<string> {
  const club = relId(d.club)
  if (club != null) {
    if (typeof d.club === 'object' && d.club) return String((d.club as { name?: unknown }).name ?? 'Club')
    return String((await payload.findByID({ collection: 'clubs', id: club, depth: 0, disableErrors: true, overrideAccess: true }))?.name ?? 'Club')
  }
  return (await laadOrganen(payload)).find((o) => o.code === d.orgaan)?.naam ?? 'Federatie'
}

/** Wie een taak kan krijgen: de staf van de club, of de leden van het comité met een account en de federatie. */
async function mensenVan(payload: Payload, d: Doc): Promise<Verg['mensen']> {
  const club = relId(d.club)
  const ids = club != null ? await clubStaf(payload, club, 'bestuur') : [...new Set([...((await laadOrganen(payload)).find((o) => o.code === d.orgaan)?.leden.map((l) => l.u).filter((u): u is number => u != null) ?? []), ...(await federatieAccounts(payload))])]
  if (!ids.length) return []
  const res = await payload.find({ collection: 'users', where: { id: { in: ids } }, select: { name: true, email: true }, depth: 0, limit: ids.length, overrideAccess: true })
  return res.docs.map((u) => ({ id: Number(u.id), naam: String(u.name || String(u.email ?? '').split('@')[0]) })).sort((a, b) => a.naam.localeCompare(b.naam))
}

const openVan = (d: Doc): OpenActie[] => leesPunten(d.punten).flatMap((p) => p.acties.filter((a) => !a.klaar).map((a) => ({ ...a, van: Number(d.id), datum: d.datum })))

async function vers(payload: Payload, d: Doc): Promise<Verg> {
  const [wie, mensen, eerder] = await Promise.all([
    wieNaam(payload, d),
    mensenVan(payload, d),
    payload.find({ collection: 'vergaderingen', where: { and: [zelfde(d), { id: { not_equals: d.id } }, { datum: { less_than: d.datum } }] }, sort: '-datum', limit: 40, depth: 0, overrideAccess: true }),
  ])
  return {
    id: Number(d.id),
    titel: d.titel,
    wie,
    vanClub: relId(d.club) != null,
    datum: d.datum,
    dag: dateStrBE(new Date(d.datum)),
    uur: formatTimeBE(d.datum),
    plaats: d.plaats ?? '',
    status: d.status,
    zicht: d.zicht,
    aanwezig: leesAanwezig(d.aanwezig),
    punten: leesPunten(d.punten),
    open: (eerder.docs as unknown as Doc[]).flatMap(openVan),
    mensen,
  }
}

/** Eén vergadering, enkel voor wie ze beheert. Wie het verslag mag lezen, krijgt de PDF. */
export async function laadVergadering(payload: Payload, k: Kijker, id: number): Promise<Verg | null> {
  const d = await doc(payload, id, 1)
  return d && magBeheren(k, eigenaar(d)) ? vers(payload, d) : null
}

/** De vergaderingen waar ik bij hoor, en de taken die ik daar kreeg. */
export async function mijnVergaderingen(payload: Payload, user: Ik, k: Kijker): Promise<{ lijst: VergRij[]; taken: MijnTaak[] }> {
  const of: Where[] = [...(k.club != null ? [{ club: { equals: k.club } }] : []), ...(k.fed ? [{ club: { exists: false } }] : k.organen.length ? [{ orgaan: { in: k.organen } }] : [])]
  if (!of.length) return { lijst: [], taken: [] }
  const [res, organen] = await Promise.all([payload.find({ collection: 'vergaderingen', where: { or: of }, sort: '-datum', limit: 300, pagination: false, depth: 1, overrideAccess: true }), laadOrganen(payload)])
  const mij = relId(user.id)
  const lijst: VergRij[] = []
  const taken: MijnTaak[] = []
  for (const d of res.docs as unknown as Doc[]) {
    const o = organen.find((x) => x.code === d.orgaan)
    const club = d.club && typeof d.club === 'object' ? String((d.club as { name?: unknown }).name ?? 'Club') : null
    lijst.push({ id: Number(d.id), titel: d.titel, wie: club ?? o?.kort ?? 'Federatie', van: club ? 'club' : (d.orgaan ?? ''), datum: d.datum, plaats: d.plaats || null, status: d.status, zicht: d.zicht })
    taken.push(...openVan(d).filter((a) => a.u === mij).map((a) => ({ ...a, wat: club ?? o?.kort ?? 'Federatie' })))
  }
  taken.sort((a, b) => (a.tegen ?? '9').localeCompare(b.tegen ?? '9'))
  return { lijst, taken }
}

function moment(b: Record<string, unknown>): string | null {
  const u = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(b.uur ?? ''))
  if (!isDag(b.dag) || !u) return null
  const [j, m, d] = b.dag.split('-').map(Number)
  return brusselsWallUtc(j!, m!, d!, Number(u[1]), Number(u[2])).toISOString()
}

export async function vergaderingMaken(payload: Payload, user: Ik, k: Kijker, b: Record<string, unknown>): Promise<VergUitkomst> {
  const organen = await laadOrganen(payload)
  const club = b.van === 'club' ? k.club : null
  const orgaan = club == null ? organen.find((o) => o.code === b.van) : undefined
  if (club == null && !orgaan) return fout(400, 'Kies wie er vergadert.')
  if (!magBeheren(k, { club, orgaan: orgaan?.code ?? null })) return fout(403, 'Dit mag je niet.')
  const datum = moment(b)
  if (!datum) return fout(400, 'Kies een dag en een uur.')
  const wie: Aanwezig[] = club != null ? (await mensenVan(payload, { club } as Doc)).map((m) => ({ n: m.naam, u: m.id, s: null })) : orgaan!.leden.map((l) => ({ n: l.n, u: l.u, s: null }))
  const d = (await payload.create({
    collection: 'vergaderingen',
    data: {
      titel: tekst(b.titel, 100) || 'Verslag',
      orgaan: orgaan?.code ?? null,
      club,
      datum,
      plaats: tekst(b.plaats, 120),
      status: 'open',
      zicht: 'intern',
      aanwezig: leesAanwezig(wie),
      punten: STANDAARD_PUNTEN.map((t) => leesPunt({ t })),
      door: relId(user.id),
    },
    depth: 1,
    overrideAccess: true,
  })) as unknown as Doc
  return { ok: true, verg: await vers(payload, d) }
}

/** Een taak afvinken: wie de vergadering beheert, dus ook wie de taak kreeg. Mag ook als het verslag al klaar is. */
async function taakKlaar(payload: Payload, k: Kijker, id: number, actie: string, klaar: boolean): Promise<boolean> {
  return withLock(`vergadering:${id}`, () =>
    withDbLock(payload, 'vergadering', id, async () => {
      const d = await doc(payload, id)
      if (!d || !magBeheren(k, eigenaar(d))) return false
      const punten = leesPunten(d.punten)
      const a = punten.flatMap((p) => p.acties).find((x) => x.id === actie)
      if (!a) return false
      a.klaar = klaar
      await payload.update({ collection: 'vergaderingen', id, data: { punten }, depth: 0, overrideAccess: true })
      return true
    }),
  )
}

/** Alles wat je met een bestaande vergadering doet. `null` = ongeldige aanvraag. */
export async function vergaderingDoen(payload: Payload, user: Ik, k: Kijker, b: Record<string, unknown>): Promise<VergUitkomst | null> {
  const id = relId(b.id)
  if (id == null) return null
  if (b.actie === 'taak') {
    const van = relId(b.van) ?? id
    if (!(await taakKlaar(payload, k, van, String(b.taak ?? ''), b.klaar !== false))) return fout(404, 'Deze taak is er niet meer.')
    return { ok: true, verg: await laadVergadering(payload, k, id) }
  }
  return withLock(`vergadering:${id}`, () =>
    withDbLock(payload, 'vergadering', id, async () => {
      const d = await doc(payload, id)
      if (!d || !magBeheren(k, eigenaar(d))) return fout(404, 'Deze vergadering bestaat niet meer.')
      const klaar = async (data?: Record<string, unknown>): Promise<VergUitkomst> => {
        if (data) await payload.update({ collection: 'vergaderingen', id, data, depth: 0, overrideAccess: true })
        return { ok: true, verg: await laadVergadering(payload, k, id) }
      }
      const naar = `/vergaderingen/${id}`
      const mij = relId(user.id)

      if (b.actie === 'weg') {
        await payload.delete({ collection: 'vergaderingen', id, overrideAccess: true })
        return { ok: true, verg: null }
      }
      if (b.actie === 'heropen') return klaar({ status: 'open' })
      if (d.status === 'klaar') return fout(409, 'Dit verslag is klaar. Heropen het om iets aan te passen.')

      const punten = leesPunten(d.punten)
      const punt = punten.find((p) => p.id === b.punt)
      switch (b.actie) {
        case 'basis': {
          const datum = moment(b)
          const titel = tekst(b.titel, 100)
          return datum && titel ? klaar({ datum, titel, plaats: tekst(b.plaats, 120) }) : fout(400, 'Vul een titel, dag en uur in.')
        }
        case 'aanwezig': {
          const lijst = leesAanwezig(d.aanwezig)
          const [wie] = leesAanwezig([{ n: b.naam, s: b.s }])
          if (!wie) return null
          const i = lijst.findIndex((a) => a.n === wie.n)
          if (b.weg === true) return klaar({ aanwezig: lijst.filter((a) => a.n !== wie.n) })
          if (i >= 0) lijst[i] = { ...lijst[i]!, s: wie.s }
          else lijst.push(wie)
          return klaar({ aanwezig: leesAanwezig(lijst) })
        }
        case 'punt': {
          if (punt) {
            const nieuw = leesPunt({ ...punt, t: typeof b.t === 'string' && b.t.trim() ? b.t : punt.t, v: b.v ?? punt.v, b: b.b ?? punt.b })!
            return klaar({ punten: punten.map((p) => (p.id === nieuw.id ? nieuw : p)) })
          }
          if (b.punt) return fout(404, 'Dit punt is er niet meer.')
          const nieuw = leesPunt({ t: b.t })
          if (!nieuw) return null
          if (punten.length >= MAX_PUNTEN) return fout(409, 'Er staan al genoeg punten op de agenda.')
          // Varia blijft altijd het laatste punt.
          const plek = punten.at(-1)?.t.toLowerCase() === 'varia' ? punten.length - 1 : punten.length
          return klaar({ punten: [...punten.slice(0, plek), nieuw, ...punten.slice(plek)] })
        }
        case 'puntweg':
          return klaar({ punten: punten.filter((p) => p.id !== b.punt) })
        case 'schuif':
          return b.stap === 1 || b.stap === -1 ? klaar({ punten: schuif(punten, String(b.punt), b.stap) }) : null
        case 'actie': {
          const a = leesActie(b.taak)
          if (!a) return fout(400, 'Schrijf wat er moet gebeuren.')
          if (!punt) return fout(404, 'Dit punt is er niet meer.')
          const mensen = await mensenVan(payload, d)
          const wie = mensen.find((m) => m.id === a.u)
          const nieuw: Actie = { ...a, u: wie?.id ?? null, wie: wie?.naam ?? a.wie }
          const was = punt.acties.find((x) => x.id === a.id)
          if (!was && punt.acties.length >= MAX_ACTIES) return fout(409, 'Dit punt heeft al genoeg taken.')
          punt.acties = was ? punt.acties.map((x) => (x.id === a.id ? nieuw : x)) : [...punt.acties, nieuw]
          const uit = await klaar({ punten })
          if (nieuw.u != null && nieuw.u !== was?.u && nieuw.u !== mij) await meld(payload, [nieuw.u], { titel: `📌 Voor jou: ${nieuw.t}`, tekst: [await wieNaam(payload, d), nieuw.tegen && `tegen ${formatDateBE(`${nieuw.tegen}T12:00:00Z`, { day: 'numeric', month: 'long' })}`].filter(Boolean).join(' · '), url: '/vergaderingen' }).catch(() => 0)
          return uit
        }
        case 'actieweg':
          if (punt) punt.acties = punt.acties.filter((a) => a.id !== b.taak)
          return klaar({ punten })
        case 'uitnodigen': {
          const wie = leesAanwezig(d.aanwezig).map((a) => a.u).filter((u): u is number => u != null && u !== mij)
          if (!wie.length) return fout(409, 'Niemand op de lijst heeft een account.')
          await meld(payload, wie, {
            titel: `🗓️ ${await wieNaam(payload, d)}`,
            tekst: `${formatDateBE(d.datum, { weekday: 'long', day: 'numeric', month: 'long' })} om ${formatTimeBE(d.datum)}${d.plaats ? ` · ${d.plaats}` : ''}`,
            url: naar,
          })
          return klaar()
        }
        case 'klaar': {
          if (!isZicht(b.zicht) || !zichtKeuzes(relId(d.club) != null).some(([z]) => z === b.zicht)) return null
          if (!heeftVerslag(punten)) return fout(409, 'Schrijf eerst iets in het verslag.')
          const uit = await klaar({ status: 'klaar', zicht: b.zicht })
          await meld(payload, (await lezers(payload, d, b.zicht)).filter((u) => u !== mij), { titel: `📄 Verslag: ${await wieNaam(payload, d)}`, tekst: formatDateBE(d.datum, { day: 'numeric', month: 'long', year: 'numeric' }), url: `/api/vergaderingen/pdf?id=${id}` }).catch(() => 0)
          return uit
        }
      }
      return null
    }),
  )
}

/** Wie een melding krijgt als het verslag klaar is. Bezoekers van de site krijgen er geen. */
async function lezers(payload: Payload, d: Doc, zicht: Zicht): Promise<number[]> {
  const club = relId(d.club)
  const eigen = leesAanwezig(d.aanwezig).map((a) => a.u).filter((u): u is number => u != null)
  if (club != null) {
    const staf = await clubStaf(payload, club, 'bestuur')
    if (zicht === 'intern') return [...new Set([...eigen, ...staf])]
    const ploegen = (await payload.find({ collection: 'teams', where: { club: { equals: club } }, select: { name: true }, depth: 0, limit: 200, overrideAccess: true })).docs.map((t) => Number(t.id))
    return [...new Set([...eigen, ...staf, ...(await accountsVanPloegen(payload, ploegen))])]
  }
  if (zicht === 'intern') return eigen
  const staf = await payload.find({ collection: 'users', where: { and: [{ club: { exists: true } }, { or: [{ roles: { contains: 'club-beheerder' } }, { roles: { contains: 'club-medewerker' } }] }] }, select: { name: true }, depth: 0, limit: 1000, pagination: false, overrideAccess: true })
  return [...new Set([...eigen, ...staf.docs.map((u) => Number(u.id))])]
}

/** De gegevens voor de PDF. Een open verslag ziet enkel wie de vergadering beheert. */
export async function verslagVoorPdf(payload: Payload, user: Ik | null, id: number): Promise<VerslagPdf | null> {
  const d = await doc(payload, id, 1)
  if (!d) return null
  const k = await kijkerVan(payload, user)
  if (d.status === 'klaar' ? !magZien(k, eigenaar(d), d.zicht) : !magBeheren(k, eigenaar(d))) return null
  return { wie: await wieNaam(payload, d), titel: d.titel, datum: d.datum, plaats: d.plaats ?? '', aanwezig: leesAanwezig(d.aanwezig), punten: leesPunten(d.punten), klaar: d.status === 'klaar' }
}
