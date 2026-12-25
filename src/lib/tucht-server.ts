import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userClubId } from './access'
import type { AuthedUser } from './api-auth'
import { BEKER_REEKS } from './beker'
import { boeteBehandelen, boeteManueel } from './boetes'
import { dateStrBE, formatDateBE, formatDateTimeBE, zaterdagVan } from './datetime'
import { withDbLock } from './db-lock'
import { accountsVanSpeler, clubStaf, federatieAccounts, meld, meldEenmalig, relId } from './meldingen'
import { eigenSpelers } from './wie-komt'
import { leeftijd } from './registratie'
import {
  behandelenTegen, beroepTot, besluitTekst, faseVan, type Fase, geldigBesluit, gemisteWeekends, geschorstOp, INSTANTIE_LABEL, laatste, leesBesluit, leesRondes, nieuweRonde, opgeschort, type Ronde, UITNODIGEN_WERKDAGEN,
} from './tucht'
import { werkdagenNa } from './werkdagen'

// Tuchtzaken op de databank (regels: lib/tucht.ts). Een uitsluiting op het wedstrijdblad opent vanzelf een zaak.
// De schorsing zelf staat nergens apart: of iemand mag spelen, volgt telkens uit de zaken (schorsingenVoor).

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const naam = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '')
const kort = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
export type Verweer = { op: string; door: string; tekst: string }

const laad = (payload: Payload, id: number) => payload.findByID({ collection: 'tuchtzaken', id, depth: 1, disableErrors: true, overrideAccess: true })
type Doc = NonNullable<Awaited<ReturnType<typeof laad>>>

/** Iedereen die het moet weten: de speler, zijn ouders en de staf van zijn club. */
const partijen = async (payload: Payload, z: { speler?: unknown; club?: unknown }) => {
  const s = relId(z.speler)
  return [...new Set([...(s != null ? await accountsVanSpeler(payload, s) : []), ...(await clubStaf(payload, relId(z.club)))])]
}

/** Na het indienen van een blad: elke uitsluiting wordt een zaak, één keer. */
export async function tuchtOpenen(payload: Payload, matchId: number, nu: Date = new Date()): Promise<number> {
  const blad = (await payload.find({ collection: 'matchsheets', where: { match: { equals: matchId } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const lijst = blad?.uitsluitingen ?? []
  if (!blad || !lijst.length) return 0
  const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, overrideAccess: true })
  const ploeg = (t: unknown) => (t && typeof t === 'object' ? (t as { name?: string; club?: unknown }) : null)
  const [thuis, uit] = [ploeg(m.homeTeam), ploeg(m.awayTeam)]
  let n = 0
  for (const [i, u] of lijst.entries()) {
    const sleutel = `uitsluiting:${matchId}:${relId(u.player) ?? `rij${i}`}`
    if ((await payload.count({ collection: 'tuchtzaken', where: { sleutel: { equals: sleutel } }, overrideAccess: true })).totalDocs) continue
    const speler = relId(u.player) != null ? await payload.findByID({ collection: 'players', id: relId(u.player)!, depth: 0, disableErrors: true, overrideAccess: true }) : null
    const eigen = u.side === 'uit' ? uit : thuis
    const ander = u.side === 'uit' ? thuis : uit
    const wie = speler ? String(speler.name) : kort(u.naam, 80) || 'Onbekend'
    const club = relId(speler?.club) ?? relId(eigen?.club)
    const feiten = `Uitgesloten in ${thuis?.name ?? '?'} – ${uit?.name ?? '?'} (${formatDateBE(String(m.date))})${u.speeltijd ? `, minuut ${u.speeltijd}` : ''}${u.score ? `, stand ${u.score}` : ''}. ${u.reden ?? ''}`.trim()
    const z = await payload
      .create({
        collection: 'tuchtzaken',
        data: { speler: speler ? Number(speler.id) : null, naam: wie, club, tegenClub: relId(ander?.club), match: matchId, beker: m.reeks === BEKER_REEKS, bron: 'uitsluiting', sleutel, feiten, ontvangen: nu.toISOString(), status: 'open', rondes: [nieuweRonde('comite', 'nsc', nu.toISOString())] },
        overrideAccess: true,
      })
      .catch(() => null)
    if (!z) continue
    n++
    await meld(payload, await federatieAccounts(payload), { titel: `🟥 Uitsluiting: ${wie}`, tekst: feiten, url: `/beheer/tucht/${z.id}` })
    await meld(payload, await partijen(payload, { speler: speler?.id, club }), { titel: `🟥 Uitsluiting van ${wie}`, tekst: 'Het sportcomité behandelt dit. Je hoort wanneer je gehoord wordt; je kan nu al je verhaal doen.', url: `/tucht/${z.id}` })
  }
  return n
}

export type NieuweZaak = { speler?: unknown; naam?: unknown; club?: unknown; feiten?: unknown; orgaan?: unknown; beker?: unknown }
/** De federatie opent zelf een zaak (uit een rapport, een klacht of een melding). */
export async function zaakOpenen(payload: Payload, me: AuthedUser, v: NieuweZaak, nu: Date = new Date()): Promise<{ ok: true; id: number } | Fout> {
  if (!isFederationLevel(me)) return fout(403, 'Enkel de federatie.')
  const speler = Number(v.speler) > 0 ? await payload.findByID({ collection: 'players', id: Number(v.speler), depth: 0, disableErrors: true, overrideAccess: true }) : null
  const club = relId(speler?.club) ?? (Number(v.club) > 0 ? Number(v.club) : null)
  const wie = speler ? String(speler.name) : kort(v.naam, 80)
  const feiten = kort(v.feiten, 6000)
  if (wie.length < 2) return fout(400, 'Over wie gaat het?')
  if (feiten.length < 10) return fout(400, 'Beschrijf de feiten.')
  const z = await payload.create({
    collection: 'tuchtzaken',
    data: { speler: speler ? Number(speler.id) : null, naam: wie, club, beker: v.beker === true, bron: 'federatie', feiten, ontvangen: nu.toISOString(), status: 'open', rondes: [nieuweRonde('comite', kort(v.orgaan, 30) || 'nsc', nu.toISOString())] },
    overrideAccess: true,
  })
  await meld(payload, await partijen(payload, z), { titel: `⚖️ Tuchtzaak over ${wie}`, tekst: 'Lees de feiten en doe je verhaal.', url: `/tucht/${z.id}` })
  return { ok: true, id: Number(z.id) }
}

export type TuchtActie = 'uitnodigen' | 'verschenen' | 'tussentijds' | 'beslissen' | 'verweer' | 'beroep' | 'waarborg' | 'sluiten'

export async function tuchtActie(payload: Payload, me: AuthedUser, id: number, actie: TuchtActie, v: Record<string, unknown>, nu: Date = new Date()): Promise<{ ok: true } | Fout> {
  return withDbLock(payload, 'tucht', id, async () => {
    const z = await laad(payload, id)
    if (!z) return fout(404, 'Zaak niet gevonden.')
    const recht = magZien(me, z)
    if (!recht) return fout(404, 'Zaak niet gevonden.')
    const fed = isFederationLevel(me)
    const wie = String((me as { name?: unknown }).name ?? '').trim() || String((me as { email?: unknown }).email ?? '').split('@')[0]!
    const rondes = structuredClone(leesRondes(z.rondes, z.ontvangen))
    const r = laatste(rondes)
    const bewaar = (data: Record<string, unknown> = {}) => payload.update({ collection: 'tuchtzaken', id, data: { rondes, ...data } as never, overrideAccess: true })
    const naarPartijen = async (titel: string, tekst: string) => meld(payload, (await partijen(payload, z)).filter((x) => x !== Number(me.id)), { titel, tekst, url: `/tucht/${id}` })
    const naarFed = async (titel: string, tekst: string) => meld(payload, await federatieAccounts(payload), { titel, tekst, url: `/beheer/tucht/${id}` })

    if (actie === 'verweer') {
      if (recht === 'fed') return fout(403, 'Enkel de betrokkene of zijn club.')
      if (z.status === 'gesloten' || r.besluit) return fout(409, 'Er is al beslist.')
      const tekst = kort(v.tekst, 6000)
      if (tekst.length < 5) return fout(400, 'Schrijf je verhaal.')
      const al = Array.isArray(z.verweer) ? (z.verweer as Verweer[]) : []
      if (al.length >= 30) return fout(409, 'Dat zijn er genoeg. De rest vertel je op de zitting.')
      await payload.update({ collection: 'tuchtzaken', id, data: { verweer: [...al, { op: nu.toISOString(), door: wie, tekst }] }, overrideAccess: true })
      await naarFed(`💬 Verweer van ${z.naam}`, tekst.slice(0, 140))
      return { ok: true as const }
    }

    if (actie === 'beroep') {
      if (recht === 'fed') return fout(403, 'Enkel de betrokkene of zijn club gaat in beroep.')
      const tot = beroepTot(rondes, Boolean(z.beker))
      if (!tot) return fout(409, 'Tegen deze beslissing is geen beroep mogelijk.')
      if (tot.getTime() < nu.getTime()) return fout(409, `De termijn liep af op ${formatDateBE(tot.toISOString())}.`)
      const reden = kort(v.reden, 6000)
      if (reden.length < 10) return fout(400, 'Schrijf waarom je niet akkoord gaat.')
      const cassatie = r.instantie === 'beroep'
      rondes.push(nieuweRonde(cassatie ? 'cassatie' : 'beroep', cassatie ? null : 'beroep', nu.toISOString(), { door: wie, reden, waarborg: false }))
      await bewaar({ status: 'open' })
      await naarFed(`📣 ${cassatie ? 'Cassatie' : 'Beroep'}: ${z.naam}`, reden.slice(0, 140))
      await naarPartijen(`📣 ${cassatie ? 'Cassatie' : 'Beroep'} aangetekend`, opgeschort(rondes) ? 'De vorige beslissing is opgeschort.' : 'De vorige beslissing blijft intussen gelden.')
      return { ok: true as const }
    }

    if (!fed) return fout(403, 'Enkel de federatie.')
    if (actie === 'waarborg') {
      if (r.instantie === 'comite') return fout(409, 'Er loopt geen beroep.')
      r.waarborg = v.aan !== false
      await bewaar()
      return { ok: true as const }
    }
    if (actie === 'sluiten') {
      if (faseVan(rondes, Boolean(z.beker), nu) !== 'klaar') return fout(409, 'Deze zaak loopt nog.')
      await bewaar({ status: 'gesloten' })
      return { ok: true as const }
    }
    if (r.besluit) return fout(409, 'Er is al beslist.')

    if (actie === 'uitnodigen') {
      const op = new Date(String(v.op ?? ''))
      if (!Number.isFinite(op.getTime())) return fout(400, 'Kies datum en uur.')
      // Minstens vijf volle werkdagen ertussen: de zitting is dus ten vroegste de dag erna.
      if (op.getTime() <= werkdagenNa(nu, UITNODIGEN_WERKDAGEN).getTime()) return fout(400, `Nodig minstens ${UITNODIGEN_WERKDAGEN} werkdagen vooraf uit (RVIO art. 7).`)
      const plaats = kort(v.plaats, 160)
      if (plaats.length < 3) return fout(400, 'Waar is de zitting?')
      if (faseVan(rondes, Boolean(z.beker), nu) === 'beslissen') return fout(409, 'De betrokkene is al gehoord.')
      const open = r.zittingen.at(-1)
      if (open && open.verschenen == null) r.zittingen.pop()
      r.zittingen.push({ op: op.toISOString(), plaats, uitgenodigd: nu.toISOString(), verschenen: null })
      await bewaar()
      const jong = await isMinderjarig(payload, z, nu)
      await naarPartijen(`📅 Uitnodiging: ${formatDateTimeBE(op.toISOString())}`, `${INSTANTIE_LABEL[r.instantie]}, ${plaats}. ${jong ? 'Een ouder of iemand van de club moet mee.' : 'Je mag iemand meebrengen.'}`)
      return { ok: true as const }
    }
    if (actie === 'verschenen') {
      const zit = r.zittingen.at(-1)
      if (!zit || zit.verschenen != null) return fout(409, 'Er is geen zitting gepland.')
      if (new Date(zit.op).getTime() > nu.getTime()) return fout(409, 'De zitting is nog niet geweest.')
      if (v.antwoord !== 'ja' && v.antwoord !== 'gewettigd' && v.antwoord !== 'nee') return fout(400, 'Kwam de betrokkene?')
      zit.verschenen = v.antwoord
      // Eindelijk verschenen: de tijdelijke schorsing valt weg.
      if (v.antwoord === 'ja') r.tussentijds = null
      await bewaar()
      return { ok: true as const }
    }
    if (actie === 'tussentijds') {
      if (v.aan === false) r.tussentijds = null
      else {
        if (r.zittingen.at(-1)?.verschenen !== 'nee') return fout(409, 'Dat kan enkel na een onverantwoorde afwezigheid.')
        r.tussentijds = { vanaf: dateStrBE(nu) }
      }
      await bewaar()
      if (r.tussentijds) await naarPartijen(`⛔ ${z.naam} is geschorst tot verschijnen`, 'De betrokkene kwam niet opdagen zonder geldige reden.')
      return { ok: true as const }
    }
    if (actie === 'beslissen') {
      // Wie bij een betrokken club hoort, beslist niet mee (art. 6 en 7).
      const mijn = Number(userClubId(me)) || null
      if (recht === 'zelf' || (mijn != null && (mijn === relId(z.club) || mijn === relId(z.tegenClub)))) return fout(403, 'Je club is betrokken: laat een collega beslissen.')
      const vorig = rondes.length > 1 ? rondes[rondes.length - 2]!.besluit : null
      const b = leesBesluit(v, r, vorig, wie, nu)
      if (!b.ok) return fout(400, b.error)
      // Seponeren mag zonder zitting; al de rest pas nadat de betrokkene gehoord is, of twee keer wegbleef.
      const licht = b.besluit.sanctie === 'geen' && b.besluit.uitkomst !== 'terug'
      if (!licht && faseVan(rondes, Boolean(z.beker), nu) !== 'beslissen') return fout(409, 'Hoor de betrokkene eerst (RVIO art. 7).')
      r.besluit = b.besluit
      r.tussentijds = null
      if (b.besluit.uitkomst === 'terug') rondes.push(nieuweRonde('comite', rondes[0]!.orgaan, nu.toISOString()))
      const boete = await boeteBijwerken(payload, z, rondes)
      await bewaar({ status: b.besluit.uitkomst === 'terug' ? 'open' : 'beslist', ...(boete !== undefined ? { boete } : {}) })
      const tot = beroepTot(rondes, Boolean(z.beker))
      await naarPartijen(`⚖️ Beslissing: ${besluitTekst(b.besluit)}`, `${b.besluit.motivering.slice(0, 200)}${tot ? ` Beroep kan tot en met ${formatDateBE(tot.toISOString())}.` : ''}`)
      return { ok: true as const }
    }
    return fout(400, 'Onbekende actie.')
  })
}

/** Een boete uit een tuchtzaak staat ook bij de boetes van de club, zodat ze betaald kan worden. */
async function boeteBijwerken(payload: Payload, z: Doc, rondes: Ronde[]): Promise<number | null | undefined> {
  const b = geldigBesluit(rondes)
  const al = relId(z.boete)
  if (al != null && (b?.sanctie !== 'boete' || laatste(rondes).besluit?.uitkomst === 'verminderd' || laatste(rondes).besluit?.uitkomst === 'verzwaard')) {
    await boeteBehandelen(payload, al, 'vernietigen', { opmerking: 'Gewijzigd in beroep' })
    if (b?.sanctie !== 'boete') return null
  } else if (al != null) return undefined
  const club = relId(z.club)
  if (b?.sanctie !== 'boete' || club == null) return undefined
  const r = await boeteManueel(payload, { club, omschrijving: `Tuchtzaak ${z.naam}`, bedrag: b.bedrag!, match: relId(z.match) })
  return r.ok ? (r.id ?? null) : undefined
}

async function isMinderjarig(payload: Payload, z: { speler?: unknown }, nu: Date): Promise<boolean> {
  const s = relId(z.speler)
  const p = s != null ? await payload.findByID({ collection: 'players', id: s, depth: 0, disableErrors: true, overrideAccess: true }) : null
  const j = p?.birthDate ? leeftijd(p.birthDate, nu) : null
  return j != null && j < 18
}

/** Wat is deze gebruiker in deze zaak? Null = hij mag niet weten dat ze bestaat. */
export function magZien(user: unknown, z: { speler?: unknown; club?: unknown }): 'fed' | 'zelf' | 'club' | null {
  if (!user) return null
  const s = relId(z.speler)
  if (s != null && eigenSpelers(user as never).includes(s)) return 'zelf'
  const club = relId(z.club)
  if (club != null && Number(userClubId(user)) === club && hasRole(user as never, 'club-beheerder', 'club-medewerker')) return isFederationLevel(user) ? 'fed' : 'club'
  return isFederationLevel(user) ? 'fed' : null
}

/** De wedstrijddagen van een ploeg, om speeldagen te tellen. Afgelaste wedstrijden tellen niet. */
async function speeldagenVan(payload: Payload, ploegen: number[], vanaf: string): Promise<Map<number, string[]>> {
  const uit = new Map<number, string[]>()
  if (!ploegen.length) return uit
  const res = await payload.db.find<{ date?: string | null; homeTeam?: unknown; awayTeam?: unknown; afgelast?: boolean | null }>({
    collection: 'matches',
    where: { and: [{ or: [{ homeTeam: { in: ploegen } }, { awayTeam: { in: ploegen } }] }, { date: { greater_than_equal: new Date(`${vanaf}T00:00:00Z`).toISOString() } }, { analyseOnly: { not_equals: true } }, { afgelast: { not_equals: true } }] },
    limit: 0,
    pagination: false,
    select: { date: true, homeTeam: true, awayTeam: true },
  })
  for (const m of res.docs) {
    if (!m.date) continue
    const dag = dateStrBE(new Date(m.date))
    for (const t of [relId(m.homeTeam), relId(m.awayTeam)]) if (t != null && ploegen.includes(t)) uit.set(t, [...(uit.get(t) ?? []), dag])
  }
  return uit
}

const eerste = (rondes: Ronde[]) => geldigBesluit(rondes)?.schorsing?.vanaf ?? null

/**
 * Wie van deze spelers is geschorst op de dag van deze wedstrijd, en waarom? Dit blokkeert de selectie
 * (lib/matchsheet-data.ts). Ook wie eerder in hetzelfde weekend uitgesloten werd, speelt niet meer (RCVK 29.2).
 */
export async function schorsingenVoor(payload: Payload, spelers: { id: number; ploeg: number | null }[], match: { id: number; date: string }): Promise<Map<number, string>> {
  const uit = new Map<number, string>()
  if (!spelers.length) return uit
  const ids = spelers.map((s) => s.id)
  const dag = dateStrBE(new Date(match.date))
  const zaken = await payload.find({ collection: 'tuchtzaken', where: { and: [{ speler: { in: ids } }, { status: { not_equals: 'gesloten' } }] }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  if (!zaken.docs.length) return uit
  const rondes = zaken.docs.map((z) => ({ z, r: leesRondes(z.rondes, z.ontvangen), speler: relId(z.speler)! }))
  const teller = rondes.filter((x) => geldigBesluit(x.r)?.schorsing?.soort === 'speeldagen')
  const ploegVan = new Map(spelers.map((s) => [s.id, s.ploeg]))
  const dagen = await speeldagenVan(payload, [...new Set(teller.map((x) => ploegVan.get(x.speler)).filter((x): x is number => x != null))], teller.map((x) => eerste(x.r)!).sort()[0] ?? dag)
  for (const { z, r, speler } of rondes) {
    const reden = geschorstOp(r, dag, dagen.get(ploegVan.get(speler) ?? -1) ?? [])
    if (reden) uit.set(speler, reden)
    else if (z.bron === 'uitsluiting' && relId(z.match) !== match.id && !uit.has(speler)) {
      const m = relId(z.match) != null ? await payload.findByID({ collection: 'matches', id: relId(z.match)!, depth: 0, disableErrors: true, overrideAccess: true }) : null
      if (m?.date && new Date(m.date) < new Date(match.date) && zaterdagVan(dateStrBE(new Date(m.date))) === zaterdagVan(dag)) uit.set(speler, 'Dit weekend al uitgesloten')
    }
  }
  return uit
}

export type ZaakBeeld = {
  id: number
  naam: string
  spelerId: number | null
  club: string
  match: { id: number; titel: string; datum: string } | null
  beker: boolean
  feiten: string
  ontvangen: string
  status: string
  rondes: Ronde[]
  verweer: Verweer[]
  fase: Fase
  tegen: string
  beroepTot: string | null
  opgeschort: boolean
  geldig: string | null
  /** De weekends die hij mist (zaterdagen), bij een schorsing in speeldagen. */
  mist: string[]
  minderjarig: boolean
  rol: 'fed' | 'zelf' | 'club'
  /** Mag deze gebruiker beslissen (geen betrokken club)? */
  betrokken: boolean
}

export async function zaakBeeld(payload: Payload, user: unknown, id: number, nu: Date = new Date()): Promise<ZaakBeeld | null> {
  const z = await laad(payload, id)
  const rol = z ? magZien(user, z) : null
  if (!z || !rol) return null
  const rondes = leesRondes(z.rondes, z.ontvangen)
  const b = geldigBesluit(rondes)
  const m = z.match && typeof z.match === 'object' ? z.match : null
  const speler = z.speler && typeof z.speler === 'object' ? z.speler : null
  const ploeg = relId(speler?.team)
  const s = b?.schorsing
  const tot = beroepTot(rondes, Boolean(z.beker))
  const mijn = Number(userClubId(user)) || null
  return {
    id,
    naam: z.naam,
    spelerId: relId(z.speler),
    club: naam(z.club),
    match: m ? { id: Number(m.id), titel: String(m.title ?? 'Wedstrijd'), datum: String(m.date) } : null,
    beker: Boolean(z.beker),
    feiten: z.feiten,
    ontvangen: String(z.ontvangen),
    status: z.status,
    rondes,
    verweer: Array.isArray(z.verweer) ? (z.verweer as Verweer[]) : [],
    fase: faseVan(rondes, Boolean(z.beker), nu),
    tegen: behandelenTegen(laatste(rondes)).toISOString(),
    beroepTot: tot && tot.getTime() >= nu.getTime() ? tot.toISOString() : null,
    opgeschort: opgeschort(rondes),
    geldig: b ? besluitTekst(b) : null,
    mist: s?.soort === 'speeldagen' && ploeg != null ? gemisteWeekends((await speeldagenVan(payload, [ploeg], s.vanaf)).get(ploeg) ?? [], s, s.aantal!) : [],
    minderjarig: await isMinderjarig(payload, z, nu),
    rol,
    betrokken: mijn != null && (mijn === relId(z.club) || mijn === relId(z.tegenClub)),
  }
}

export type ZaakRij = { id: number; naam: string; club: string; feiten: string; fase: Fase; instantie: Ronde['instantie']; status: string; tegen: string; zitting: string | null; besluit: string | null; op: string }

/** De zaken voor de lijst: alle (federatie), of enkel de eigen (speler, ouder, clubstaf). */
export async function zakenLijst(payload: Payload, user: AuthedUser, alles: boolean, nu: Date = new Date()): Promise<ZaakRij[]> {
  const eigen = eigenSpelers(user as never)
  const club = hasRole(user, 'club-beheerder', 'club-medewerker') ? Number(userClubId(user)) || null : null
  if (alles && !isFederationLevel(user)) return []
  if (!alles && !eigen.length && club == null) return []
  const res = await payload.find({
    collection: 'tuchtzaken',
    where: alles ? {} : { or: [...(eigen.length ? [{ speler: { in: eigen } }] : []), ...(club != null ? [{ club: { equals: club } }] : [])] },
    depth: 1,
    sort: '-ontvangen',
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs.map((z) => {
    const rondes = leesRondes(z.rondes, z.ontvangen)
    const r = laatste(rondes)
    const b = r.besluit ?? rondes.at(-2)?.besluit ?? null
    const zit = r.zittingen.at(-1)
    return { id: Number(z.id), naam: z.naam, club: naam(z.club), feiten: z.feiten, fase: faseVan(rondes, Boolean(z.beker), nu), instantie: r.instantie, status: z.status, tegen: behandelenTegen(r).toISOString(), zitting: zit && zit.verschenen == null ? zit.op : null, besluit: b ? besluitTekst(b) : null, op: String(z.ontvangen) }
  })
}

/** Elke ochtend: afgelopen zaken sluiten, en een herinnering als de dertig dagen bijna om zijn. */
export async function tuchtRonde(payload: Payload, nu: Date = new Date()): Promise<number> {
  const res = await payload.find({ collection: 'tuchtzaken', where: { status: { not_equals: 'gesloten' } }, depth: 1, limit: 0, pagination: false, overrideAccess: true })
  let n = 0
  for (const z of res.docs) {
    const rondes = leesRondes(z.rondes, z.ontvangen)
    const fase = faseVan(rondes, Boolean(z.beker), nu)
    if (fase === 'klaar') {
      const b = geldigBesluit(rondes)
      const s = b?.schorsing
      const speler = z.speler && typeof z.speler === 'object' ? z.speler : null
      const ploeg = relId(speler?.team)
      const dag = dateStrBE(nu)
      const loopt = b?.sanctie === 'uitsluiting' || (s && (s.soort === 'verschijnen' || dag < s.vanaf || geschorstOp(rondes, dag, ploeg != null ? ((await speeldagenVan(payload, [ploeg], s.vanaf)).get(ploeg) ?? []) : []) != null))
      if (loopt) continue
      await payload.update({ collection: 'tuchtzaken', id: z.id, data: { status: 'gesloten' }, overrideAccess: true })
      n++
    } else if (fase !== 'termijn') {
      const over = (behandelenTegen(laatste(rondes)).getTime() - nu.getTime()) / 86_400_000
      if (over < 7 && (await meldEenmalig(payload, await federatieAccounts(payload), { sleutel: `tucht:${z.id}:${rondes.length}`, titel: `⏰ Tuchtzaak ${z.naam}`, tekst: over < 0 ? 'De behandeltermijn is voorbij.' : `Nog ${Math.ceil(over)} dagen om te behandelen.`, url: `/beheer/tucht/${z.id}` }))) n++
    }
  }
  return n
}
