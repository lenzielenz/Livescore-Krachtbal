import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userClubId } from './access'
import {
  type AvLid, type AvPunt, besluitZin, type Bus, inDeBus, isGeheim, leesHand, leesLeden, leesPunt, leesPunten, leesStem, OPROEP_DAGEN, opTijdOpgeroepen, quorumVoor, STANDAARD_AGENDA, stemmendeLeden, type Telling, type Uitslag, uitslagVan, type Volmacht, volmachtFout, type Zaal,
} from './algemene-vergadering'
import { competitionWhere } from './analyse-access'
import { withLock } from './async-mutex'
import { boeteManueel } from './boetes'
import { brusselsWallUtc, dateStrBE, formatDateTimeBE, shiftDateStr } from './datetime'
import { withDbLock } from './db-lock'
import { federatieAccounts, meld, relId } from './meldingen'
import { laadOrganen } from './organen-server'
import { isDag } from './sr-beschikbaarheid'
import type { VerslagPdf } from './submit/pdf-verslag'
import { nieuwId } from './vergadering'

// De algemene vergadering op de databank. De federatie bereidt voor, roept op, zet aan de deur wie er is en opent de
// stemmingen; elk werkend lid stemt op zijn eigen gsm, ook voor wie hem een volmacht gaf. Alles gebeurt onder één slot
// per vergadering. De tussenstand van een lopende stemming krijgt niemand te zien, ook de federatie niet.

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const kort = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
export type AvSoort = 'gewoon' | 'buitengewoon' | 'tweede'
export type AvStatus = 'voorbereiding' | 'opgeroepen' | 'bezig' | 'gesloten'
export type Voorstel = { id: string; t: string; door: string; op: string }
/** `was`: hij was er, ook als hij vroeger vertrok. */
type Komt = 'ja' | 'nee' | 'was'
type Staat = { id: number; datum: string; plaats: string; soort: AvSoort; status: AvStatus; leden: AvLid[]; punten: AvPunt[]; komt: Record<string, Komt>; aanwezig: string[]; volmachten: Volmacht[]; stemmen: Record<string, Bus>; voorstellen: Voorstel[]; boeteOp: string | null }

const obj = <T>(v: unknown): Record<string, T> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {})
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
async function laad(payload: Payload, id: number): Promise<Staat | null> {
  const d = await payload.findByID({ collection: 'algemene-vergaderingen', id, depth: 0, disableErrors: true, overrideAccess: true })
  return d ? { id, datum: d.datum, plaats: d.plaats ?? '', soort: d.soort, status: d.status, leden: leesLeden(d.leden), punten: leesPunten(d.punten), komt: obj(d.komt), aanwezig: arr(d.aanwezig), volmachten: arr(d.volmachten), stemmen: obj(d.stemmen), voorstellen: arr(d.voorstellen), boeteOp: d.boeteOp ?? null } : null
}

/** Wie vertegenwoordigt dit lid: zijn eigen account, of de beheerder (voorzitter of secretaris) van de club. */
const isVan = (user: unknown, l: AvLid): boolean => {
  const mij = relId((user as { id?: unknown } | null)?.id)
  return (l.u != null && l.u === mij) || (l.club != null && Number(userClubId(user)) === l.club && hasRole(user as never, 'club-beheerder'))
}
const zaal = (s: Staat): Zaal => ({ totaal: s.leden.length, stemmen: stemmendeLeden(s.leden, s.aanwezig, s.volmachten).length, tweede: s.soort === 'tweede' })

/** Voor welke leden mag deze persoon nu stemmen: wie hij is, en wie hem een volmacht gaf. */
function stemVoor(s: Staat, user: unknown): string[] {
  const zelf = s.leden.filter((l) => s.aanwezig.includes(l.k) && isVan(user, l)).map((l) => l.k)
  const mee = s.volmachten.filter((v) => zelf.includes(v.aan) && !s.aanwezig.includes(v.van)).map((v) => v.van)
  return [...zelf, ...mee]
}

async function accountsVan(payload: Payload, leden: AvLid[]): Promise<number[]> {
  const clubs = leden.map((l) => l.club).filter((c): c is number => c != null)
  const res = clubs.length ? await payload.find({ collection: 'users', where: { and: [{ club: { in: clubs } }, { roles: { contains: 'club-beheerder' } }] }, select: { name: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }) : { docs: [] }
  return [...new Set([...leden.map((l) => l.u).filter((u): u is number => u != null), ...res.docs.map((u) => Number(u.id))])]
}

/** De werkende leden volgens het systeem: elke club met een ploeg, en iedereen met een mandaat (Statuten art. 6). */
export async function werkendeLeden(payload: Payload): Promise<AvLid[]> {
  const [ploegen, organen] = await Promise.all([
    payload.find({ collection: 'teams', where: competitionWhere(), select: { club: true }, depth: 1, limit: 0, pagination: false, overrideAccess: true }),
    laadOrganen(payload),
  ])
  const clubs = new Map<number, string>()
  for (const t of ploegen.docs) if (t.club && typeof t.club === 'object') clubs.set(Number(t.club.id), String(t.club.name))
  const mensen = new Map<string, AvLid>()
  for (const l of organen.flatMap((o) => o.leden)) {
    const sleutel = l.u != null ? `u${l.u}` : `n${l.n.toLowerCase()}`
    if (!mensen.has(sleutel)) mensen.set(sleutel, { k: l.u != null ? `u${l.u}` : `p${nieuwId()}`, n: l.n, club: null, u: l.u })
  }
  const opNaam = (a: AvLid, b: AvLid) => a.n.localeCompare(b.n)
  return [...[...clubs].map(([id, n]) => ({ k: `c${id}`, n, club: id, u: null })).sort(opNaam), ...[...mensen.values()].sort(opNaam)]
}

export type PuntBeeld = AvPunt & { geheim: boolean; gestemd: number; telling: Telling | null; uitslag: Uitslag | null; zin: string; wie: Record<string, string> | null; genoeg: boolean; mijn: Record<string, boolean> }
export type AvBeeld = {
  id: number
  datum: string
  plaats: string
  soort: AvSoort
  status: AvStatus
  leden: (AvLid & { aanwezig: boolean; komt: Komt | null; volmachtAan: string | null; volmachtVan: string | null })[]
  zaal: Zaal
  quorum: boolean
  punten: PuntBeeld[]
  fed: boolean
  /** Leden die deze persoon vertegenwoordigt, en voor wie hij nu mag stemmen. */
  eigen: string[]
  stemVoor: string[]
  voorstellen: Voorstel[]
  opTijd: boolean
  boeteGegeven: boolean
}

function beeld(s: Staat, user: unknown): AvBeeld {
  const fed = isFederationLevel(user as never)
  const z = zaal(s)
  const mijn = stemVoor(s, user)
  return {
    id: s.id,
    datum: s.datum,
    plaats: s.plaats,
    soort: s.soort,
    status: s.status,
    leden: s.leden.map((l) => ({ ...l, u: fed ? l.u : null, aanwezig: s.aanwezig.includes(l.k), komt: s.komt[l.k] ?? null, volmachtAan: s.volmachten.find((v) => v.van === l.k)?.aan ?? null, volmachtVan: s.volmachten.find((v) => v.aan === l.k)?.van ?? null })),
    zaal: z,
    quorum: quorumVoor('gewoon', z),
    punten: s.punten.map((p) => {
      const bus = s.stemmen[p.id]
      const klaar = p.status === 'dicht'
      const telling = klaar ? (bus?.telling ?? null) : null
      const uitslag = telling ? uitslagVan(p, telling, bus?.zaal ?? z) : null
      return { ...p, geheim: isGeheim(p.soort), gestemd: bus?.gestemd.length ?? 0, telling, uitslag, zin: klaar ? besluitZin(p, telling, uitslag) : '', wie: klaar && !isGeheim(p.soort) ? (bus?.wie ?? null) : null, genoeg: quorumVoor(p.soort, z) && (!p.extra || z.stemmen === z.totaal), mijn: Object.fromEntries(mijn.map((k) => [k, Boolean(bus?.gestemd.includes(k))])) }
    }),
    fed,
    eigen: s.leden.filter((l) => isVan(user, l)).map((l) => l.k),
    stemVoor: mijn,
    voorstellen: fed ? s.voorstellen : [],
    opTijd: opTijdOpgeroepen(dateStrBE(), dateStrBE(new Date(s.datum))),
    boeteGegeven: s.boeteOp != null,
  }
}
/** Enkel de federatie en de werkende leden zelf (art. 15). Voor een lid bestaat ze pas na de oproep. */
const magZien = (s: Staat, user: unknown) => isFederationLevel(user as never) || (s.status !== 'voorbereiding' && s.leden.some((l) => isVan(user, l)))

export async function laadAv(payload: Payload, user: unknown, id: number): Promise<AvBeeld | null> {
  const s = await laad(payload, id)
  return s && magZien(s, user) ? beeld(s, user) : null
}
/** Verandert telkens er iets verandert: de stroom stuurt enkel dit, elk scherm haalt dan zijn eigen beeld op. */
export async function avVersie(payload: Payload, id: number): Promise<string> {
  const d = await payload.findByID({ collection: 'algemene-vergaderingen', id, select: { status: true, updatedAt: true }, depth: 0, disableErrors: true, overrideAccess: true })
  return String(d?.updatedAt ?? '')
}

export type AvRij = { id: number; datum: string; plaats: string; soort: AvSoort; status: AvStatus; aantal: number; besluiten: number }
export async function avLijst(payload: Payload, user: unknown): Promise<{ lijst: AvRij[]; fed: boolean; nodigVoor: string | null }> {
  const fed = isFederationLevel(user as never)
  const res = await payload.find({ collection: 'algemene-vergaderingen', sort: '-datum', depth: 0, limit: 200, pagination: false, overrideAccess: true })
  const lijst: AvRij[] = []
  for (const d of res.docs) {
    const leden = leesLeden(d.leden)
    if (!fed && (d.status === 'voorbereiding' || !leden.some((l) => isVan(user, l)))) continue
    const punten = leesPunten(d.punten)
    lijst.push({ id: Number(d.id), datum: d.datum, plaats: d.plaats ?? '', soort: d.soort, status: d.status, aantal: punten.length, besluiten: punten.filter((p) => p.status === 'dicht').length })
  }
  // Elk jaar één, binnen de zes maanden na het boekjaar (art. 11).
  const jaar = dateStrBE().slice(0, 4)
  return { lijst, fed, nodigVoor: fed && !lijst.some((l) => l.soort === 'gewoon' && dateStrBE(new Date(l.datum)).startsWith(jaar) && l.status !== 'voorbereiding') && dateStrBE() <= `${jaar}-06-30` ? `${jaar}-06-30` : null }
}

function moment(v: Record<string, unknown>): string | null {
  const u = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v.uur ?? ''))
  if (!isDag(v.dag) || !u) return null
  const [j, m, d] = v.dag.split('-').map(Number)
  return brusselsWallUtc(j!, m!, d!, Number(u[1]), Number(u[2])).toISOString()
}

export async function avMaken(payload: Payload, user: unknown, v: Record<string, unknown>): Promise<{ ok: true; id: number } | Fout> {
  if (!isFederationLevel(user as never)) return fout(403, 'Enkel de federatie.')
  const datum = moment(v)
  if (!datum) return fout(400, 'Kies een dag en een uur.')
  const eerste = Number(v.na) > 0 ? await laad(payload, Number(v.na)) : null
  let punten: AvPunt[]
  if (eerste) {
    // De tweede vergadering: enkel de punten waarvoor er de eerste keer te weinig volk was (art. 14 §4).
    const z = zaal(eerste)
    punten = eerste.punten.filter((p) => ['statuten', 'doel', 'ontbinding'].includes(p.soort) && !quorumVoor(p.soort, eerste.stemmen[p.id]?.zaal ?? z)).map((p) => leesPunt({ ...p, id: nieuwId(), status: 'wacht', hand: false, voorzitter: null })!)
    if (eerste.status !== 'gesloten' || !punten.length) return fout(409, 'Er is niets voor een tweede vergadering.')
    if (dateStrBE(new Date(datum)) < shiftDateStr(dateStrBE(new Date(eerste.datum)), OPROEP_DAGEN)) return fout(400, `Minstens ${OPROEP_DAGEN} dagen na de eerste.`)
  } else punten = STANDAARD_AGENDA.map((p) => leesPunt(p)!)
  const d = await payload.create({ collection: 'algemene-vergaderingen', data: { datum, plaats: kort(v.plaats, 160), soort: eerste ? 'tweede' : v.soort === 'buitengewoon' ? 'buitengewoon' : 'gewoon', status: 'voorbereiding', leden: await werkendeLeden(payload), punten, komt: {}, aanwezig: [], volmachten: [], stemmen: {}, voorstellen: [] }, overrideAccess: true })
  return { ok: true, id: Number(d.id) }
}

export type AvActie = 'basis' | 'lid' | 'lidweg' | 'punt' | 'puntweg' | 'schuif' | 'oproepen' | 'starten' | 'aanwezig' | 'stemopen' | 'stemdicht' | 'voorzitter' | 'opnieuw' | 'sluiten' | 'boetes' | 'weg' | 'komt' | 'volmacht' | 'stem' | 'voorstel'

export async function avActie(payload: Payload, user: { id?: unknown }, id: number, actie: AvActie, v: Record<string, unknown>, nu: Date = new Date()): Promise<{ ok: true; weg?: boolean } | Fout> {
  return withLock(`av:${id}`, () =>
    withDbLock(payload, 'stemming', id, async () => {
      const s = await laad(payload, id)
      if (!s || !magZien(s, user)) return fout(404, 'Vergadering niet gevonden.')
      const bewaar = async (data: Partial<Staat> & { opgeroepenOp?: string }) => {
        await payload.update({ collection: 'algemene-vergaderingen', id, data: data as never, depth: 0, overrideAccess: true })
        return { ok: true as const }
      }
      const fed = isFederationLevel(user as never)
      const lid = s.leden.find((l) => l.k === v.lid)
      const wie = kort((user as { name?: unknown }).name, 80) || 'Een lid'
      const url = `/algemene-vergadering/${id}`

      // Wat een lid zelf doet, of de federatie in zijn plaats.
      if (actie === 'komt' || actie === 'volmacht') {
        if (!lid || (!fed && !isVan(user, lid))) return fout(403, 'Je vertegenwoordigt dit lid niet.')
        if (s.status === 'gesloten') return fout(409, 'De vergadering is voorbij.')
        if (actie === 'komt') return bewaar({ komt: { ...s.komt, [lid.k]: v.antwoord === 'nee' ? 'nee' : 'ja' }, ...(v.antwoord === 'nee' ? {} : { volmachten: s.volmachten.filter((x) => x.van !== lid.k) }) })
        if (s.punten.some((p) => p.status === 'open')) return fout(409, 'Er loopt een stemming.')
        const zonder = s.volmachten.filter((x) => x.van !== lid.k)
        if (!v.aan) return bewaar({ volmachten: zonder })
        if (s.aanwezig.includes(lid.k)) return fout(409, `${lid.n} is er zelf.`)
        const f = volmachtFout(s.leden, zonder, lid.k, String(v.aan))
        if (f) return fout(409, f)
        const aan = s.leden.find((l) => l.k === v.aan)!
        const r = await bewaar({ volmachten: [...zonder, { van: lid.k, aan: aan.k, door: wie, op: nu.toISOString() }], komt: { ...s.komt, [lid.k]: 'nee' } })
        await meld(payload, (await accountsVan(payload, [aan])).filter((x) => x !== relId(user.id)), { titel: `✍️ Volmacht van ${lid.n}`, tekst: 'Je stemt ook voor dit lid.', url }).catch(() => 0)
        return r
      }
      if (actie === 'voorstel') {
        if (!s.leden.some((l) => isVan(user, l))) return fout(403, 'Enkel een werkend lid.')
        const t = kort(v.tekst, 300)
        if (t.length < 5) return fout(400, 'Schrijf je punt.')
        if (s.status !== 'opgeroepen' || s.voorstellen.length >= 60) return fout(409, 'Dat kan nu niet.')
        const r = await bewaar({ voorstellen: [...s.voorstellen, { id: nieuwId(), t, door: wie, op: nu.toISOString() }] })
        await meld(payload, await federatieAccounts(payload), { titel: '💡 Voorstel voor de algemene vergadering', tekst: `${wie}: ${t}`, url }).catch(() => 0)
        return r
      }
      const punt = s.punten.find((p) => p.id === v.punt)
      const metPunt = (n: Partial<AvPunt>) => s.punten.map((p) => (p.id === punt!.id ? { ...p, ...n } : p))
      if (actie === 'stem') {
        if (s.status !== 'bezig' || !punt || punt.status !== 'open') return fout(409, 'Deze stemming is gesloten.')
        if (!lid || !stemVoor(s, user).includes(lid.k)) return fout(403, 'Je mag voor dit lid niet stemmen.')
        const stem = leesStem(punt, v.keuze)
        if (!stem) return fout(400, 'Kies een antwoord.')
        const bus = inDeBus(punt, s.stemmen[punt.id], lid.k, stem)
        return bus ? bewaar({ stemmen: { ...s.stemmen, [punt.id]: bus } }) : fout(409, `Voor ${lid.n} is al gestemd.`)
      }

      if (!fed) return fout(403, 'Enkel de federatie.')
      const voor = s.status === 'voorbereiding'
      if (actie === 'weg') {
        if (!voor) return fout(409, 'De oproep is al verstuurd.')
        await payload.delete({ collection: 'algemene-vergaderingen', id, overrideAccess: true })
        return { ok: true as const, weg: true }
      }
      if (actie === 'boetes') {
        if (s.status !== 'gesloten' || s.boeteOp) return fout(409, s.boeteOp ? 'De boetes zijn al gegeven.' : 'Eerst de vergadering sluiten.')
        const bedrag = Math.round(Number(String(v.bedrag ?? '').replace(',', '.')) * 100) / 100
        if (!(bedrag > 0 && bedrag <= 10_000)) return fout(400, 'Vul het bedrag in.')
        const er = new Set(stemmendeLeden(s.leden, s.aanwezig, s.volmachten))
        for (const l of s.leden) if (l.club != null && !er.has(l.k) && s.komt[l.k] !== 'was') await boeteManueel(payload, { club: l.club, omschrijving: `Afwezig op de algemene vergadering van ${formatDateTimeBE(s.datum)}`, bedrag })
        return bewaar({ boeteOp: nu.toISOString() })
      }
      if (s.status === 'gesloten') return fout(409, 'De vergadering is gesloten.')
      if (actie === 'basis') {
        const datum = moment(v)
        if (!voor) return fout(409, 'De oproep is al verstuurd.')
        return datum ? bewaar({ datum, plaats: kort(v.plaats, 160) }) : fout(400, 'Kies een dag en een uur.')
      }
      if (actie === 'lid' || actie === 'lidweg') {
        if (!voor) return fout(409, 'De lijst ligt vast sinds de oproep.')
        if (actie === 'lidweg') return bewaar({ leden: s.leden.filter((l) => l.k !== v.lid) })
        const n = kort(v.naam, 80)
        if (n.length < 3) return fout(400, 'Geef een naam.')
        if (s.leden.some((l) => l.n.toLowerCase() === n.toLowerCase())) return fout(409, 'Die staat er al.')
        const mail = kort(v.mail, 120).toLowerCase()
        const u = mail ? (await payload.find({ collection: 'users', where: { email: { equals: mail } }, depth: 0, limit: 1, overrideAccess: true })).docs[0] : null
        if (mail && !u) return fout(400, `Geen account met ${mail}.`)
        return bewaar({ leden: [...s.leden, { k: `p${nieuwId()}`, n, club: null, u: u ? Number(u.id) : null }] })
      }
      if (actie === 'punt') {
        // De agenda staat in de oproep. Wat er later bijkomt, kan enkel met iedereen erbij en eenparig (art. 14 §1).
        if (v.punt && !punt) return fout(404, 'Dit punt is er niet meer.')
        if (punt && (!voor && !punt.extra)) return fout(409, 'Dit punt staat al in de oproep.')
        if (punt && punt.status !== 'wacht') return fout(409, 'Hierover is al gestemd.')
        const p = leesPunt({ ...(v.inhoud as object), id: punt?.id, status: 'wacht', extra: !voor })
        if (!p) return fout(400, 'Schrijf het punt.')
        if (p.soort === 'personen' && !p.kandidaten.length) return fout(400, 'Zet er minstens één kandidaat bij.')
        if (!voor && p.soort !== 'info' && p.soort !== 'gewoon') return fout(409, 'Dat moet in de oproep staan.')
        if (!punt && s.punten.length >= 60) return fout(409, 'Er staan al genoeg punten op de agenda.')
        return bewaar({ punten: punt ? s.punten.map((x) => (x.id === punt.id ? p : x)) : [...s.punten, p], ...(v.voorstel ? { voorstellen: s.voorstellen.filter((x) => x.id !== v.voorstel) } : {}) })
      }
      if (actie === 'puntweg' || actie === 'schuif') {
        if (!punt || (!voor && !punt.extra) || punt.status !== 'wacht') return fout(409, 'Dit punt staat al in de oproep.')
        if (actie === 'puntweg') return bewaar({ punten: s.punten.filter((p) => p.id !== punt.id) })
        const i = s.punten.indexOf(punt)
        const j = i + (v.stap === -1 ? -1 : 1)
        if (j < 0 || j >= s.punten.length) return { ok: true as const }
        const punten = [...s.punten]
        ;[punten[i], punten[j]] = [punten[j]!, punten[i]!]
        return bewaar({ punten })
      }
      if (actie === 'oproepen') {
        if (!voor) return fout(409, 'De oproep is al verstuurd.')
        if (!s.punten.length || s.leden.length < 3) return fout(409, 'Eerst de agenda en de leden.')
        if (!s.plaats) return fout(400, 'Vul de plaats in.')
        if (!opTijdOpgeroepen(dateStrBE(nu), dateStrBE(new Date(s.datum)))) return fout(409, `Roep minstens ${OPROEP_DAGEN} dagen vooraf op (Statuten art. 12).`)
        const r = await bewaar({ status: 'opgeroepen', opgeroepenOp: nu.toISOString() })
        await meld(payload, await accountsVan(payload, s.leden), { titel: '🏛️ Algemene vergadering', tekst: `${formatDateTimeBE(s.datum)} · ${s.plaats}\n${s.punten.map((p, i) => `${i + 1}. ${p.t}`).join('\n')}`, url }).catch(() => 0)
        return r
      }
      if (actie === 'starten') {
        if (s.status !== 'opgeroepen') return fout(409, 'Verstuur eerst de oproep.')
        if (dateStrBE(nu) < dateStrBE(new Date(s.datum))) return fout(409, 'Dat kan pas op de dag zelf.')
        return bewaar({ status: 'bezig' })
      }
      if (s.status !== 'bezig') return fout(409, 'De vergadering is nog niet gestart.')
      const loopt = s.punten.some((p) => p.status === 'open')
      if (actie === 'aanwezig') {
        if (!lid) return fout(404, 'Dit lid staat niet op de lijst.')
        if (loopt) return fout(409, 'Er loopt een stemming.')
        const er = v.aan !== false
        // Is hij er toch zelf, dan vervalt zijn volmacht.
        return bewaar({ aanwezig: er ? [...new Set([...s.aanwezig, lid.k])] : s.aanwezig.filter((k) => k !== lid.k), ...(er ? { komt: { ...s.komt, [lid.k]: 'was' }, volmachten: s.volmachten.filter((x) => x.van !== lid.k) } : {}) })
      }
      if (actie === 'sluiten') {
        if (loopt) return fout(409, 'Er loopt een stemming.')
        const gelijk = beeld(s, user).punten.find((p) => p.soort === 'gewoon' && p.uitslag?.quorum && p.uitslag.aangenomen == null)
        if (gelijk) return fout(409, `"${gelijk.t}" staat gelijk: de voorzitter beslist nog.`)
        await mandaten(payload, s)
        const r = await bewaar({ status: 'gesloten' })
        await meld(payload, await accountsVan(payload, s.leden), { titel: '🏛️ De besluiten staan klaar', tekst: s.punten.filter((p) => p.status === 'dicht').map((p) => p.t).join(', ').slice(0, 200), url }).catch(() => 0)
        return r
      }
      if (!punt) return fout(404, 'Dit punt is er niet meer.')
      const z = zaal(s)
      if (actie === 'stemopen') {
        if (punt.soort === 'info') return bewaar({ punten: metPunt({ status: 'dicht' }) })
        if (punt.status !== 'wacht') return fout(409, 'Hierover is al gestemd.')
        if (loopt) return fout(409, 'Sluit eerst de andere stemming.')
        if (!z.stemmen) return fout(409, 'Zet eerst wie er is.')
        return bewaar({ punten: metPunt({ status: 'open' }), stemmen: { ...s.stemmen, [punt.id]: { gestemd: [], telling: {}, zaal: z } } })
      }
      if (actie === 'stemdicht') {
        if (punt.status === 'dicht') return fout(409, 'Deze stemming is al gesloten.')
        if (v.hand) {
          const t = leesHand(punt, v.hand, z.stemmen)
          if (!t) return fout(400, `Dat klopt niet: er zijn ${z.stemmen} stemmen.`)
          return bewaar({ punten: metPunt({ status: 'dicht', hand: true }), stemmen: { ...s.stemmen, [punt.id]: { gestemd: [], telling: t, zaal: s.stemmen[punt.id]?.zaal ?? z } } })
        }
        if (punt.status !== 'open') return fout(409, 'Deze stemming is niet open.')
        if (!s.stemmen[punt.id]?.gestemd.length) return fout(409, 'Nog niemand stemde.')
        return bewaar({ punten: metPunt({ status: 'dicht' }) })
      }
      if (actie === 'voorzitter') {
        const u = punt.status === 'dicht' ? uitslagVan({ ...punt, voorzitter: null }, s.stemmen[punt.id]?.telling ?? {}, s.stemmen[punt.id]?.zaal ?? z) : null
        if (!u || punt.soort !== 'gewoon' || !u.quorum || u.aangenomen != null) return fout(409, 'Er is geen gelijke stand.')
        return bewaar({ punten: metPunt({ voorzitter: v.keuze === 'voor' ? 'voor' : 'tegen' }) })
      }
      if (actie === 'opnieuw') {
        if (loopt) return fout(409, 'Sluit eerst de andere stemming.')
        const u = punt.status === 'dicht' ? uitslagVan(punt, s.stemmen[punt.id]?.telling ?? {}, s.stemmen[punt.id]?.zaal ?? z) : null
        if (punt.soort === 'info') return bewaar({ punten: metPunt({ status: 'wacht' }) })
        if (!u) return fout(409, 'Hierover is nog niet gestemd.')
        // Een herstemming gaat enkel over wie gelijk eindigde; de rest is al verkozen.
        if (punt.soort === 'personen' && u.herstemming.length) {
          const nieuw = leesPunt({ ...punt, id: nieuwId(), t: `${punt.t.slice(0, 140)} (herstemming)`, kandidaten: punt.kandidaten.filter((k) => u.herstemming.includes(k.id)), plaatsen: punt.plaatsen - u.verkozen.length, status: 'wacht', hand: false })!
          const i = s.punten.indexOf(punt)
          if (s.punten[i + 1]?.t === nieuw.t) return fout(409, 'De herstemming staat al klaar.')
          return bewaar({ punten: [...s.punten.slice(0, i + 1), nieuw, ...s.punten.slice(i + 1)] })
        }
        const { [punt.id]: _weg, ...rest } = s.stemmen
        return bewaar({ punten: metPunt({ status: 'wacht', hand: false, voorzitter: null }), stemmen: rest })
      }
      return fout(400, 'Onbekende actie.')
    }),
  )
}

/** Wie verkozen is, zit na de vergadering vanzelf in zijn comité, met het jaar van zijn mandaat. */
async function mandaten(payload: Payload, s: Staat): Promise<void> {
  const z = zaal(s)
  const jaar = Number(dateStrBE(new Date(s.datum)).slice(0, 4))
  const per = new Map<string, string[]>()
  for (const p of s.punten) {
    if (p.soort !== 'personen' || !p.orgaan || p.status !== 'dicht') continue
    const u = uitslagVan(p, s.stemmen[p.id]?.telling ?? {}, s.stemmen[p.id]?.zaal ?? z)
    per.set(p.orgaan, [...(per.get(p.orgaan) ?? []), ...p.kandidaten.filter((k) => u.verkozen.includes(k.id)).map((k) => k.n)])
  }
  if (!per.size) return
  const organen = await laadOrganen(payload)
  for (const [code, namen] of per) {
    const o = organen.find((x) => x.code === code)
    if (!o || !namen.length) continue
    const leden = o.leden.map((l) => (namen.some((n) => n.toLowerCase() === l.n.toLowerCase()) ? { ...l, s: jaar } : l))
    for (const n of namen) if (!leden.some((l) => l.n.toLowerCase() === n.toLowerCase())) leden.push({ n, f: '', u: s.leden.find((l) => l.n.toLowerCase() === n.toLowerCase())?.u ?? null, s: jaar })
    const rij = (await payload.find({ collection: 'organen', where: { code: { equals: code } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
    if (rij) await payload.update({ collection: 'organen', id: rij.id, data: { leden }, overrideAccess: true })
    else await payload.create({ collection: 'organen', data: { code, naam: o.naam, kort: o.kort, leden, publiek: o.publiek }, overrideAccess: true })
  }
}

export type Mandaat = { n: string; f: string; orgaan: string; code: string; tot: number }
/** Mandaten die dit jaar of vroeger aflopen: die horen op de agenda. */
export async function aflopendeMandaten(payload: Payload, jaar: number): Promise<Mandaat[]> {
  return (await laadOrganen(payload)).flatMap((o) => o.leden.filter((l) => l.s && l.s + 4 <= jaar).map((l) => ({ n: l.n, f: l.f, orgaan: o.kort, code: o.code, tot: l.s! + 4 })))
}

const SOORT_NAAM: Record<AvSoort, string> = { gewoon: 'Algemene vergadering', buitengewoon: 'Buitengewone algemene vergadering', tweede: 'Tweede algemene vergadering' }
/** Het register van de besluiten (art. 15), te ondertekenen door de voorzitter en de secretaris-generaal. */
export async function registerVoorPdf(payload: Payload, user: unknown, id: number): Promise<VerslagPdf | null> {
  const s = await laad(payload, id)
  if (!s || !magZien(s, user)) return null
  const b = beeld(s, user)
  const naam = new Map(s.leden.map((l) => [l.k, l.n]))
  const telt = new Set(stemmendeLeden(s.leden, s.aanwezig, s.volmachten))
  return {
    wie: 'KVKBF vzw',
    titel: SOORT_NAAM[s.soort],
    datum: s.datum,
    plaats: s.plaats,
    klaar: s.status === 'gesloten',
    aanwezig: s.leden.map((l) => ({ n: l.n, u: null, s: s.aanwezig.includes(l.k) ? ('ja' as const) : telt.has(l.k) ? ('verontschuldigd' as const) : ('nee' as const) })),
    punten: [
      { id: 'quorum', t: 'Aanwezigheid', v: [`${b.zaal.stemmen} van de ${b.zaal.totaal} werkende leden aanwezig of vertegenwoordigd.`, ...s.volmachten.filter((x) => telt.has(x.van)).map((x) => `- Volmacht: ${naam.get(x.van)} aan ${naam.get(x.aan)}`)].join('\n'), b: '', acties: [] },
      ...b.punten.map((p) => ({ id: p.id, t: p.t, v: [p.uitleg, p.telling && p.soort === 'personen' ? [...p.kandidaten.map((k) => `- ${k.n}: ${p.telling![k.id] ?? 0}`), `- Tegen: ${p.telling.tegen ?? 0}, blanco: ${p.telling.blanco ?? 0}, stembrieven: ${p.telling.bulletins ?? 0}`].join('\n') : '', p.geheim && p.telling ? 'Geheime stemming.' : ''].filter(Boolean).join('\n'), b: p.status === 'dicht' ? p.zin : '', acties: [] })),
      { id: 'teken', t: 'Ondertekening', v: 'De voorzitter: ______________________________\n\nDe secretaris-generaal: ______________________________', b: '', acties: [] },
    ],
  }
}
