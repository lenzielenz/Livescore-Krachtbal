import { dateStrBE, formatDateBE, shiftDateStr, zaterdagVan } from './datetime'
import { werkdagenNa } from './werkdagen'

// Tucht, volgens RVIO art. 7 en 13-23. Puur: de regels, zonder databank (lib/tucht-server.ts).
//
//   melding → uitnodiging (minstens 5 werkdagen vooraf) → zitting → gemotiveerde beslissing
//          → beroep binnen 5 werkdagen (beker: 3) bij het Beroepscomité → eventueel cassatie, dan is het definitief.
//
// Een zaak is een reeks rondes (comité, beroep, cassatie), elk met hun zittingen en één besluit. Wat er NU geldt,
// wordt daaruit afgeleid (geldigBesluit), nooit apart bewaard: een beroep schort het vorige besluit op, tenzij het
// een schorsing van drie maanden of meer is, of een uitsluiting uit de federatie (art. 19.2).

export const UITNODIGEN_WERKDAGEN = 5
export const BEHANDELEN_DAGEN = 30
export const BEROEP_WERKDAGEN = 5
export const BEROEP_WERKDAGEN_BEKER = 3
const ZWAAR_DAGEN = 90

export type Instantie = 'comite' | 'beroep' | 'cassatie'
export const INSTANTIE_LABEL: Record<Instantie, string> = { comite: 'Comité', beroep: 'Beroepscomité', cassatie: 'Cassatiecommissie' }

export type Sanctie = 'geen' | 'verwittiging' | 'blaam' | 'boete' | 'schorsing' | 'uitsluiting'
export const SANCTIE_LABEL: Record<Sanctie, string> = { geen: 'Geen sanctie', verwittiging: 'Verwittiging', blaam: 'Blaam', boete: 'Boete', schorsing: 'Schorsing', uitsluiting: 'Uitsluiting uit de federatie' }
export const SANCTIES = Object.keys(SANCTIE_LABEL) as Sanctie[]
/** Wat een hogere instantie met het vorige besluit doet (art. 6.5). */
export type Uitkomst = 'bevestigd' | 'vernietigd' | 'verzwaard' | 'verminderd' | 'terug'
export const UITKOMST_LABEL: Record<Uitkomst, string> = { bevestigd: 'Bevestigd', vernietigd: 'Vernietigd', verzwaard: 'Verzwaard', verminderd: 'Verminderd', terug: 'Opnieuw te behandelen' }

export type Schorsing = {
  soort: 'speeldagen' | 'datum' | 'verschijnen'
  /** Effectieve speeldagen. */
  aantal?: number
  /** Tot en met (jjjj-mm-dd). */
  tot?: string
  /** Eerste dag (jjjj-mm-dd). */
  vanaf: string
  /** Voorwaardelijk deel, in woorden ("2 speeldagen, 1 jaar proef"). Blokkeert niets. */
  voorwaardelijk?: string
  /** Tijdens een beroep opgeschort: die dagen tellen niet mee, wat al uitgezeten was wel. */
  pauzes?: { van: string; tot: string }[]
}
export type Besluit = { op: string; door: string; sanctie: Sanctie; motivering: string; bedrag?: number; schorsing?: Schorsing; uitkomst?: Uitkomst }
export type Zitting = { op: string; plaats: string; uitgenodigd: string; verschenen: 'ja' | 'gewettigd' | 'nee' | null }
export type Ronde = {
  instantie: Instantie
  orgaan: string | null
  start: string
  /** Wie ging in beroep, en waarom. */
  door?: string
  reden?: string
  waarborg?: boolean
  zittingen: Zitting[]
  /** Geschorst tot verschijnen, in afwachting (art. 7). */
  tussentijds?: { vanaf: string } | null
  besluit: Besluit | null
}

export const nieuweRonde = (instantie: Instantie, orgaan: string | null, start: string, extra: Partial<Ronde> = {}): Ronde => ({ instantie, orgaan, start, zittingen: [], besluit: null, ...extra })
export const laatste = (r: Ronde[]): Ronde => r[r.length - 1]!

const dagenTussen = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
/** Een schorsing van drie maanden of meer, of een uitsluiting: die blijft gelden tijdens een beroep. */
export const isZwaar = (b: Besluit): boolean => b.sanctie === 'uitsluiting' || (b.sanctie === 'schorsing' && b.schorsing?.soort === 'datum' && dagenTussen(b.schorsing.vanaf, b.schorsing.tot!) + 1 >= ZWAAR_DAGEN)

/** Het besluit dat nu geldt, of null (nog niets beslist, vernietigd, of opgeschort door een beroep). */
export function geldigBesluit(rondes: Ronde[]): Besluit | null {
  let i = rondes.length - 1
  const lopend = i >= 0 && !rondes[i]!.besluit
  while (i >= 0 && !rondes[i]!.besluit) i--
  if (i < 0) return null
  const b = rondes[i]!.besluit!
  if (b.uitkomst === 'vernietigd' || b.uitkomst === 'terug' || b.sanctie === 'geen') return null
  return lopend && !isZwaar(b) ? null : b
}

/** Is het laatste besluit opgeschort omdat er beroep loopt? */
export function opgeschort(rondes: Ronde[]): boolean {
  if (rondes.length < 2 || laatste(rondes).besluit || laatste(rondes).instantie === 'comite') return false
  const b = rondes[rondes.length - 2]!.besluit
  return Boolean(b && b.sanctie !== 'geen' && !isZwaar(b))
}

/** Tot wanneer kan er beroep (of cassatie) aangetekend worden tegen dit besluit? Null = niet meer mogelijk. */
export function beroepTot(rondes: Ronde[], beker: boolean): Date | null {
  const r = rondes.length ? laatste(rondes) : null
  if (!r?.besluit || r.instantie === 'cassatie' || r.besluit.sanctie === 'geen') return null
  return werkdagenNa(new Date(r.besluit.op), beker ? BEROEP_WERKDAGEN_BEKER : BEROEP_WERKDAGEN)
}

export type Fase = 'uitnodigen' | 'zitting' | 'beslissen' | 'termijn' | 'klaar'
/** Wat moet er nu gebeuren? */
export function faseVan(rondes: Ronde[], beker: boolean, nu: Date = new Date()): Fase {
  const r = laatste(rondes)
  if (r.besluit) {
    const tot = beroepTot(rondes, beker)
    return tot && tot.getTime() >= nu.getTime() ? 'termijn' : 'klaar'
  }
  const z = r.zittingen.at(-1)
  if (!z || z.verschenen === 'gewettigd') return 'uitnodigen'
  if (z.verschenen === 'nee') return r.zittingen.filter((x) => x.verschenen === 'nee').length >= 2 ? 'beslissen' : 'uitnodigen'
  return z.verschenen === 'ja' ? 'beslissen' : 'zitting'
}
/** Behandelen binnen 30 dagen (art. 7), cassatie binnen drie weken (art. 19). */
export const behandelenTegen = (r: Ronde): Date => new Date(Date.parse(r.start) + (r.instantie === 'cassatie' ? 21 : BEHANDELEN_DAGEN) * 86_400_000)

/** De eerste N speeldagen (weekends) vanaf de start waarop de eigen ploeg speelt; het zaterdag-label van elk weekend. */
const inPauze = (dag: string, s: Pick<Schorsing, 'pauzes'>) => (s.pauzes ?? []).some((p) => dag >= p.van && dag <= p.tot)
export function gemisteWeekends(speeldagen: string[], s: Pick<Schorsing, 'vanaf' | 'pauzes'>, aantal: number): string[] {
  const w = [...new Set(speeldagen.filter((d) => d >= s.vanaf && !inPauze(d, s)).map((d) => zaterdagVan(d)))].sort()
  return w.slice(0, aantal)
}

/**
 * Is deze speler geschorst op deze dag? `speeldagen` zijn de wedstrijddagen van zijn eigen ploeg. Een speeldag is
 * een weekend: hij mist het ook bij een andere ploeg van zijn club. Staat er nog niets gepland, dan telt het door.
 */
export function geschorstOp(rondes: Ronde[], dag: string, speeldagen: string[]): string | null {
  const t = laatste(rondes)
  if (!t.besluit && t.tussentijds && dag >= t.tussentijds.vanaf) return 'Geschorst tot verschijnen'
  const b = geldigBesluit(rondes)
  if (!b) return null
  if (b.sanctie === 'uitsluiting') return dag >= dateStrBE(new Date(b.op)) ? 'Uitgesloten uit de federatie' : null
  const s = b.schorsing
  if (b.sanctie !== 'schorsing' || !s || dag < s.vanaf || inPauze(dag, s)) return null
  if (s.soort === 'verschijnen') return 'Geschorst tot verschijnen'
  if (s.soort === 'datum') return dag <= s.tot! ? `Geschorst tot en met ${formatDateBE(s.tot!)}` : null
  const voor = gemisteWeekends(speeldagen.filter((d) => zaterdagVan(d) < zaterdagVan(dag)), s, s.aantal!).length
  const rest = s.aantal! - voor
  return rest > 0 ? `Geschorst: nog ${rest} ${rest === 1 ? 'speeldag' : 'speeldagen'}` : null
}

/** Het besluit in een paar woorden: "Schorsing van 3 speeldagen". */
export function besluitTekst(b: Besluit): string {
  const kop = b.uitkomst && b.uitkomst !== 'terug' ? `${UITKOMST_LABEL[b.uitkomst]}: ` : ''
  if (b.uitkomst === 'terug') return UITKOMST_LABEL.terug
  if (b.uitkomst === 'vernietigd') return UITKOMST_LABEL.vernietigd
  if (b.sanctie === 'boete') return `${kop}boete van € ${(b.bedrag ?? 0).toFixed(2).replace('.', ',')}`.replace(/^b/, 'B')
  if (b.sanctie !== 'schorsing' || !b.schorsing) return kop ? `${kop}${SANCTIE_LABEL[b.sanctie].toLowerCase()}` : SANCTIE_LABEL[b.sanctie]
  const s = b.schorsing
  const wat = s.soort === 'speeldagen' ? `${s.aantal} ${s.aantal === 1 ? 'speeldag' : 'speeldagen'} geschorst` : s.soort === 'datum' ? `Geschorst tot en met ${formatDateBE(s.tot!)}` : 'Geschorst tot verschijnen'
  return `${kop}${kop ? wat.toLowerCase() : wat}${s.voorwaardelijk ? `, voorwaardelijk ${s.voorwaardelijk}` : ''}`
}

const isDag = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** Leest een besluit van het scherm. Een schorsing gaat van één speeldag tot drie jaar (art. 23.4). */
export function leesBesluit(v: Record<string, unknown>, ronde: Ronde, vorig: Besluit | null, door: string, nu: Date): { ok: true; besluit: Besluit } | { ok: false; error: string } {
  const motivering = String(v.motivering ?? '').trim().slice(0, 6000)
  if (motivering.length < 10) return { ok: false, error: 'Een beslissing moet gemotiveerd zijn.' }
  const basis = { op: nu.toISOString(), door, motivering }
  if (ronde.instantie !== 'comite') {
    const u = String(v.uitkomst) as Uitkomst
    if (!(u in UITKOMST_LABEL)) return { ok: false, error: 'Kies de uitkomst.' }
    if (u === 'terug' && ronde.instantie === 'cassatie') return { ok: false, error: 'Cassatie beslist definitief.' }
    if (u === 'vernietigd' || u === 'terug') return { ok: true, besluit: { ...basis, uitkomst: u, sanctie: 'geen' } }
    // Opgeschort tijdens het beroep: die periode telt niet, wat hij ervoor al uitzat wel. Een einddatum schuift dus op.
    const pauze = vorig?.schorsing && !isZwaar(vorig) ? { van: dateStrBE(new Date(ronde.start)), tot: dateStrBE(nu) } : null
    const verder = (s: Schorsing): Schorsing => (pauze ? { ...s, pauzes: [...(vorig!.schorsing!.pauzes ?? []), pauze] } : s)
    if (u === 'bevestigd') {
      if (!vorig) return { ok: false, error: 'Er is niets te bevestigen.' }
      const s = vorig.schorsing
      const tot = s?.tot && pauze ? shiftDateStr(s.tot, dagenTussen(pauze.van < s.vanaf ? s.vanaf : pauze.van, pauze.tot) + 1) : s?.tot
      return { ok: true, besluit: { ...vorig, ...basis, uitkomst: u, ...(s ? { schorsing: verder({ ...s, ...(tot ? { tot } : {}) }) } : {}) } }
    }
    const zelfVanaf = isDag((v.schorsing as Record<string, unknown> | undefined)?.vanaf)
    const r = leesSanctie(!zelfVanaf && vorig?.schorsing ? { ...v, schorsing: { ...(v.schorsing as object), vanaf: vorig.schorsing.vanaf } } : v, nu)
    if (!r.ok) return r
    return { ok: true, besluit: { ...basis, uitkomst: u, ...r.deel, ...(r.deel.schorsing && !zelfVanaf ? { schorsing: verder(r.deel.schorsing) } : {}) } }
  }
  const r = leesSanctie(v, nu)
  return r.ok ? { ok: true, besluit: { ...basis, ...r.deel } } : r
}

function leesSanctie(v: Record<string, unknown>, nu: Date): { ok: true; deel: Pick<Besluit, 'sanctie' | 'bedrag' | 'schorsing'> } | { ok: false; error: string } {
  const sanctie = String(v.sanctie) as Sanctie
  if (!SANCTIES.includes(sanctie)) return { ok: false, error: 'Kies een sanctie.' }
  if (sanctie === 'boete') {
    const bedrag = Math.round(Number(v.bedrag) * 100) / 100
    return bedrag > 0 && bedrag <= 10_000 ? { ok: true, deel: { sanctie, bedrag } } : { ok: false, error: 'Vul het bedrag in.' }
  }
  if (sanctie !== 'schorsing') return { ok: true, deel: { sanctie } }
  const s = (v.schorsing ?? {}) as Record<string, unknown>
  // Standaard vanaf morgen: de betrokkene moet de beslissing eerst kennen.
  const vanaf = isDag(s.vanaf) ? s.vanaf : shiftDateStr(dateStrBE(nu), 1)
  const voorwaardelijk = String(s.voorwaardelijk ?? '').trim().slice(0, 120) || undefined
  if (s.soort === 'verschijnen') return { ok: true, deel: { sanctie, schorsing: { soort: 'verschijnen', vanaf } } }
  if (s.soort === 'speeldagen') {
    const aantal = Number(s.aantal)
    return Number.isInteger(aantal) && aantal >= 1 && aantal <= 99 ? { ok: true, deel: { sanctie, schorsing: { soort: 'speeldagen', aantal, vanaf, voorwaardelijk } } } : { ok: false, error: 'Hoeveel speeldagen?' }
  }
  if (s.soort === 'datum') {
    if (!isDag(s.tot) || s.tot < vanaf) return { ok: false, error: 'Tot wanneer?' }
    if (dagenTussen(vanaf, s.tot) > 3 * 366) return { ok: false, error: 'Een schorsing duurt hoogstens drie jaar.' }
    return { ok: true, deel: { sanctie, schorsing: { soort: 'datum', tot: s.tot, vanaf, voorwaardelijk } } }
  }
  return { ok: false, error: 'Kies de duur.' }
}

/** Rondes uit de databank: altijd minstens één. */
export const leesRondes = (v: unknown, start: string): Ronde[] => (Array.isArray(v) && v.length ? (v as Ronde[]) : [nieuweRonde('comite', null, start)])
