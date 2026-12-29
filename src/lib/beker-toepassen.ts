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
// Een ploeg die we nergens terugvinden, bestaat bij ons niet (de club speelt geen competitie in
// livescore): die maken we aan als bekerploeg (reeks 'beker', zie maakBekerPloeg) en ze staat in
// het rapport. En een wedstrijd die wij zelf aantekenden (worpen of een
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
  /** Ploegen die we voor de beker aanmaakten (bestonden niet in livescore). */
  nieuwePloegen: string[]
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
  // Regionaal Limburg: in de boom-PDF van de federatie staan die ploegen gewoon als REGH.
  RRL: ['RHA', 'RHB', 'RHC'],
}

type Ploeg = { id: number; reeks: string; naam: string }

const rel = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

/** Jeugdreeks met een A/B-poule: U12A, U14JB, U16MA, … */
const JEUGD_AB = /^U\d+[A-Z]*[AB]$/

const letterVan = (naam: string): 'A' | 'B' | null => (/\s([AB])$/i.exec(naam.trim())?.[1]?.toUpperCase() as 'A' | 'B' | undefined) ?? null

/** Club zonder ploegletter: "KBC St. Michiels A" en "KBC Sint-Michiels" → dezelfde sleutel. */
export function clubSleutel(naam: string): string {
  return dedupeKey(naam.trim().replace(/\s+[AB]$/i, ''))
}

/**
 * Club zonder de gangbare clubafkorting vooraan: "Krachtbal Torhout", "KB Torhout" en "Torhout"
 * komen alle drie uit op "torhout". Enkel als laatste redmiddel, en alleen als dat één club geeft.
 */
export function kernSleutel(naam: string): string {
  const zonderLetter = naam.trim().replace(/\s+[AB]$/i, '')
  return dedupeKey(zonderLetter.replace(/^(krachtbalclub|krachtbal|kbc|kbk|krb|kb|kc|ho|ksvv|wwr|pj|vkb)\s+/i, ''))
}

/**
 * Zoekt de ploeg bij een naam zoals de federatie ze schrijft ("KBC St. Michiels", "Krachtbal
 * Torhout A") binnen de reeksen die bij haar reekscode horen.
 *
 * De reekscode beslist: een club heeft per reeks één ploeg in de beker, dus "KBC St. Michiels (2NH)"
 * is de 2NH-ploeg van St. Michiels, ook al heet die bij ons "KBC St. Michiels A". Afkortingen
 * (Sint/St., KBC/Krachtbal/…) vallen weg in de sleutel. Een A/B achter de naam stuurt de keuze
 * wanneer een club er meer heeft: de ploeg met die letter, of anders de poule met die letter
 * (RHA, U14JB). Nooit de ploeg met de ANDERE letter, en in de jeugd nooit de andere A/B-reeks.
 */
export function zoekBekerPloeg(perNaam: Map<string, Ploeg[]>, naam: string, kandidaten: string[]): number | null {
  const letter = letterVan(naam)
  const alle = [...perNaam.values()].flat().filter((p) => kandidaten.includes(p.reeks))
  const geldig = (p: Ploeg) => {
    if (dedupeKey(p.naam) === dedupeKey(naam)) return true // exact dezelfde naam is altijd goed
    const eigen = letterVan(p.naam)
    if (letter && eigen && eigen !== letter) return false
    if (letter && JEUGD_AB.test(p.reeks) && !p.reeks.endsWith(letter)) return false
    return true
  }
  const rang = (p: Ploeg) => {
    const eigen = letterVan(p.naam)
    return [
      dedupeKey(p.naam) === dedupeKey(naam) ? 0 : 1, // exacte naam
      letter ? (eigen === letter ? 0 : p.reeks.endsWith(letter) ? 1 : 2) : eigen ? 1 : 0, // letter
      kandidaten.indexOf(p.reeks), // hoofdreeks vóór poule B
      eigen === 'B' ? 1 : 0, // anders A vóór B
      p.id,
    ]
  }
  const beste = (lijst: Ploeg[]) =>
    lijst
      .filter(geldig)
      .sort((a, b) => {
        const ra = rang(a)
        const rb = rang(b)
        for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i]
        return 0
      })[0]?.id ?? null

  const club = alle.filter((p) => clubSleutel(p.naam) === clubSleutel(naam))
  if (club.length) return beste(club)
  // Laatste redmiddel: zonder clubafkorting, maar enkel als dat precies één club oplevert.
  const kern = alle.filter((p) => kernSleutel(p.naam) === kernSleutel(naam))
  if (kern.length && new Set(kern.map((p) => clubSleutel(p.naam))).size === 1) return beste(kern)
  return null
}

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
    const reeks = String((t as { reeks?: unknown }).reeks ?? '')
    // Een bekerploeg (reeks 'beker', zie maakBekerPloeg) telt enkel binnen haar categorie.
    const r = reeks === BEKER_REEKS ? bekerPloegReeks(String((t as { category?: unknown }).category ?? '')) : reeks
    arr.push({ id: (t as { id: number }).id, reeks: r, naam: String((t as { name?: unknown }).name ?? '') })
    perNaam.set(key, arr)
  }
  return perNaam
}

/** De ploeg bij een bekernaam + reekscode ("KBC Heist", "2NH") binnen een beker (BHH, BU12, …). */
export function zoekPloegVoorBeker(perNaam: Map<string, Ploeg[]>, naam: string, code: string | null, bekerCode: string): number | null {
  const def = bekerDef(bekerCode)
  if (!def) return null
  // Als laatste: een bekerploeg die de import zelf aanmaakte (de club speelt geen competitie bij ons).
  return zoekBekerPloeg(perNaam, naam, [...((code && CODE_REEKSEN[code]) || def.ploegReeksen), bekerPloegReeks(def.categorie)])
}

/** Sleutel waaronder een bekerploeg in de index staat: 'beker' + haar categorie. */
const bekerPloegReeks = (categorie: string) => `${BEKER_REEKS}:${categorie}`

/**
 * Een ploeg die de beker speelt maar bij ons geen competitie (Limburgse clubs, een jeugdploeg die
 * enkel beker speelt …). We maken ze aan in de reeks 'beker' — zo verschijnt ze in geen enkele
 * rangschikking — onder de bestaande club (of een nieuwe club met die naam).
 */
async function maakBekerPloeg(payload: Payload, perNaam: Map<string, Ploeg[]>, naam: string, bekerCode: string): Promise<number> {
  const def = bekerDef(bekerCode)!
  const clubNaam = naam.trim().replace(/\s+[AB]$/i, '')
  const clubs = await payload.find({ collection: 'clubs', depth: 0, limit: 2000, overrideAccess: true, select: { name: true } })
  let clubId = (clubs.docs as { id: number; name?: string }[]).find((c) => clubSleutel(c.name ?? '') === clubSleutel(clubNaam))?.id
  if (clubId == null) {
    const club = await payload.create({ collection: 'clubs', data: { name: clubNaam }, overrideAccess: true })
    clubId = club.id as number
  }
  const team = await payload.create({
    collection: 'teams',
    data: { name: naam.trim(), club: clubId, reeks: BEKER_REEKS as never, category: def.categorie as never },
    overrideAccess: true,
  })
  const key = dedupeKey(naam)
  perNaam.set(key, [...(perNaam.get(key) ?? []), { id: team.id as number, reeks: bekerPloegReeks(def.categorie), naam: naam.trim() }])
  return team.id as number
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
    nieuwePloegen: [],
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
  // Tweede sleutel op CLUB i.p.v. ploeg: heeft een club twee gelijknamige ploegen (bv. "KBK
  // Ichtegem" in U16MA én U16MB) en kiest de koppeling later de andere, dan is het toch dezelfde
  // bekerwedstrijd — niet nog eens aanmaken.
  const naamVan = new Map<number, string>()
  for (const lijst of perNaam.values()) for (const p of lijst) naamVan.set(p.id, p.naam)
  const clubKey = (code: unknown, ronde: unknown, thuis: number | null, uit: number | null) => {
    const t = thuis != null ? naamVan.get(thuis) : undefined
    const u = uit != null ? naamVan.get(uit) : undefined
    return t && u ? `${code}|${ronde}|${clubSleutel(t)}|${clubSleutel(u)}` : null
  }
  const perClub = new Map<string, Bestaand>()
  for (const m of bestaandRes.docs) {
    const mm = m as { id: number; bekerCode?: string; bekerRonde?: string; homeTeam?: unknown; awayTeam?: unknown; date?: string; status?: string; simpleScore?: unknown }
    const key = `${mm.bekerCode}|${mm.bekerRonde}|${rel(mm.homeTeam)}|${rel(mm.awayTeam)}`
    const b = { id: mm.id, date: String(mm.date ?? ''), status: String(mm.status ?? ''), simpleScore: mm.simpleScore }
    bestaand.set(key, b)
    const ck = clubKey(mm.bekerCode, mm.bekerRonde, rel(mm.homeTeam), rel(mm.awayTeam))
    if (ck && !perClub.has(ck)) perClub.set(ck, b)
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
    let thuisId = zoekPloegVoorBeker(perNaam, rij.thuis, rij.thuisCode, rij.bekerCode)
    let uitId = zoekPloegVoorBeker(perNaam, rij.uit, rij.uitCode, rij.bekerCode)
    if (thuisId == null || uitId == null) {
      const ontbrekend = [thuisId == null ? rij.thuis : null, uitId == null ? rij.uit : null].filter((x): x is string => !!x)
      for (const n of ontbrekend) {
        const lbl = `${n} (${def.naam})`
        if (!rapport.nieuwePloegen.includes(lbl)) rapport.nieuwePloegen.push(lbl)
      }
      if (!commit) {
        // Voorbeeld: de wedstrijd komt er bij het overnemen bij, samen met de nieuwe ploeg(en).
        rapport.aangemaakt++
        if (rapport.voorbeelden.length < 15) rapport.voorbeelden.push(`${omschrijving} (nieuwe ploeg: ${ontbrekend.join(', ')})`)
        continue
      }
      try {
        if (thuisId == null) thuisId = await maakBekerPloeg(payload, perNaam, rij.thuis, rij.bekerCode)
        if (uitId == null) uitId = await maakBekerPloeg(payload, perNaam, rij.uit, rij.bekerCode)
      } catch (e) {
        if (rapport.onbekend.length < 80) rapport.onbekend.push(`${omschrijving} — ploeg aanmaken mislukt: ${(e as Error).message}`)
        continue
      }
    }

    const datum = aftrap(rij).toISOString()
    const key = `${rij.bekerCode}|${rij.ronde}|${thuisId}|${uitId}`
    let wedstrijd = bestaand.get(key) ?? perClub.get(clubKey(rij.bekerCode, rij.ronde, thuisId, uitId) ?? '')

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
