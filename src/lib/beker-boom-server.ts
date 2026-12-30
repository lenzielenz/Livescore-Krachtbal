import type { Payload } from 'payload'

import boom2026 from '../data/beker-boom-2026-2027.json'
import { BEKER_REEKS, BEKERS, bekerDef } from './beker'
import { leidBoomAf, type BoomUit, type EchteBekerMatch } from './beker-boom'
import type { BoomDef } from './beker-boom-pdf'
import { laadPloegIndex, zoekPloegVoorBeker } from './beker-toepassen'
import { buildClubLogoLookup, type ClubLogoMeta } from './club-logo-lookup'
import { buildScoreboards } from './match-engine'

// De bekerbomen op de server opbouwen: vaste loting (data/beker-boom-*.json) + de echte
// bekerwedstrijden met hun afgeleide stand (buildScoreboards, dezelfde bron als het live-bord).
// Zie lib/beker-boom.ts voor hoe winnaars doorschuiven.

type BoomBestand = { seizoen: string; bron: string; bekers: Record<string, BoomDef> }

// Nieuw seizoen = nieuw bestand (scripts/beker-boom-uit-pdf.ts) en hier bovenaan toevoegen.
const SEIZOENEN: BoomBestand[] = [boom2026 as BoomBestand]

export const HUIDIG_BEKERSEIZOEN = SEIZOENEN[0].seizoen

export interface BekerBoomPagina {
  code: string
  naam: string
  seizoen: string
  boom: BoomUit
  /** Logo per ploegnaam (zoals in de boom), best-effort. */
  logos: Record<string, ClubLogoMeta>
}

export interface BekerOverzichtRij {
  code: string
  naam: string
  /** Ronde die nu loopt: de vroegste met nog te spelen of live wedstrijden. */
  huidigeRonde: string | null
  live: number
  kampioen: string | null
  volgende: { thuis: string; uit: string; datum: string | null } | null
}

function seizoenGrenzen(seizoen: string): { van: string; tot: string } {
  const [a, b] = seizoen.split('-')
  return { van: `${a}-07-01T00:00:00.000Z`, tot: `${b}-07-01T00:00:00.000Z` }
}

/** Clubnaam uit een bekernaam: "D&W Koekelare A" → "D&W Koekelare" (voor het logo). */
const clubNaam = (n: string) => n.replace(/\s+([AB]|\d)$/, '').trim()

async function echteWedstrijden(payload: Payload, seizoen: string, codes: string[]): Promise<Map<string, EchteBekerMatch[]>> {
  const { van, tot } = seizoenGrenzen(seizoen)
  const res = await payload
    .find({
      collection: 'matches',
      where: {
        and: [
          { reeks: { equals: BEKER_REEKS } },
          { bekerCode: { in: codes } },
          { date: { greater_than_equal: van, less_than: tot } },
          { isDemo: { not_equals: true } },
          { analyseOnly: { not_equals: true } },
        ],
      },
      depth: 0,
      limit: 1000,
      overrideAccess: true,
    })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  const docs = res.docs as unknown as Parameters<typeof buildScoreboards>[1]
  const borden = await buildScoreboards(payload, docs).catch(() => new Map())
  const rel = (v: unknown) => (v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null)
  const perBeker = new Map<string, EchteBekerMatch[]>()
  for (const m of res.docs as Record<string, unknown>[]) {
    const id = m.id as number
    const thuisId = rel(m.homeTeam)
    const uitId = rel(m.awayTeam)
    if (thuisId == null || uitId == null || !m.bekerRonde) continue
    const bord = borden.get(id)
    const status = String(bord?.status ?? m.status ?? 'scheduled')
    const arr = perBeker.get(String(m.bekerCode)) ?? []
    arr.push({
      id,
      ronde: String(m.bekerRonde),
      thuisId,
      uitId,
      status,
      score: bord && (status === 'live' || status === 'finished') ? { thuis: bord.score.home, uit: bord.score.away } : null,
      datum: m.date ? String(m.date) : null,
      zonderVoorgift: m.autoImported !== true,
    })
    perBeker.set(String(m.bekerCode), arr)
  }
  return perBeker
}

function bomen(payload: Payload, codes: string[]) {
  const bestand = SEIZOENEN[0]
  return Promise.all([laadPloegIndex(payload), echteWedstrijden(payload, bestand.seizoen, codes)]).then(([perNaam, echte]) =>
    codes
      .filter((c) => bestand.bekers[c])
      .map((code) => ({
        code,
        boom: leidBoomAf(bestand.bekers[code], echte.get(code) ?? [], (p) => zoekPloegVoorBeker(perNaam, p.naam, p.code, code)),
      })),
  )
}

export async function laadBekerBoom(payload: Payload, code: string): Promise<BekerBoomPagina | null> {
  const def = bekerDef(code)
  if (!def || !SEIZOENEN[0].bekers[code]) return null
  const [{ boom }] = await bomen(payload, [code])
  const namen = boom.rondes.flatMap((r) => r.vakken.flatMap((v) => [v.thuis?.naam, v.uit?.naam])).filter((n): n is string => !!n)
  const perClub = await buildClubLogoLookup(payload, namen.map(clubNaam)).catch(() => ({}) as Record<string, ClubLogoMeta>)
  const logos: Record<string, ClubLogoMeta> = {}
  for (const n of namen) if (perClub[clubNaam(n)]) logos[n] = perClub[clubNaam(n)]
  return { code, naam: def.naam, seizoen: SEIZOENEN[0].seizoen, boom, logos }
}

export async function laadBekerOverzicht(payload: Payload): Promise<BekerOverzichtRij[]> {
  const codes = BEKERS.map((b) => b.code)
  const lijst = await bomen(payload, codes)
  return lijst.map(({ code, boom }) => {
    const vakken = boom.rondes.flatMap((r) => r.vakken)
    const open = vakken.filter((v) => v.status === 'te_spelen' || v.status === 'live' || v.status === 'wacht')
    const volgende = vakken
      .filter((v) => v.status === 'te_spelen' && v.thuis && v.uit)
      .sort((a, b) => String(a.datum ?? '9999').localeCompare(String(b.datum ?? '9999')))[0]
    return {
      code,
      naam: bekerDef(code)?.naam ?? code,
      huidigeRonde: open[0]?.ronde ?? null,
      live: vakken.filter((v) => v.status === 'live').length,
      kampioen: boom.kampioen?.naam ?? null,
      volgende: volgende ? { thuis: volgende.thuis!.naam, uit: volgende.uit!.naam, datum: volgende.datum } : null,
    }
  })
}
