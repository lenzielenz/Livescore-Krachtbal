import type { Payload } from 'payload'

import { competitionWhere } from './analyse-access'
import { BEKER_REEKS, bekerDef, bekerLabel } from './beker'
import type { BekerRij } from './beker-import'
import { withLock } from './async-mutex'
import { brusselsWallUtc } from './datetime'
import { withDbLock } from './db-lock'
import { dedupeKey } from './dedupe'
import { buildFixedSimpleScore, readSimpleScore } from './simple-score'

// De gelezen loting (beker-import.ts) op onze kalender zetten.
//
// Elke bekerwedstrijd is uniek door (beker, ronde, thuisploeg, uitploeg). Staat ze er al, dan
// werken we enkel datum/uur bij zolang ze nog niet begonnen is; staat ze er niet, dan maken we ze
// aan. Zo kan dit gerust elk uur draaien: een nieuwe ronde die de federatie na de loting invult,
// verschijnt vanzelf, en een verplaatste wedstrijd schuift mee.
//
// Net als bij de uitslagen-sync (uitslagen-toepassen.ts) maken we GEEN ploegen aan: een ploeg die
// we niet terugvinden komt in het rapport. En een wedstrijd die wij zelf aantekenden (worpen of een
// ingediend wedstrijdblad) krijgt nooit een uitslag van de webpagina over zich heen.

export interface BekerRapport {
  gelezen: number
  aangemaakt: number
  /** Bestond al, datum/uur aangepast (verplaatst door de federatie). */
  verplaatst: number
  ongewijzigd: number
  /** Uitslag (bv. forfait) van de federatie overgenomen. */
  uitslagen: number
  zelfAangetekend: string[]
  /** Ploeg niet gevonden — wedstrijd niet aangemaakt. */
  onbekend: string[]
  voorbeelden: string[]
  fouten: string[]
}

// Federatie-reekscode achter de ploegnaam → onze reeks(en). Regionaal heeft bij ons poules A/B/C.
const CODE_REEKSEN: Record<string, string[]> = {
  '1NH': ['1NAH'],
  '1NHB': ['1NAHB'],
  '1ND': ['1NAD'],
  '2NH': ['2NAH'],
  '2NHB': ['2NAHB'],
  LH: ['LH'],
  LD: ['LD'],
  REGH: ['RHA', 'RHB', 'RHC'],
  REGD: ['RDA', 'RDB'],
}

type Ploeg = { id: number; reeks: string }

const rel = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

/**
 * Zoekt de ploeg bij een naam zoals de bekerpagina ze schrijft ("Krachtbal Torhout A", "KBC Heist").
 * Eerst exact in de kandidaat-reeksen; dan "Torhout A" als de ploeg "Torhout" in een A-reeks
 * (U14JA); dan de naam zonder A/B als die in de kandidaat-reeksen eenduidig is ("t Botterken
 * Baasrode A" in 1NH heet bij ons gewoon "t Botterken Baasrode").
 */
export function zoekBekerPloeg(perNaam: Map<string, Ploeg[]>, naam: string, kandidaten: string[]): number | null {
  const inKand = (lijst: Ploeg[] | undefined) => (lijst ?? []).filter((p) => kandidaten.includes(p.reeks)).sort((a, b) => a.id - b.id)
  const exact = inKand(perNaam.get(dedupeKey(naam)))
  if (exact.length) return exact[0].id
  const suffix = /\s([AB])$/i.exec(naam.trim())?.[1]?.toUpperCase()
  if (!suffix) return null
  const kaal = inKand(perNaam.get(dedupeKey(naam.trim().slice(0, -1))))
  const metLetter = kaal.filter((p) => p.reeks.endsWith(suffix) && JEUGD_AB.test(p.reeks))
  if (metLetter.length) return metLetter[0].id
  // Eén kandidaat zonder letter mag ("Baasrode A" = onze "Baasrode"), maar NIET als die in de
  // tegenovergestelde jeugdreeks speelt: "Torhout B" is nooit de ploeg uit U14JA.
  if (kaal.length === 1 && !JEUGD_AB.test(kaal[0].reeks)) return kaal[0].id
  return null
}

/** Jeugdreeks met een A/B-poule: U12A, U14JB, U16MA, … */
const JEUGD_AB = /^U\d+[A-Z]*[AB]$/

/** Alle competitieploegen, per genormaliseerde naam — de basis om bekernamen te koppelen. */
export async function laadPloegIndex(payload: Payload): Promise<Map<string, Ploeg[]>> {
  const teamsRes = await payload
    .find({ collection: 'teams', where: competitionWhere(), depth: 0, limit: 5000, overrideAccess: true })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  const perNaam = new Map<string, Ploeg[]>()
  for (const t of teamsRes.docs) {
    const key = dedupeKey(String((t as { name?: unknown }).name ?? ''))
    if (!key) continue
    const arr = perNaam.get(key) ?? []
    arr.push({ id: (t as { id: number }).id, reeks: String((t as { reeks?: unknown }).reeks ?? '') })
    perNaam.set(key, arr)
  }
  return perNaam
}

/** De ploeg bij een bekernaam + reekscode ("KBC Heist", "2NH") binnen een beker (BHH, BU12, …). */
export function zoekPloegVoorBeker(perNaam: Map<string, Ploeg[]>, naam: string, code: string | null, bekerCode: string): number | null {
  const def = bekerDef(bekerCode)
  if (!def) return null
  return zoekBekerPloeg(perNaam, naam, (code && CODE_REEKSEN[code]) || def.ploegReeksen)
}

function aftrap(rij: BekerRij): Date {
  const [y, m, d] = rij.datum.split('-').map(Number)
  // Zonder uur zetten we de middag: dan valt de wedstrijd zeker op de juiste dag.
  const [hh, mm] = (rij.uur ?? '12:00').split(':').map(Number)
  return brusselsWallUtc(y, m, d, hh, mm)
}

/**
 * Een import die schrijft, loopt nooit twee keer tegelijk: anders vinden de automatische sync en een
 * klik op "Overnemen" allebei geen wedstrijd en maken ze ze allebei aan. Een in-process slot plus een
 * Postgres advisory lock (meerdere instances); een voorbeeld (geen commit) hoeft niet te wachten.
 */
export async function pasBekerToe(payload: Payload, rijen: BekerRij[], opties: { commit?: boolean } = {}): Promise<BekerRapport> {
  if (opties.commit !== true) return pasBekerToeOnveilig(payload, rijen, opties)
  return withLock('beker-import', () => withDbLock(payload, 'bekerImport', 1, () => pasBekerToeOnveilig(payload, rijen, opties)))
}

async function pasBekerToeOnveilig(payload: Payload, rijen: BekerRij[], opties: { commit?: boolean }): Promise<BekerRapport> {
  const commit = opties.commit === true
  const rapport: BekerRapport = {
    gelezen: rijen.length,
    aangemaakt: 0,
    verplaatst: 0,
    ongewijzigd: 0,
    uitslagen: 0,
    zelfAangetekend: [],
    onbekend: [],
    voorbeelden: [],
    fouten: [],
  }
  if (!rijen.length) return rapport

  const perNaam = await laadPloegIndex(payload)

  // Onze bestaande bekerwedstrijden vanaf een maand vóór de vroegste loting (ruim dit seizoen).
  const vroegste = rijen.map((r) => r.datum).sort()[0]
  const vanaf = new Date(new Date(`${vroegste}T00:00:00Z`).getTime() - 31 * 864e5).toISOString()
  const bestaandRes = await payload
    .find({
      collection: 'matches',
      where: { and: [{ reeks: { equals: BEKER_REEKS } }, { date: { greater_than_equal: vanaf } }] },
      depth: 0,
      limit: 2000,
      overrideAccess: true,
    })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  type Bestaand = { id: number; date: string; status: string; simpleScore: unknown }
  const bestaand = new Map<string, Bestaand>()
  for (const m of bestaandRes.docs) {
    const mm = m as { id: number; bekerCode?: string; bekerRonde?: string; homeTeam?: unknown; awayTeam?: unknown; date?: string; status?: string; simpleScore?: unknown }
    const key = `${mm.bekerCode}|${mm.bekerRonde}|${rel(mm.homeTeam)}|${rel(mm.awayTeam)}`
    bestaand.set(key, { id: mm.id, date: String(mm.date ?? ''), status: String(mm.status ?? ''), simpleScore: mm.simpleScore })
  }

  // Eigen registratie (worpen / ingediend wedstrijdblad) → nooit een uitslag van de webpagina.
  const ids = [...bestaand.values()].map((b) => b.id)
  const eigen = new Set<number>()
  if (ids.length) {
    const worpen = await payload
      .find({ collection: 'throws', where: { match: { in: ids } }, depth: 0, pagination: false, select: { match: true }, overrideAccess: true })
      .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    for (const t of worpen.docs) {
      const mid = rel((t as { match?: unknown }).match)
      if (mid != null) eigen.add(mid)
    }
    const bladen = await payload
      .find({ collection: 'matchsheets', where: { match: { in: ids } }, depth: 0, limit: 2000, overrideAccess: true })
      .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    for (const s of bladen.docs) {
      if (String((s as { status?: unknown }).status ?? 'concept') === 'concept') continue
      const mid = rel((s as { match?: unknown }).match)
      if (mid != null) eigen.add(mid)
    }
  }

  for (const rij of rijen) {
    const def = bekerDef(rij.bekerCode)
    if (!def) continue
    const label = bekerLabel({ bekerCode: rij.bekerCode, bekerRonde: rij.ronde })
    const omschrijving = `${rij.datum} ${rij.uur ?? '??:??'} · ${label} · ${rij.thuis}${rij.thuisCode ? ` (${rij.thuisCode})` : ''} – ${rij.uit}${rij.uitCode ? ` (${rij.uitCode})` : ''}`
    const thuisId = zoekPloegVoorBeker(perNaam, rij.thuis, rij.thuisCode, rij.bekerCode)
    const uitId = zoekPloegVoorBeker(perNaam, rij.uit, rij.uitCode, rij.bekerCode)
    if (thuisId == null || uitId == null) {
      const wie = [thuisId == null ? rij.thuis : null, uitId == null ? rij.uit : null].filter(Boolean).join(' en ')
      if (rapport.onbekend.length < 80) rapport.onbekend.push(`${omschrijving} — niet gevonden: ${wie}`)
      continue
    }

    const datum = aftrap(rij).toISOString()
    const key = `${rij.bekerCode}|${rij.ronde}|${thuisId}|${uitId}`
    let wedstrijd = bestaand.get(key)

    try {
      if (!wedstrijd) {
        rapport.aangemaakt++
        if (rapport.voorbeelden.length < 15) rapport.voorbeelden.push(omschrijving)
        if (commit) {
          const doc = await payload.create({
            collection: 'matches',
            data: {
              reeks: BEKER_REEKS,
              bekerCode: rij.bekerCode as never,
              bekerRonde: rij.ronde,
              category: def.categorie,
              homeTeam: thuisId,
              awayTeam: uitId,
              date: datum,
              status: 'scheduled',
              goalAreaDepth: 10,
            },
            overrideAccess: true,
          })
          wedstrijd = { id: doc.id, date: datum, status: 'scheduled', simpleScore: null }
          bestaand.set(key, wedstrijd)
        }
      } else if (wedstrijd.status === 'scheduled' && new Date(wedstrijd.date).getTime() !== new Date(datum).getTime()) {
        rapport.verplaatst++
        if (rapport.voorbeelden.length < 15) rapport.voorbeelden.push(`${omschrijving} (verplaatst)`)
        if (commit) await payload.update({ collection: 'matches', id: wedstrijd.id, data: { date: datum }, overrideAccess: true })
      } else if (!rij.score) {
        rapport.ongewijzigd++
      }

      // Uitslag van de federatie (meestal een forfait vooraf, of een eindstand achteraf).
      if (rij.score && wedstrijd) {
        if (eigen.has(wedstrijd.id)) {
          if (rapport.zelfAangetekend.length < 40) rapport.zelfAangetekend.push(omschrijving)
          continue
        }
        const huidig = readSimpleScore({ simpleScore: wedstrijd.simpleScore })
        const t = huidig.goals.filter((g) => g.side === 'home').reduce((n, g) => n + g.points, 0)
        const u = huidig.goals.filter((g) => g.side === 'away').reduce((n, g) => n + g.points, 0)
        if (wedstrijd.status === 'finished' && huidig.goals.length && t === rij.score.thuis && u === rij.score.uit) {
          rapport.ongewijzigd++
          continue
        }
        rapport.uitslagen++
        if (rapport.voorbeelden.length < 15) rapport.voorbeelden.push(`${omschrijving} → ${rij.score.thuis}–${rij.score.uit}`)
        if (commit) {
          await payload.update({
            collection: 'matches',
            id: wedstrijd.id,
            data: {
              status: 'finished',
              simpleScore: buildFixedSimpleScore(rij.score.thuis, rij.score.uit) as unknown as Record<string, unknown>,
              autoImported: true,
            },
            overrideAccess: true,
          })
        }
      } else if (rij.score && !commit) {
        // Voorbeeld van een nieuwe wedstrijd mét uitslag: bij het overnemen komt die er meteen bij.
        rapport.uitslagen++
      }
    } catch (e) {
      if (rapport.fouten.length < 10) rapport.fouten.push(`${omschrijving}: ${(e as Error).message}`)
    }
  }

  return rapport
}
