import { createHash, randomBytes } from 'node:crypto'

import type { Payload, Where } from 'payload'

import { competitionWhere } from './analyse-access'
import { geslachtVanReeks } from './balgewicht'
import { brusselsNoonUtc, dateStrBE, formatDateBE } from './datetime'
import { withDbLock } from './db-lock'
import { mailStanden, type PartijMail, stembriefHtml, stembriefTekst, stuurPartij } from './mail'
import { clubStaf, meld, relId } from './meldingen'
import { eigenPloegen } from './ploegen-verdelen'
import { reeksRang } from './reeksen'
import {
  bezorging,
  type Bezorging,
  isBelofte,
  type Competitie,
  type Kandidaat,
  leeftijdOp,
  namenBezwaar,
  NAMEN_PER_CLUB,
  PRIJZEN,
  type RondeStatus,
  stemFouten,
  type StemRegel,
  telUitslag,
  teWeinigKeuze,
  type UitslagRij,
  type WieStemt,
} from './referendum'
import { geldigEmail } from './registratie'
import { buildSeasonStats } from './season-stats'
import { gespeeldPerSpeler } from './speler-deelname'

// Databank-kant van het referendum (regels: lib/referendum.ts).

export const COMPETITIES: Competitie[] = ['heren', 'dames']

export type Ronde = {
  id: number
  seizoen: string
  status: RondeStatus
  reeksHeren: string
  reeksDames: string
  aantalNamen: number
  stemmers: WieStemt
  maxLeeftijdBelofte: number
  peildatum: Date
  /** JJJJ-MM-DD, die dag telt nog mee. */
  doorgevenTot: string | null
  /** Wanneer de clubs het laatst een bericht kregen. */
  gevraagdOp: string | null
  stemmenTot: string | null
}

const dag = (v: unknown): string | null => (v ? dateStrBE(new Date(String(v))) : null)
const iso = (v: unknown): string | null => (v ? new Date(String(v)).toISOString() : null)
/** "vrijdag 5 februari" */
export const dagVoluit = (d: string): string => formatDateBE(brusselsNoonUtc(d), { weekday: 'long', day: 'numeric', month: 'long' })
export const reeksVan = (ronde: Ronde, c: Competitie): string => (c === 'heren' ? ronde.reeksHeren : ronde.reeksDames)

export function rondeVan(ruw: unknown): Ronde {
  const doc = ruw as Record<string, unknown>
  return {
    id: Number(doc.id),
    seizoen: String(doc.seizoen ?? ''),
    status: (doc.status as RondeStatus) ?? 'voorbereiding',
    reeksHeren: String(doc.reeksHeren || '1NAH'),
    reeksDames: String(doc.reeksDames || '1NAD'),
    aantalNamen: Number(doc.aantalNamen) || NAMEN_PER_CLUB,
    stemmers: doc.stemmers === 'reeks' ? 'reeks' : 'doorgegeven',
    maxLeeftijdBelofte: Number(doc.maxLeeftijdBelofte) || 21,
    peildatum: doc.peildatum ? new Date(String(doc.peildatum)) : new Date(),
    doorgevenTot: dag(doc.doorgevenTot),
    gevraagdOp: iso(doc.gevraagdOp),
    stemmenTot: dag(doc.stemmenTot),
  }
}

/** De ronde waar nu iets te doen is: namen doorgeven of stemmen (of null). */
export async function lopendeRonde(payload: Payload): Promise<Ronde | null> {
  const r = await payload.find({ collection: 'referendum-rondes', where: { status: { in: ['doorgeven', 'open'] } }, sort: '-seizoen', limit: 1, depth: 0, overrideAccess: true })
  return r.docs[0] ? rondeVan(r.docs[0]) : null
}

// ── De clubs geven hun namen door ───────────────────────────────────────────────────────────────

export type ReeksClub = { id: number; naam: string; competities: Competitie[] }

/** De clubs met een ploeg in de reeks van de heren of de dames: enkel zij geven namen door. */
export async function clubsVoor(payload: Payload, ronde: Ronde): Promise<ReeksClub[]> {
  const ploegen = await payload.find({
    collection: 'teams',
    where: { and: [{ reeks: { in: [ronde.reeksHeren, ronde.reeksDames] as never } }, competitionWhere()] },
    depth: 1,
    limit: 200,
    pagination: false,
    overrideAccess: true,
  })
  const uit = new Map<number, ReeksClub>()
  for (const t of ploegen.docs) {
    const id = relId(t.club)
    if (id == null) continue
    const rij = uit.get(id) ?? { id, naam: t.club && typeof t.club === 'object' ? String(t.club.name ?? '') : '', competities: [] }
    for (const c of COMPETITIES) if (t.reeks === reeksVan(ronde, c) && !rij.competities.includes(c)) rij.competities.push(c)
    uit.set(id, rij)
  }
  return [...uit.values()].map((c) => ({ ...c, competities: COMPETITIES.filter((x) => c.competities.includes(x)) })).sort((a, b) => a.naam.localeCompare(b.naam))
}

export type Naam = {
  id: number
  naam: string
  ploeg: string
  /** Wedstrijden in de reeks dit seizoen. */
  gespeeld: number
  belofte: boolean
  /** Speelt in de reeks; de anderen vullen aan als een club er te weinig heeft. */
  vast: boolean
  email: string
  /** Heeft een account: krijgt het bericht ook in de app. */
  app: boolean
}

/** Wie een club kan doorgeven: haar spelers uit de reeks eerst, dan de rest die er qua ploeg en leeftijd in kan. */
export async function namenKeuze(payload: Payload, ronde: Ronde, clubId: number, competitie: Competitie): Promise<Naam[]> {
  const reeks = reeksVan(ronde, competitie)
  const teams = await payload.find({ collection: 'teams', where: { and: [{ club: { equals: clubId } }, competitionWhere()] }, depth: 0, limit: 200, pagination: false, overrideAccess: true })
  if (!teams.docs.length) return []
  const ploeg = new Map(eigenPloegen(teams.docs).map((p) => [p.id, p]))
  const [spelers, wedstrijden, stats] = await Promise.all([
    payload.find({
      collection: 'players',
      where: { and: [{ team: { in: [...ploeg.keys()] } }, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] },
      depth: 0,
      limit: 2000,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'matches',
      where: { and: [{ reeks: { equals: reeks as never } }, { seizoen: { equals: ronde.seizoen } }, { status: { equals: 'finished' } }, { or: [{ homeTeam: { in: [...ploeg.keys()] } }, { awayTeam: { in: [...ploeg.keys()] } }] }, competitionWhere()] },
      select: { reeks: true },
      depth: 0,
      limit: 500,
      pagination: false,
      overrideAccess: true,
    }),
    buildSeasonStats(payload, reeks, ronde.seizoen, competitionWhere()).catch(() => []),
  ])
  // Bevestigd op het blad, of een worp in een wedstrijd zonder bevestiging: van beide het hoogste.
  const bevestigd = await gespeeldPerSpeler(payload, wedstrijden.docs.map((m) => Number(m.id)))
  const metWorp = new Map(stats.map((s) => [s.playerId, s.matches]))
  const wil = competitie === 'heren' ? 'm' : 'v'

  const lijst: (Naam & { rang: number })[] = []
  for (const p of spelers.docs) {
    const t = ploeg.get(relId(p.team) ?? -1)
    if (!t) continue
    const gespeeld = Math.max(bevestigd.get(Number(p.id)) ?? 0, metWorp.get(Number(p.id)) ?? 0)
    const vast = t.reeks === reeks || gespeeld > 0
    if (!vast) {
      const vanPloeg = geslachtVanReeks(t.reeks)
      if (p.geslacht ? p.geslacht !== wil : vanPloeg && vanPloeg !== competitie) continue
      if (/^U1[0-4]/.test(t.cat) || (leeftijdOp(p.birthDate, ronde.peildatum) ?? 18) < 15) continue
    }
    lijst.push({
      id: Number(p.id),
      naam: String(p.name ?? ''),
      ploeg: t.naam,
      gespeeld,
      belofte: isBelofte({ geboortedatum: p.birthDate }, ronde.peildatum, ronde.maxLeeftijdBelofte),
      vast,
      email: String(p.email ?? '').trim(),
      app: false,
      rang: reeksRang(t.reeks) ?? 9,
    })
  }
  const accounts = await accountsBij(payload, lijst.map((n) => n.id))
  return lijst
    .sort((a, b) => Number(b.vast) - Number(a.vast) || (a.vast ? b.gespeeld - a.gespeeld : a.rang - b.rang) || a.naam.localeCompare(b.naam))
    .map(({ rang: _, ...n }) => ({ ...n, email: n.email || (accounts.get(n.id)?.email ?? ''), app: accounts.has(n.id) }))
}

/** Per speler zijn account. Heeft hij er zelf geen, dan dat van zijn ouder. */
async function accountsBij(payload: Payload, spelers: number[]): Promise<Map<number, { ids: number[]; email: string }>> {
  const uit = new Map<number, { ids: number[]; email: string }>()
  if (!spelers.length) return uit
  const res = await payload.find({ collection: 'users', where: { or: [{ player: { in: spelers } }, { kinderen: { in: spelers } }] }, depth: 0, limit: 5000, pagination: false, overrideAccess: true })
  const zet = (speler: number, u: { id: unknown; email?: unknown }) => {
    const a = uit.get(speler) ?? { ids: [], email: '' }
    uit.set(speler, { ids: [...a.ids, Number(u.id)], email: a.email || String(u.email ?? '') })
  }
  const wil = new Set(spelers)
  for (const u of res.docs) {
    const id = relId(u.player)
    if (id != null && wil.has(id)) zet(id, u)
  }
  const zelf = new Set(uit.keys())
  for (const u of res.docs) for (const k of u.kinderen ?? []) {
    const id = relId(k)
    if (id != null && wil.has(id) && !zelf.has(id)) zet(id, u)
  }
  return uit
}

export type Deelnemer = Kandidaat & {
  deelnemer: number
  competitie: Competitie
  kandidaat: boolean
  email: string
  mailId: string
  mailFout: string | null
  verstuurdOp: string | null
  toegekomenOp: string | null
  geopendOp: string | null
  gestemdOp: string | null
  stand: Bezorging
}

type Rij = Record<string, unknown>
function deelnemerVan(doc: Rij): Deelnemer {
  const s = doc.speler as Rij | number | null
  const c = doc.club as Rij | number | null
  const d = {
    mailFout: doc.mailFout ? String(doc.mailFout) : null,
    verstuurdOp: iso(doc.verstuurdOp),
    toegekomenOp: iso(doc.toegekomenOp),
    geopendOp: iso(doc.geopendOp),
    gestemdOp: iso(doc.gestemdOp),
  }
  return {
    deelnemer: Number(doc.id),
    id: relId(s) ?? 0,
    naam: s && typeof s === 'object' ? String(s.name ?? '') : '',
    geboortedatum: s && typeof s === 'object' ? ((s.birthDate as string | null) ?? null) : null,
    clubId: relId(c),
    clubNaam: c && typeof c === 'object' ? String(c.name ?? '') : '',
    competitie: doc.competitie as Competitie,
    kandidaat: doc.kandidaat !== false,
    email: String(doc.email ?? ''),
    mailId: String(doc.mailId ?? ''),
    ...d,
    stand: bezorging(d),
  }
}

export async function deelnemers(payload: Payload, rondeId: number, extra: Where[] = []): Promise<Deelnemer[]> {
  const r = await payload.find({ collection: 'referendum-deelnemers', where: { and: [{ ronde: { equals: rondeId } }, ...extra] }, depth: 1, limit: 3000, pagination: false, overrideAccess: true })
  return r.docs.map((d) => deelnemerVan(d as unknown as Rij)).sort((a, b) => a.naam.localeCompare(b.naam))
}

const nieuwToken = () => randomBytes(24).toString('base64url')
type Fout = { fout: string; status: number }
const nee = (status: number, fout: string): Fout => ({ fout, status })

/** De namen van één club voor één competitie bewaren. Opnieuw doorgeven vervangt de vorige lijst. */
export async function geefDoor(payload: Payload, ronde: Ronde, clubId: number, competitie: Competitie, keuze: { id: number; email: string }[]): Promise<Fout | null> {
  if (ronde.status !== 'doorgeven') return nee(409, 'Namen doorgeven kan nu niet meer.')
  const lijst = await namenKeuze(payload, ronde, clubId, competitie)
  const bezwaar = namenBezwaar(keuze.map((k) => k.id), new Set(lijst.map((n) => n.id)), ronde.aantalNamen)
  if (bezwaar) return nee(400, bezwaar)
  const slecht = keuze.find((k) => k.email && !geldigEmail(k.email))
  if (slecht) return nee(400, `Kijk het e-mailadres van ${lijst.find((n) => n.id === slecht.id)!.naam} na.`)
  return withDbLock(payload, 'referendum', ronde.id, async () => {
    const nu = await payload.findByID({ collection: 'referendum-rondes', id: ronde.id, depth: 0, overrideAccess: true })
    if (nu.status !== 'doorgeven') return nee(409, 'Namen doorgeven kan nu niet meer.')
    const al = await deelnemers(payload, ronde.id, [{ speler: { in: keuze.map((k) => k.id) } }])
    const elders = al.find((d) => d.competitie !== competitie || d.clubId !== clubId)
    if (elders) return nee(409, `${elders.naam} staat al bij de ${elders.competitie}.`)
    await payload.delete({
      collection: 'referendum-deelnemers',
      where: { and: [{ ronde: { equals: ronde.id } }, { club: { equals: clubId } }, { competitie: { equals: competitie } }, { speler: { not_in: keuze.map((k) => k.id) } }] },
      overrideAccess: true,
    })
    for (const k of keuze) {
      const bestaand = al.find((d) => d.id === k.id)
      if (bestaand) await payload.update({ collection: 'referendum-deelnemers', id: bestaand.deelnemer, data: { email: k.email }, overrideAccess: true })
      else {
        await payload.create({
          collection: 'referendum-deelnemers',
          data: { ronde: ronde.id, speler: k.id, club: clubId, competitie, kandidaat: true, email: k.email, sleutel: `${ronde.id}:${k.id}`, token: nieuwToken() },
          overrideAccess: true,
        })
      }
    }
    return null
  })
}

export type ClubStand = ReeksClub & { namen: Partial<Record<Competitie, string[]>>; klaar: boolean; staf: boolean }

/** Per club: welke namen kwamen binnen, en is ze klaar? */
export async function clubStanden(payload: Payload, ronde: Ronde): Promise<ClubStand[]> {
  const [clubs, lijst] = await Promise.all([clubsVoor(payload, ronde), deelnemers(payload, ronde.id, [{ kandidaat: { equals: true } }])])
  return Promise.all(
    clubs.map(async (c) => {
      const namen: ClubStand['namen'] = {}
      for (const x of c.competities) namen[x] = lijst.filter((d) => d.clubId === c.id && d.competitie === x).map((d) => d.naam)
      return { ...c, namen, klaar: c.competities.every((x) => namen[x]!.length > 0), staf: (await clubStaf(payload, c.id, 'leden')).length > 0 }
    }),
  )
}

/** De clubs vragen hun namen door te geven (of eraan herinneren). Geeft hoeveel clubs een bericht kregen. */
export async function vraagClubs(payload: Payload, ronde: Ronde, clubs: number[]): Promise<number> {
  let n = 0
  for (const club of clubs) {
    const staf = await clubStaf(payload, club, 'leden')
    const sleutel = `referendum-club:${ronde.id}:${club}`
    await payload.delete({ collection: 'meldingen', where: { sleutel: { equals: sleutel } }, overrideAccess: true })
    if (await meld(payload, staf, { titel: 'Speler van het jaar: geef je namen door', tekst: `${ronde.aantalNamen} namen${ronde.doorgevenTot ? `, tot en met ${dagVoluit(ronde.doorgevenTot)}` : ''}.`, url: '/club/referendum', sleutel })) n++
  }
  await payload.update({ collection: 'referendum-rondes', id: ronde.id, data: { gevraagdOp: new Date().toISOString() }, overrideAccess: true })
  return n
}

// ── De federatie start het stemmen ──────────────────────────────────────────────────────────────

/** Het stemmen starten: iedereen die mag stemmen krijgt zijn persoonlijke link. */
export async function startStemmen(payload: Payload, ronde: Ronde, tot: string): Promise<Fout | { verstuurd: number; ronde: Ronde }> {
  const klaar = await withDbLock(payload, 'referendum', ronde.id, async (): Promise<Fout | Ronde> => {
    const doc = await payload.findByID({ collection: 'referendum-rondes', id: ronde.id, depth: 0, overrideAccess: true })
    if (doc.status !== 'doorgeven') return nee(409, 'Deze ronde is al gestart.')
    const namen = await deelnemers(payload, ronde.id, [{ kandidaat: { equals: true } }])
    if (!namen.length) return nee(409, 'Er zijn nog geen namen.')
    const extra = ronde.stemmers === 'reeks' ? await andereSpelers(payload, ronde, new Set(namen.map((d) => d.id))) : []
    for (const c of COMPETITIES) {
      const kan = namen.filter((d) => d.competitie === c)
      if (!kan.length) continue
      const vast = teWeinigKeuze(kan, [...kan, ...extra.filter((x) => x.competitie === c)].map((d) => d.clubId))
      if (vast.length) return nee(409, `Te weinig namen bij de ${c}: elke stemmer moet vijf spelers van andere clubs kunnen kiezen.`)
    }
    for (const x of extra) {
      if (!namen.some((d) => d.competitie === x.competitie)) continue
      await payload.create({
        collection: 'referendum-deelnemers',
        data: { ronde: ronde.id, speler: x.id, club: x.clubId, competitie: x.competitie, kandidaat: false, email: x.email, sleutel: `${ronde.id}:${x.id}`, token: nieuwToken() },
        overrideAccess: true,
      })
    }
    return rondeVan(await payload.update({ collection: 'referendum-rondes', id: ronde.id, data: { status: 'open', stemmenTot: brusselsNoonUtc(tot).toISOString() }, overrideAccess: true }))
  })
  if ('fout' in klaar) return klaar
  return { verstuurd: await verstuurStembrieven(payload, klaar, await deelnemers(payload, klaar.id)), ronde: klaar }
}

/** Wie in de reeks speelt maar niet doorgegeven werd: stemt mee als de federatie voor "iedereen" koos. */
async function andereSpelers(payload: Payload, ronde: Ronde, al: ReadonlySet<number>): Promise<{ id: number; clubId: number; competitie: Competitie; email: string }[]> {
  const uit = new Map<number, { id: number; clubId: number; competitie: Competitie; email: string }>()
  for (const club of await clubsVoor(payload, ronde)) {
    for (const competitie of club.competities) {
      for (const n of await namenKeuze(payload, ronde, club.id, competitie)) {
        if (n.vast && !al.has(n.id) && !uit.has(n.id)) uit.set(n.id, { id: n.id, clubId: club.id, competitie, email: geldigEmail(n.email) ? n.email : '' })
      }
    }
  }
  return [...uit.values()]
}

const basis = () => process.env.PUBLIC_SERVER_URL || process.env.NEXT_PUBLIC_SERVER_URL || ''

export async function stemLink(payload: Payload, deelnemerId: number): Promise<string | null> {
  const d = await payload.findByID({ collection: 'referendum-deelnemers', id: deelnemerId, depth: 0, overrideAccess: true }).catch(() => null)
  return d?.token ? `${basis()}/referendum/${d.token}` : null
}

/** De persoonlijke link sturen: per mail, en in de app aan wie een account heeft. Geeft hoeveel spelers hem kregen. */
export async function verstuurStembrieven(payload: Payload, ronde: Ronde, lijst: Deelnemer[]): Promise<number> {
  if (!lijst.length) return 0
  const tokens = new Map(
    (await payload.find({ collection: 'referendum-deelnemers', where: { id: { in: lijst.map((d) => d.deelnemer) } }, depth: 0, limit: lijst.length, pagination: false, overrideAccess: true })).docs.map((d) => [Number(d.id), String(d.token ?? '')]),
  )
  const accounts = await accountsBij(payload, lijst.map((d) => d.id))
  const tot = ronde.stemmenTot ? dagVoluit(ronde.stemmenTot) : ''
  const nu = new Date()

  // De mails, per honderd. De sleutel volgt de ontvangers en het uur: dubbel tikken stuurt niets dubbel.
  const post = new Map<number, { id: string } | { fout: string }>()
  const metAdres = lijst.filter((d) => geldigEmail(d.email))
  for (let i = 0; i < metAdres.length; i += 100) {
    const deel = metAdres.slice(i, i + 100)
    const mails: PartijMail[] = deel.map((d) => {
      const brief = { naam: d.naam, prijs: PRIJZEN[d.competitie].jaar.toLowerCase(), link: `${basis()}/referendum/${tokens.get(d.deelnemer)}`, tot }
      return { aan: d.email, onderwerp: `Stem voor de ${brief.prijs}`, html: stembriefHtml(brief), tekst: stembriefTekst(brief) }
    })
    const sleutel = createHash('sha256').update(`${deel.map((d) => `${d.deelnemer}:${d.email}`).join()}|${nu.toISOString().slice(0, 13)}`).digest('hex').slice(0, 40)
    const r = await stuurPartij('KVKBF', null, mails, `referendum-${ronde.id}-${sleutel}`)
    deel.forEach((d, j) => post.set(d.deelnemer, r.ok ? { id: r.ids[j] ?? d.mailId } : { fout: r.reden }))
  }

  let n = 0
  for (const d of lijst) {
    const account = accounts.get(d.id)
    const sleutel = `referendum:${ronde.id}:${d.id}`
    if (account) {
      await payload.delete({ collection: 'meldingen', where: { sleutel: { equals: sleutel } }, overrideAccess: true })
      await meld(payload, account.ids, { titel: `Stem voor de ${PRIJZEN[d.competitie].jaar.toLowerCase()}`, tekst: tot ? `Tot en met ${tot}.` : undefined, url: `/referendum/${tokens.get(d.deelnemer)}`, sleutel })
    }
    const mail = post.get(d.deelnemer)
    const gemaild = mail && 'id' in mail
    if (account || gemaild) n++
    await payload.update({
      collection: 'referendum-deelnemers',
      id: d.deelnemer,
      data: {
        ...(account || gemaild ? { verstuurdOp: nu.toISOString() } : {}),
        // In de app staat het bericht er meteen; een mail pas als de mailserver hem aannam (leveringNakijken).
        ...(account && !d.toegekomenOp ? { toegekomenOp: nu.toISOString() } : {}),
        ...(gemaild ? { mailId: mail.id, mailFout: null } : {}),
      },
      overrideAccess: true,
    })
  }
  return n
}

const TOEGEKOMEN = new Set(['delivered', 'opened', 'clicked', 'complained'])
const TERUG = new Set(['bounced', 'failed', 'suppressed', 'canceled'])
const laatst = new Map<number, number>()

/** Welke mails kwamen toe, welke keerden terug, en wie las het bericht in de app? Hoogstens één keer per 20 seconden. */
export async function leveringNakijken(payload: Payload, ronde: Ronde): Promise<void> {
  if (ronde.status !== 'open' || Date.now() - (laatst.get(ronde.id) ?? 0) < 20_000) return
  laatst.set(ronde.id, Date.now())
  const open = (await deelnemers(payload, ronde.id, [{ gestemdOp: { exists: false } }])).filter((d) => !d.geopendOp)
  const nu = new Date().toISOString()
  const [standen, gelezen] = await Promise.all([
    mailStanden(new Set(open.filter((d) => d.mailId && !d.toegekomenOp && !d.mailFout).map((d) => d.mailId))),
    payload.find({ collection: 'meldingen', where: { and: [{ sleutel: { in: open.map((d) => `referendum:${ronde.id}:${d.id}`) } }, { gelezen: { equals: true } }] }, select: { sleutel: true }, depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
  ])
  const las = new Set(gelezen.docs.map((m) => m.sleutel))
  for (const d of open) {
    const mail = standen.get(d.mailId) ?? ''
    const data = {
      ...(TOEGEKOMEN.has(mail) ? { toegekomenOp: nu } : TERUG.has(mail) ? { mailFout: mail } : {}),
      ...(las.has(`referendum:${ronde.id}:${d.id}`) ? { geopendOp: nu } : {}),
    }
    if (Object.keys(data).length) await payload.update({ collection: 'referendum-deelnemers', id: d.deelnemer, data, overrideAccess: true })
  }
}

// ── Stemmen ─────────────────────────────────────────────────────────────────────────────────────

/** De stemmer achter een persoonlijke link, of achter een account dat aan een speler hangt. */
export async function stemmerVoor(payload: Payload, ronde: Ronde, wie: { token?: string | null; user?: unknown }): Promise<Deelnemer | null> {
  const speler = relId((wie.user as { player?: unknown } | null)?.player)
  if (wie.token) return (await deelnemers(payload, ronde.id, [{ token: { equals: wie.token } }]))[0] ?? null
  return speler == null ? null : ((await deelnemers(payload, ronde.id, [{ speler: { equals: speler } }]))[0] ?? null)
}

export const kandidaten = (payload: Payload, ronde: Ronde, competitie: Competitie): Promise<Deelnemer[]> =>
  deelnemers(payload, ronde.id, [{ kandidaat: { equals: true } }, { competitie: { equals: competitie } }])

/** De stempagina ging open bij deze speler. */
export async function geopend(payload: Payload, d: Deelnemer): Promise<void> {
  if (d.geopendOp) return
  const nu = new Date().toISOString()
  await payload.update({ collection: 'referendum-deelnemers', id: d.deelnemer, data: { geopendOp: nu, ...(d.toegekomenOp ? {} : { toegekomenOp: nu }) }, overrideAccess: true })
}

const AL_GESTEMD = 'Je stemde al. Een ingediende stem ligt vast.'

/** De stem indienen: één keer, daarna ligt ze vast. */
export async function dienStemIn(payload: Payload, ronde: Ronde, d: Deelnemer, regels: StemRegel[]): Promise<Fout | { op: string }> {
  const fouten = stemFouten(regels, d, await kandidaten(payload, ronde, d.competitie))
  if (fouten.length) return nee(400, fouten.join(' '))
  return withDbLock(payload, 'referendum-stem', d.deelnemer, async () => {
    const sleutel = `${ronde.id}:${d.id}`
    const al = await payload.count({ collection: 'referendum-stemmen', where: { sleutel: { equals: sleutel } }, overrideAccess: true })
    if (al.totalDocs) return nee(409, AL_GESTEMD)
    const op = new Date().toISOString()
    try {
      await payload.create({ collection: 'referendum-stemmen', data: { ronde: ronde.id, stemmer: d.id, sleutel, competitie: d.competitie, regels }, overrideAccess: true })
    } catch (err) {
      // Twee keer tegelijk ingediend: de unieke sleutel houdt de tweede tegen.
      if ((await payload.count({ collection: 'referendum-stemmen', where: { sleutel: { equals: sleutel } }, overrideAccess: true })).totalDocs) return nee(409, AL_GESTEMD)
      throw err
    }
    await payload.update({
      collection: 'referendum-deelnemers',
      id: d.deelnemer,
      data: { gestemdOp: op, ...(d.geopendOp ? {} : { geopendOp: op }), ...(d.toegekomenOp ? {} : { toegekomenOp: op }) },
      overrideAccess: true,
    })
    return { op }
  })
}

// ── Uitslag ─────────────────────────────────────────────────────────────────────────────────────

export type Uitslag = Record<Competitie, { jaar: UitslagRij[]; belofte: UitslagRij[]; gestemd: number; stemmers: number }>

export async function uitslagVan(payload: Payload, ronde: Ronde): Promise<Uitslag> {
  const [stemmen, lijst] = await Promise.all([
    payload.find({ collection: 'referendum-stemmen', where: { ronde: { equals: ronde.id } }, depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
    deelnemers(payload, ronde.id),
  ])
  const uit = {} as Uitslag
  for (const competitie of COMPETITIES) {
    const s = stemmen.docs
      .filter((d) => d.competitie === competitie)
      .map((d) => ({
        stemmer: relId(d.stemmer) ?? 0,
        regels: (d.regels ?? []).map((r) => ({ speler: relId(r.speler) ?? 0, punten: Number(r.punten) })) as StemRegel[],
      }))
    const hier = lijst.filter((d) => d.competitie === competitie)
    const kan: Kandidaat[] = hier.filter((d) => d.kandidaat).map(({ id, naam, clubId, clubNaam, geboortedatum }) => ({ id, naam, clubId, clubNaam, geboortedatum }))
    const jaar = telUitslag(s, kan)
    uit[competitie] = {
      jaar,
      belofte: jaar.filter((r) => isBelofte(r, ronde.peildatum, ronde.maxLeeftijdBelofte)),
      gestemd: s.length,
      stemmers: hier.length,
    }
  }
  return uit
}

/** De winnaars in het archief (referendum-awards) zetten — zelfde lijst als de Erelijst. */
export async function publiceer(payload: Payload, ronde: Ronde): Promise<{ prijs: string; naam: string }[]> {
  const u = await uitslagVan(payload, ronde)
  const gezet: { prijs: string; naam: string }[] = []
  for (const competitie of COMPETITIES) {
    for (const soort of ['jaar', 'belofte'] as const) {
      const winnaar = u[competitie][soort][0]
      if (!winnaar) continue
      const prijs = PRIJZEN[competitie][soort]
      const bestaand = (await payload.find({ collection: 'referendum-awards', where: { prijs: { equals: prijs } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
      const regel = { jaar: ronde.seizoen, naam: winnaar.naam, club: winnaar.clubNaam || '—' }
      if (bestaand) {
        const winnaars = [regel, ...(bestaand.winnaars ?? []).filter((w) => w.jaar !== ronde.seizoen).map((w) => ({ jaar: w.jaar, naam: w.naam, club: w.club }))]
        await payload.update({ collection: 'referendum-awards', id: bestaand.id, data: { winnaars }, overrideAccess: true })
      } else {
        await payload.create({ collection: 'referendum-awards', data: { prijs, winnaars: [regel] }, overrideAccess: true })
      }
      gezet.push({ prijs, naam: winnaar.naam })
    }
  }
  await payload.update({ collection: 'referendum-rondes', id: ronde.id, data: { status: 'gepubliceerd', gepubliceerdOp: new Date().toISOString() }, overrideAccess: true })
  // Adres en stemlink zijn nu nergens meer voor nodig.
  await payload.update({ collection: 'referendum-deelnemers', where: { ronde: { equals: ronde.id } }, data: { email: null, token: null, mailId: null }, overrideAccess: true })
  return gezet
}
