import type { Payload } from 'payload'

import { dateStrBE, formatDateTimeBE } from './datetime'
import { geocodePlaats } from './geocode'
import { meldEenmalig, relId } from './meldingen'
import { LEEG_PROFIEL, VERVOER, type Beschikbaarheid, type SrProfiel, type Vervoer } from './scheidsrechter-planning'
import { afstandKm, BLOKKEN, blokkenVan, blokVan, dagSleutel, isDag, type Antwoord, type DagAntwoord } from './sr-beschikbaarheid'
import { srVerantwoordelijken } from './sr-toegang'

const getallen = (v: unknown): number[] => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [])
const teksten = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x !== ''))] : [])
const getal = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Een profiel uit de databank of uit een aanvraag, altijd volledig en met geldige waarden. */
export function leesProfiel(v: Record<string, unknown> | null | undefined): SrProfiel {
  if (!v) return LEEG_PROFIEL
  const max = Number(v.maxPerDag)
  const km = v.maxKm == null ? NaN : Number(v.maxKm)
  return {
    vervoer: VERVOER.includes(v.vervoer as Vervoer) ? (v.vervoer as Vervoer) : null,
    plaats: String(v.plaats ?? '').trim().slice(0, 80),
    lat: getal(v.lat),
    lng: getal(v.lng),
    beperkt: v.beperkt === true,
    terreinen: getallen(v.terreinen),
    maxKm: Number.isFinite(km) && km >= 1 && km <= 200 ? Math.round(km) : null,
    nietClubs: getallen(v.nietClubs),
    reeksen: teksten(v.reeksen),
    maxPerDag: v.maxPerDag != null && Number.isInteger(max) && max >= 1 && max <= 6 ? max : null,
    notitie: String(v.notitie ?? '').trim().slice(0, 1000),
    zelfOp: typeof v.zelfOp === 'string' ? v.zelfOp : null,
  }
}

export async function laadProfielen(payload: Payload): Promise<Map<number, SrProfiel>> {
  const res = await payload.find({ collection: 'sr-profielen', depth: 0, limit: 2000, pagination: false, overrideAccess: true })
  const m = new Map<number, SrProfiel>()
  for (const d of res.docs) {
    const id = relId(d.official)
    if (id != null) m.set(id, leesProfiel(d as unknown as Record<string, unknown>))
  }
  // "Tot 20 km" rekenen we telkens uit: zo telt een nieuwe club of een verhuisd terrein vanzelf mee.
  if ([...m.values()].some((p) => p.beperkt && p.maxKm != null)) {
    const clubs = (await payload.find({ collection: 'clubs', where: { analyseOnly: { not_equals: true } }, select: { lat: true, lng: true }, depth: 0, limit: 1000, pagination: false, overrideAccess: true })).docs
    for (const [id, p] of m) if (p.beperkt && p.maxKm != null) m.set(id, binnenKm(p, clubs))
  }
  return m
}

/** De clubs binnen zijn afstand. Kennen we zijn vertrekplaats niet, dan sluiten we niets uit. */
function binnenKm(p: SrProfiel, clubs: { id: number; lat?: number | null; lng?: number | null }[]): SrProfiel {
  if (p.lat == null || p.lng == null) return { ...p, beperkt: false }
  return { ...p, terreinen: clubs.filter((c) => (afstandKm(p, c) ?? 0) <= p.maxKm!).map((c) => Number(c.id)) }
}

/** Een profiel bewaren: door de verantwoordelijke of door de scheidsrechter zelf. */
export async function bewaarProfiel(payload: Payload, officialId: number, profiel: SrProfiel): Promise<{ profiel: SrProfiel } | { fout: string }> {
  const p = { ...profiel }
  if (!p.beperkt) p.maxKm = null
  if (p.maxKm != null) p.terreinen = []
  if (!p.plaats) {
    p.lat = null
    p.lng = null
  } else if (p.lat == null || p.lng == null) {
    const c = await geocodePlaats(p.plaats)
    p.lat = c?.lat ?? null
    p.lng = c?.lng ?? null
  }
  if (p.beperkt && p.maxKm == null && !p.terreinen.length) return { fout: 'Kies minstens één club, of zet het op "Overal".' }
  if (p.maxKm != null && p.lat == null) return { fout: 'Vul eerst een gemeente in waar je vertrekt.' }
  const al = (await payload.find({ collection: 'sr-profielen', where: { official: { equals: officialId } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
  if (al) await payload.update({ collection: 'sr-profielen', id: al.id, data: p, overrideAccess: true })
  else await payload.create({ collection: 'sr-profielen', data: { official: officialId, ...p }, overrideAccess: true })
  return { profiel: (await laadProfielen(payload)).get(officialId) ?? p }
}

export type Opmerkingen = Record<string, string | undefined>

/** Alle antwoorden vanaf een dag; voor één scheidsrechter of voor iedereen. */
export async function laadBeschikbaarheid(
  payload: Payload,
  o: { van: string; tot?: string; officialId?: number },
): Promise<{ antwoorden: Beschikbaarheid; opmerkingen: Opmerkingen }> {
  const res = await payload.find({
    collection: 'sr-beschikbaarheid',
    where: {
      and: [
        { dag: { greater_than_equal: o.van } },
        ...(o.tot ? [{ dag: { less_than_equal: o.tot } }] : []),
        ...(o.officialId != null ? [{ official: { equals: o.officialId } }] : []),
      ],
    },
    depth: 0,
    limit: 20000,
    pagination: false,
    overrideAccess: true,
  })
  const antwoorden: Beschikbaarheid = {}
  const opmerkingen: Opmerkingen = {}
  for (const d of res.docs) {
    antwoorden[d.sleutel] = { voormiddag: d.voormiddag, namiddag: d.namiddag, avond: d.avond }
    if (d.opmerking) opmerkingen[d.sleutel] = d.opmerking
  }
  return { antwoorden, opmerkingen }
}

export type DagInvoer = { dag: string; antwoord: DagAntwoord; opmerking?: string }

/** Controleert wat er binnenkomt. Geeft een foutzin, of de propere dagen (blokken die niet bestaan vallen weg). */
export function leesDagen(v: unknown, vandaag = dateStrBE()): { fout: string } | { dagen: DagInvoer[] } {
  if (!Array.isArray(v) || v.length === 0) return { fout: 'Niets om te bewaren.' }
  if (v.length > 120) return { fout: 'Te veel dagen in één keer.' }
  const dagen = new Map<string, DagInvoer>()
  for (const x of v as Record<string, unknown>[]) {
    if (!isDag(x?.dag)) return { fout: 'Ongeldige dag.' }
    if (x.dag < vandaag) return { fout: 'Een dag in het verleden kan je niet meer wijzigen.' }
    const antwoord: DagAntwoord = {}
    for (const b of blokkenVan(x.dag)) {
      if (!(b in x)) continue
      const a = x[b]
      if (a !== 'ja' && a !== 'nee' && a !== null) return { fout: 'Ongeldig antwoord.' }
      antwoord[b] = a as Antwoord | null
    }
    dagen.set(x.dag, { dag: x.dag, antwoord, ...(typeof x.opmerking === 'string' ? { opmerking: x.opmerking.trim().slice(0, 200) } : {}) })
  }
  return { dagen: [...dagen.values()] }
}

export async function bewaarBeschikbaarheid(payload: Payload, officialId: number, dagen: DagInvoer[]): Promise<void> {
  for (const d of dagen) {
    const sleutel = dagSleutel(officialId, d.dag)
    const data = { ...d.antwoord, ...(d.opmerking !== undefined ? { opmerking: d.opmerking || null } : {}) }
    const werkBij = async () => {
      const r = await payload.update({ collection: 'sr-beschikbaarheid', where: { sleutel: { equals: sleutel } }, data, depth: 0, overrideAccess: true })
      if (r.errors?.length) throw new Error('Bewaren mislukt. Probeer opnieuw.')
      return r.docs.length > 0
    }
    if (await werkBij()) continue
    try {
      await payload.create({ collection: 'sr-beschikbaarheid', data: { official: officialId, dag: d.dag, sleutel, ...data }, depth: 0, overrideAccess: true })
    } catch (err) {
      // Net door een andere aanvraag aangemaakt (unieke sleutel): dan is het alsnog een wijziging.
      if (!(await werkBij())) throw err
    }
  }
}

export type Botsing = { matchId: number; tekst: string }

/** Wedstrijden die deze scheidsrechter al toegewezen kreeg in een blok waarvoor hij nu 'kan niet' zegt. */
export async function botsingen(payload: Payload, officialId: number, dagen: DagInvoer[]): Promise<Botsing[]> {
  const nee = new Map(dagen.filter((d) => BLOKKEN.some((b) => d.antwoord[b] === 'nee')).map((d) => [d.dag, d.antwoord]))
  if (!nee.size) return []
  const bladen = await payload.find({
    collection: 'matchsheets',
    where: { and: [{ assignedReferee: { equals: officialId } }, { 'match.date': { greater_than: new Date().toISOString() } }] },
    depth: 2,
    limit: 200,
    overrideAccess: true,
  })
  const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '?') : '?')
  const uit: Botsing[] = []
  for (const s of bladen.docs) {
    const m = s.match && typeof s.match === 'object' ? s.match : null
    if (!m?.date || m.status !== 'scheduled') continue
    const at = new Date(String(m.date))
    if (nee.get(dateStrBE(at))?.[blokVan(at.getTime())] !== 'nee') continue
    uit.push({ matchId: Number(m.id), tekst: `${naam(m.homeTeam)} – ${naam(m.awayTeam)}, ${formatDateTimeBE(at)}` })
  }
  return uit
}

/** De verantwoordelijke verwittigen: hij moet voor deze wedstrijd(en) iemand anders zoeken. Eén keer per wedstrijd. */
export async function meldBotsingen(payload: Payload, officialId: number, lijst: Botsing[]): Promise<void> {
  if (!lijst.length) return
  const [official, wie] = await Promise.all([
    payload.findByID({ collection: 'officials', id: officialId, depth: 0, overrideAccess: true }),
    srVerantwoordelijken(payload),
  ])
  for (const b of lijst) {
    await meldEenmalig(payload, wie, {
      titel: `🧑‍⚖️ ${official.name} kan toch niet`,
      tekst: `${b.tekst} — zoek een andere scheidsrechter.`,
      url: '/beheer/scheidsrechters',
      sleutel: `sr-kan-niet|${b.matchId}|${officialId}`,
    })
  }
}
