import { nieuwId } from './vergadering'

// De algemene vergadering van de federatie (Statuten art. 9 tot 15): wie stemt, met welke volmacht, en wanneer een
// besluit geldig en aangenomen is. Puur: scherm, server en PDF rekenen met dezelfde regels.

export const OPROEP_DAGEN = 15
export const MANDAAT_JAREN = 4

/** Een werkend lid: een actieve club, of iemand met een mandaat in een comité (art. 6). Elk heeft één stem. */
export type AvLid = { k: string; n: string; club: number | null; u: number | null }
export const PUNT_SOORTEN = ['info', 'gewoon', 'personen', 'statuten', 'doel', 'uitsluiting', 'ontbinding'] as const
export type PuntSoort = (typeof PUNT_SOORTEN)[number]
export const PUNT_LABEL: Record<PuntSoort, { i: string; t: string }> = {
  info: { i: '💬', t: 'Bespreking' },
  gewoon: { i: '🗳️', t: 'Gewone stemming' },
  personen: { i: '👤', t: 'Mandaten' },
  statuten: { i: '📜', t: 'Statuten' },
  doel: { i: '🎯', t: 'Doel van de vzw' },
  uitsluiting: { i: '🚫', t: 'Lid uitsluiten' },
  ontbinding: { i: '⛔', t: 'Ontbinding' },
}
export const STANDAARD_AGENDA: { t: string; soort: PuntSoort }[] = [
  { t: 'Vorig verslag goedkeuren', soort: 'gewoon' },
  { t: 'Rekeningen goedkeuren', soort: 'gewoon' },
  { t: 'Begroting goedkeuren', soort: 'gewoon' },
  { t: 'Kwijting aan de bestuurders', soort: 'gewoon' },
]

export type Kandidaat = { id: string; n: string }
export type AvPunt = {
  id: string
  t: string
  uitleg: string
  soort: PuntSoort
  kandidaten: Kandidaat[]
  plaatsen: number
  /** Voor welk comité: na de vergadering staat het mandaat daar vanzelf. */
  orgaan: string | null
  /** Pas na de oproep toegevoegd: kan enkel als iedereen er is, en met eenparigheid (art. 14 §1). */
  extra: boolean
  status: 'wacht' | 'open' | 'dicht'
  /** Geteld in de zaal (handopsteken of papier) in plaats van digitaal. */
  hand: boolean
  /** Bij gelijke stemmen beslist de voorzitter (art. 14 §3). */
  voorzitter: 'voor' | 'tegen' | null
}
/** Ja/nee-vragen: voor, tegen, onthouding. Personen: de id van elke kandidaat, plus tegen en blanco; `bulletins` telt de stembrieven. */
export type Telling = Record<string, number>
export type Zaal = { totaal: number; stemmen: number; tweede: boolean }
/**
 * `wie` staat er enkel bij een open stemming: bij een geheime stemming bewaren we nooit wie wat koos. `zaal` is wie er
 * was toen de stemming openging: gaat er later iemand naar huis, dan verandert dat niets aan een genomen besluit.
 */
export type Bus = { gestemd: string[]; telling: Telling; wie?: Record<string, string>; zaal?: Zaal }
export type Volmacht = { van: string; aan: string; door: string; op: string }

/** Over personen wordt altijd geheim gestemd (art. 14 §3). */
export const isGeheim = (s: PuntSoort): boolean => s === 'personen' || s === 'uitsluiting'

const kort = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, n) : '')
export function leesPunt(v: unknown): AvPunt | null {
  const p = v as Record<string, unknown> | null
  const t = kort(p?.t, 160)
  const soort = PUNT_SOORTEN.find((s) => s === p?.soort)
  if (!p || !t || !soort) return null
  const id = (x: unknown) => (typeof x === 'string' && /^[a-z0-9]{1,12}$/.test(x) ? x : nieuwId())
  const kandidaten = (soort === 'personen' && Array.isArray(p.kandidaten) ? p.kandidaten : [])
    .slice(0, 30)
    .map((k: Record<string, unknown> | null) => ({ id: id(k?.id), n: kort(k?.n, 80) }))
    .filter((k) => k.n)
  return {
    id: id(p.id),
    t,
    uitleg: kort(p.uitleg, 4000),
    soort,
    kandidaten,
    plaatsen: Math.min(Math.max(Math.floor(Number(p.plaatsen)) || kandidaten.length || 1, 1), 30),
    orgaan: soort === 'personen' ? kort(p.orgaan, 30) || null : null,
    extra: p.extra === true,
    status: p.status === 'open' || p.status === 'dicht' ? p.status : 'wacht',
    hand: p.hand === true,
    voorzitter: p.voorzitter === 'voor' || p.voorzitter === 'tegen' ? p.voorzitter : null,
  }
}
const lijst = <T>(v: unknown, f: (x: unknown) => T | null, n: number): T[] => (Array.isArray(v) ? v : []).slice(0, n).map(f).filter((x): x is T => x != null)
export const leesPunten = (v: unknown): AvPunt[] => lijst(v, leesPunt, 60)
export const leesLeden = (v: unknown): AvLid[] =>
  lijst(v, (x) => {
    const l = x as Record<string, unknown> | null
    const n = kort(l?.n, 100)
    return l && n && typeof l.k === 'string' ? { k: l.k, n, club: Number(l.club) || null, u: Number(l.u) || null } : null
  }, 500)

/** Een stem lezen. Personen: hoogstens zoveel namen als er plaatsen zijn, of tegen, of blanco. */
export function leesStem(p: AvPunt, v: unknown): string[] | null {
  if (p.soort === 'info') return null
  if (p.soort !== 'personen') return v === 'voor' || v === 'tegen' || v === 'onthouding' ? [v] : null
  if (v === 'tegen' || v === 'blanco') return [v]
  if (!Array.isArray(v)) return null
  const ids = [...new Set(v.map(String))]
  return ids.length && ids.length <= p.plaatsen && ids.every((x) => p.kandidaten.some((k) => k.id === x)) ? ids : null
}

/** Eén stem in de bus. Al gestemd = null. Bij een geheime stemming blijft enkel over dat er gestemd is. */
export function inDeBus(p: AvPunt, bus: Bus | undefined, lid: string, stem: string[]): Bus | null {
  const b: Bus = bus ?? { gestemd: [], telling: {} }
  if (b.gestemd.includes(lid)) return null
  const telling = { ...b.telling }
  for (const s of stem) telling[s] = (telling[s] ?? 0) + 1
  if (p.soort === 'personen') telling.bulletins = (telling.bulletins ?? 0) + 1
  // Gesorteerd, zodat de volgorde niet verraadt wie laatst stemde.
  return { ...(b.zaal ? { zaal: b.zaal } : {}), gestemd: [...b.gestemd, lid].sort(), telling, ...(isGeheim(p.soort) ? {} : { wie: { ...b.wie, [lid]: stem[0]! } }) }
}

/** De stemmen die in de zaal geteld werden. Nooit meer dan er stemmen zijn. */
export function leesHand(p: AvPunt, v: unknown, stemmen: number): Telling | null {
  const w = v as Record<string, unknown> | null
  if (!w || typeof w !== 'object') return null
  const n = (k: string) => {
    const x = Number(w[k] ?? 0)
    return Number.isInteger(x) && x >= 0 ? x : NaN
  }
  if (p.soort !== 'personen') {
    const t = { voor: n('voor'), tegen: n('tegen'), onthouding: n('onthouding') }
    const som = t.voor + t.tegen + t.onthouding
    return som > 0 && som <= stemmen ? t : null
  }
  const t: Telling = { bulletins: n('bulletins'), blanco: n('blanco'), tegen: n('tegen') }
  for (const k of p.kandidaten) t[k.id] = n(k.id)
  const over = t.bulletins! - t.blanco! - t.tegen!
  if (Object.values(t).some(Number.isNaN) || !(t.bulletins! > 0) || t.bulletins! > stemmen || over < 0) return null
  return p.kandidaten.every((k) => t[k.id]! <= over) ? t : null
}

export type Uitslag = { quorum: boolean; aangenomen: boolean | null; nodig: string; verkozen: string[]; herstemming: string[] }

const twee3 = (z: Zaal) => z.stemmen * 3 >= z.totaal * 2
/** Is er genoeg volk om hierover te beslissen? */
export function quorumVoor(soort: PuntSoort, z: Zaal): boolean {
  // Een tweede vergadering over de statuten of de ontbinding beslist ongeacht wie er is (art. 14 §4).
  if (z.tweede && (soort === 'statuten' || soort === 'doel' || soort === 'ontbinding')) return z.stemmen > 0
  if (soort === 'statuten' || soort === 'doel' || soort === 'uitsluiting' || soort === 'ontbinding') return twee3(z)
  return z.stemmen > 0 && z.stemmen * 2 >= z.totaal
}

export const NODIG: Record<PuntSoort, string> = { info: '', gewoon: 'Meer voor dan tegen', personen: 'Meer dan de helft', statuten: '2/3 van de aanwezigen', doel: '4/5 van de aanwezigen', uitsluiting: '2/3 van de stemmen', ontbinding: '2/3 van de stemmen' }

/** Is het aangenomen, en wie is verkozen? `aangenomen: null` = gelijk, de voorzitter beslist nog. */
export function uitslagVan(p: AvPunt, t: Telling, z: Zaal): Uitslag {
  const quorum = quorumVoor(p.soort, z)
  const nodig = p.extra ? 'Eenparig' : NODIG[p.soort]
  const basis = { quorum, nodig, verkozen: [] as string[], herstemming: [] as string[] }
  if (p.soort === 'info') return { ...basis, aangenomen: null }
  if (!quorum || (p.extra && z.stemmen < z.totaal)) return { ...basis, quorum: false, aangenomen: false }
  if (p.soort === 'personen') {
    const geldig = (t.bulletins ?? 0) - (t.blanco ?? 0)
    const kans = p.kandidaten.filter((k) => (t[k.id] ?? 0) * 2 > geldig).sort((a, b) => (t[b.id] ?? 0) - (t[a.id] ?? 0))
    const grens = kans[p.plaatsen - 1]
    const gelijk = grens && kans.length > p.plaatsen && (t[kans[p.plaatsen]!.id] ?? 0) === (t[grens.id] ?? 0) ? (t[grens.id] ?? 0) : null
    const verkozen = kans.slice(0, p.plaatsen).filter((k) => gelijk == null || (t[k.id] ?? 0) > gelijk).map((k) => k.id)
    return { ...basis, verkozen, herstemming: gelijk == null ? [] : kans.filter((k) => (t[k.id] ?? 0) === gelijk).map((k) => k.id), aangenomen: verkozen.length > 0 }
  }
  const [voor, tegen] = [t.voor ?? 0, t.tegen ?? 0]
  if (p.extra) return { ...basis, aangenomen: voor === z.totaal }
  if (p.soort === 'statuten') return { ...basis, aangenomen: voor * 3 >= z.stemmen * 2 }
  if (p.soort === 'doel') return { ...basis, aangenomen: voor * 5 >= z.stemmen * 4 }
  if (p.soort !== 'gewoon') return { ...basis, aangenomen: voor > 0 && voor * 3 >= (voor + tegen) * 2 }
  return { ...basis, aangenomen: voor === tegen ? (p.voorzitter ? p.voorzitter === 'voor' : null) : voor > tegen }
}

/** Wie telt mee: wie er is, plus wie een volmacht gaf aan iemand die er is. */
export function stemmendeLeden(leden: AvLid[], aanwezig: string[], volmachten: Volmacht[]): string[] {
  const er = new Set(aanwezig)
  return leden.filter((l) => er.has(l.k) || volmachten.some((v) => v.van === l.k && er.has(v.aan))).map((l) => l.k)
}

/** Mag deze volmacht? Eén per gevolmachtigde, en enkel aan een ander werkend lid (art. 13). */
export function volmachtFout(leden: AvLid[], volmachten: Volmacht[], van: string, aan: string): string | null {
  if (van === aan) return 'Kies een ander lid.'
  if (!leden.some((l) => l.k === van) || !leden.some((l) => l.k === aan)) return 'Dit is geen werkend lid.'
  if (volmachten.some((v) => v.van === aan)) return 'Dit lid gaf zelf een volmacht.'
  if (volmachten.some((v) => v.aan === aan && v.van !== van)) return 'Dit lid heeft al een volmacht. Meer dan één mag niet.'
  if (volmachten.some((v) => v.aan === van)) return 'Jij hebt zelf een volmacht van een ander lid.'
  return null
}

const dagenTussen = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
export const opTijdOpgeroepen = (vandaag: string, dag: string): boolean => dagenTussen(vandaag, dag) >= OPROEP_DAGEN

/** Wanneer loopt een mandaat af? Vier jaar na de verkiezing (art. 16). */
export const mandaatTot = (sinds: number | null | undefined): number | null => (sinds ? sinds + MANDAAT_JAREN : null)

/** Het besluit in één zin, voor het scherm en het register. */
export function besluitZin(p: AvPunt, t: Telling | null, u: Uitslag | null): string {
  if (p.soort === 'info') return 'Besproken'
  if (!t || !u) return 'Niet gestemd'
  const namen = (ids: string[]) => ids.map((i) => p.kandidaten.find((k) => k.id === i)?.n ?? '?').join(', ')
  if (!u.quorum) return 'Geen geldig besluit: te weinig leden aanwezig'
  if (p.soort === 'personen') return [u.verkozen.length ? `Verkozen: ${namen(u.verkozen)}` : 'Niemand verkozen', u.herstemming.length ? `herstemming tussen ${namen(u.herstemming)}` : ''].filter(Boolean).join('; ')
  const cijfers = `${t.voor ?? 0} voor, ${t.tegen ?? 0} tegen, ${t.onthouding ?? 0} onthouding`
  return `${u.aangenomen == null ? 'Gelijk, de voorzitter beslist' : u.aangenomen ? 'Aangenomen' : 'Verworpen'} (${cijfers}${p.voorzitter && (t.voor ?? 0) === (t.tegen ?? 0) ? '; stem van de voorzitter' : ''})`
}
