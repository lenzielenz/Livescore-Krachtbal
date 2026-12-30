import { brusselsMidnightUtc, dateStrBE, formatTimeBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import { relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { LEEG_PROFIEL, type SrProfiel } from '@/lib/scheidsrechter-planning'
import { blokVan, speelWeekends, type Blok } from '@/lib/sr-beschikbaarheid'
import { laadBeschikbaarheid, laadProfielen } from '@/lib/sr-beschikbaarheid-server'
import type { BeschikbaarProps } from './Beschikbaarheid'

/** Zoveel weekends staan er als de kalender er nog niet is. */
const MIN_WEEKENDS = 6

export async function laadMijnBeschikbaarheid(officialId: number): Promise<BeschikbaarProps> {
  const payload = await getPayloadClient()
  const vandaag = dateStrBE()
  const [matches, eigen, data, profielen] = await Promise.all([
    payload.find({
      collection: 'matches',
      where: {
        and: [
          { analyseOnly: { not_equals: true } },
          { isDemo: { not_equals: true } },
          { status: { equals: 'scheduled' } },
          { date: { greater_than_equal: brusselsMidnightUtc(vandaag).toISOString() } },
          { date: { less_than: brusselsMidnightUtc(shiftDateStr(vandaag, 300)).toISOString() } },
        ],
      },
      select: { date: true },
      depth: 0,
      limit: 8000,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'matchsheets',
      where: { and: [{ assignedReferee: { equals: officialId } }, { 'match.date': { greater_than_equal: brusselsMidnightUtc(vandaag).toISOString() } }] },
      depth: 2,
      limit: 200,
      overrideAccess: true,
    }),
    laadBeschikbaarheid(payload, { van: vandaag, officialId }),
    laadProfielen(payload),
  ])

  const aftrappen = matches.docs.map((m) => {
    const at = new Date(String(m.date))
    return { dag: dateStrBE(at), aftrap: at.getTime() }
  })
  const aantal: Record<string, number> = {}
  for (const a of aftrappen) {
    const k = `${a.dag}|${blokVan(a.aftrap)}`
    aantal[k] = (aantal[k] ?? 0) + 1
  }
  const eerste = zaterdagVan(vandaag)
  // Staat de kalender er, dan enkel de weekends waarin gespeeld wordt.
  const leeg = aftrappen.length ? [] : Array.from({ length: MIN_WEEKENDS }, (_, i) => shiftDateStr(eerste, i * 7))
  const weekends = speelWeekends(aftrappen, leeg)
    .map((w) => ({ ...w, dagen: w.dagen.filter((d) => d.dag >= vandaag) }))
    .filter((w) => w.dagen.length > 0)

  const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '?') : '?')
  const mijn: BeschikbaarProps['mijn'] = []
  for (const s of eigen.docs) {
    const m = s.match && typeof s.match === 'object' ? s.match : null
    if (!m?.date || m.status !== 'scheduled') continue
    const at = new Date(String(m.date))
    mijn.push({ matchId: Number(m.id), dag: dateStrBE(at), blok: blokVan(at.getTime()) as Blok, tekst: `${formatTimeBE(at)} ${naam(m.homeTeam)} – ${naam(m.awayTeam)}` })
  }

  mijn.sort((a, b) => `${a.dag}${a.tekst}`.localeCompare(`${b.dag}${b.tekst}`))

  const p: SrProfiel = profielen.get(officialId) ?? LEEG_PROFIEL
  const clubs = p.beperkt && p.maxKm == null && p.terreinen.length
    ? await payload.find({ collection: 'clubs', where: { id: { in: p.terreinen } }, select: { name: true }, sort: 'name', depth: 0, limit: 200, overrideAccess: true })
    : null
  return {
    officialId: relId(officialId)!,
    weekends,
    aantal,
    mijn,
    begin: data.antwoorden,
    opmerkingen: data.opmerkingen,
    // Zonder de interne notitie: die is voor de verantwoordelijke.
    afspraken: {
      vervoer: p.vervoer,
      plaats: p.plaats,
      terreinen: clubs ? clubs.docs.map((c) => String(c.name)) : null,
      maxKm: p.beperkt ? p.maxKm : null,
      maxPerDag: p.maxPerDag,
    },
  }
}
