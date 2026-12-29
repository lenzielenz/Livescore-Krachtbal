import type { Payload } from 'payload'

import { isFederationLevel } from './access'
import { competitionWhere } from './analyse-access'
import type { AuthedUser } from './api-auth'
import { dateStrBE, formatDateTimeBE } from './datetime'
import { withDbLock } from './db-lock'
import { clubStaf, federatieAccounts, meld, meldEenmalig, relId } from './meldingen'
import { buildReeksStandings, seizoenWhere, standingsUitWedstrijden } from './reeks-standings'
import { COMPETITIE_REEKSEN, reeksCategorie, reeksNaam, type Reeks } from './reeksen'
import { isHoger, type Keuzes, mogelijkeReeksen, seizoenSlot, type SlotPloeg, type SlotReeks, type SlotVoorstel, slotBezwaren, STRAF_WEIGEREN, TEST_VOORAF_DAGEN } from './seizoen'
import { nextSeason, seasonFromDate } from './seasons'
import { huidigSeizoen } from './uitlening'

// Het seizoen afsluiten (/beheer/seizoen), op de databank. In twee stappen, want na de laatste
// competitiewedstrijd komen de bekerfinales nog, en die tellen met de reeks van dít seizoen:
//
//   1. Eindstand vastleggen — kampioenen, stijgers en dalers staan vast, komen op de erelijst en bij elke
//      club in de bel. De inschrijving voor het nieuwe seizoen vertrekt van de nieuwe reeks.
//   2. Doorschuiven — elke ploeg krijgt haar nieuwe reeks. Vanzelf op 1 juli (dagelijkse ronde), of
//      vroeger met de knop als er niets meer te spelen is.

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const DAG = 86_400_000

export type Besluit = { kampioen: Record<string, number>; van: Record<string, string>; naar: Record<string, string>; weigert: number[] }
type SeizoenDoc = { id: number; keuzes: Keuzes; besluit: Besluit | null; vastgelegdOp: string | null; doorgeschovenOp: string | null }

async function docVan(payload: Payload, seizoen: string): Promise<SeizoenDoc | null> {
  const res = await payload.find({ collection: 'seizoenen', where: { seizoen: { equals: seizoen } }, depth: 0, limit: 1, overrideAccess: true })
  const d = res.docs[0]
  return d ? { id: Number(d.id), keuzes: (d.keuzes as Keuzes | null) ?? {}, besluit: (d.besluit as Besluit | null) ?? null, vastgelegdOp: d.vastgelegdOp ?? null, doorgeschovenOp: d.doorgeschovenOp ?? null } : null
}
async function bewaar(payload: Payload, seizoen: string, data: Record<string, unknown>): Promise<void> {
  const d = await docVan(payload, seizoen)
  if (d) await payload.update({ collection: 'seizoenen', id: d.id, data, overrideAccess: true })
  else await payload.create({ collection: 'seizoenen', data: { seizoen, ...data }, overrideAccess: true })
}

export type TestMatch = { id: number; reeks: string; thuis: number; uit: number; datum: string; plaats: string | null; klaar: boolean }
export type SeizoenBeeld = {
  seizoen: string
  volgend: string
  reeksen: SlotVoorstel[]
  testen: TestMatch[]
  /** Naam van elke ploeg die in beeld komt. */
  namen: Record<number, string>
  weigert: number[]
  gespeeld: number
  totaal: number
  vastgelegdOp: string | null
  doorgeschovenOp: string | null
}

/** Het hele beeld van één seizoen: per reeks de stand, wie stijgt en zakt, en wat er nog ontbreekt. */
export async function seizoenBeeld(payload: Payload, seizoen: string): Promise<SeizoenBeeld> {
  const [doc, gespeeldIn, testRes] = await Promise.all([
    docVan(payload, seizoen),
    payload.findDistinct({ collection: 'matches', field: 'reeks', where: { and: [seizoenWhere(seizoen), competitionWhere(), { isDemo: { not_equals: true } }] }, limit: 100, overrideAccess: true }),
    payload.find({ collection: 'matches', where: { and: [{ testVoor: { exists: true } }, { seizoen: { equals: seizoen } }] }, depth: 0, limit: 100, sort: 'date', overrideAccess: true }),
  ])
  const inGebruik = new Set(gespeeldIn.values.map((v) => String(v.reeks ?? '')))
  const codes = COMPETITIE_REEKSEN.map((r) => r.value).filter((r) => inGebruik.has(r))
  const testDocs = testRes.docs.filter((m) => m.testVoor)
  const { standingsMatches } = await standingsUitWedstrijden(payload, testDocs.filter((m) => m.status === 'finished') as unknown as Record<string, unknown>[], [])
  const reeksVan = (a: number, b: number) => testDocs.find((m) => relId(m.homeTeam) === a && relId(m.awayTeam) === b)?.testVoor

  const standen = await Promise.all(codes.map(async (reeks) => ({ reeks, ...(await buildReeksStandings(payload, reeks, seizoen)) })))
  const slot: SlotReeks[] = standen.map((s) => ({
    reeks: s.reeks,
    stand: s.standings,
    open: s.clinchCtx.fixtures.length,
    testen: standingsMatches.filter((m) => reeksVan(m.homeId, m.awayId) === s.reeks),
  }))
  const ids = [...new Set(slot.flatMap((r) => r.stand.map((x) => x.teamId)))]
  const teams = ids.length ? await payload.find({ collection: 'teams', where: { id: { in: ids } }, depth: 0, limit: ids.length, pagination: false, overrideAccess: true }) : { docs: [] }
  const ploegen = new Map<number, SlotPloeg>(teams.docs.map((t) => [Number(t.id), { teamId: Number(t.id), naam: String(t.name), clubId: relId(t.club) }]))
  // Vastgelegd = zoals toen beslist, ook als er daarna nog iets aan een ploeg veranderde.
  const keuzes: Keuzes = doc?.besluit ? { kampioen: doc.besluit.kampioen, naar: doc.besluit.naar, weigert: doc.besluit.weigert } : (doc?.keuzes ?? {})
  const reeksen = seizoenSlot(slot, ploegen, keuzes)
  const open = slot.reduce((n, r) => n + r.open, 0)
  const gespeeld = standen.reduce((n, s) => n + s.clinchCtx.results.length, 0)
  return {
    seizoen,
    volgend: nextSeason(seizoen),
    reeksen,
    testen: testDocs.map((m) => ({ id: Number(m.id), reeks: String(m.testVoor), thuis: relId(m.homeTeam)!, uit: relId(m.awayTeam)!, datum: String(m.date), plaats: m.plaats ?? null, klaar: m.status === 'finished' })),
    namen: Object.fromEntries([...ploegen].map(([id, p]) => [id, p.naam])),
    weigert: keuzes.weigert ?? [],
    gespeeld,
    totaal: gespeeld + open,
    vastgelegdOp: doc?.vastgelegdOp ?? null,
    doorgeschovenOp: doc?.doorgeschovenOp ?? null,
  }
}

/** Welk seizoen toont het scherm: het lopende, of het vorige zolang dat niet doorgeschoven is. */
export async function seizoenInBeeld(payload: Payload, nu: Date = new Date()): Promise<string> {
  const lopend = seasonFromDate(nu)
  const start = Number(lopend.slice(0, 4))
  const vorig = `${start - 1}-${start}`
  const d = await docVan(payload, vorig)
  if (d?.vastgelegdOp && !d.doorgeschovenOp) return vorig
  const n = await payload.count({ collection: 'matches', where: { and: [seizoenWhere(lopend), competitionWhere()] }, overrideAccess: true })
  return n.totalDocs ? lopend : vorig
}

export type SeizoenActie =
  | { actie: 'kampioen'; reeks: string; ploeg: number | null }
  | { actie: 'naar'; ploeg: number; reeks: string | null }
  | { actie: 'weigert'; ploeg: number; aan: boolean }
  | { actie: 'test'; reeks: string; thuis: number; uit: number; datum: string; plaats?: string }
  | { actie: 'test-weg'; id: number }
  | { actie: 'vastleggen' }
  | { actie: 'heropenen' }
  | { actie: 'doorschuiven' }

export async function seizoenActie(payload: Payload, me: AuthedUser | null, seizoen: string, a: SeizoenActie, nu: Date = new Date()): Promise<{ ok: true; beeld: SeizoenBeeld } | Fout> {
  if (!me || !isFederationLevel(me)) return fout(403, 'Enkel de federatie.')
  if (!/^\d{4}-\d{4}$/.test(seizoen)) return fout(400, 'Onbekend seizoen.')
  return withDbLock(payload, 'seizoen', Number(seizoen.slice(0, 4)), async () => {
    const r = await voerUit(payload, me, seizoen, a, nu)
    return r ?? { ok: true as const, beeld: await seizoenBeeld(payload, seizoen) }
  })
}

async function voerUit(payload: Payload, me: AuthedUser, seizoen: string, a: SeizoenActie, nu: Date): Promise<Fout | null> {
  const doc = await docVan(payload, seizoen)
  if (a.actie === 'doorschuiven') {
    if (!doc?.vastgelegdOp) return fout(409, 'Leg eerst de eindstand vast.')
    if (doc.doorgeschovenOp) return fout(409, 'De ploegen zijn al doorgeschoven.')
    const open = await payload.count({ collection: 'matches', where: { and: [seizoenWhere(seizoen), competitionWhere(), { status: { not_equals: 'finished' } }, { isDemo: { not_equals: true } }, { afgelast: { not_equals: true } }] }, overrideAccess: true })
    if (open.totalDocs) return fout(409, `Er ${open.totalDocs === 1 ? 'is nog 1 wedstrijd' : `zijn nog ${open.totalDocs} wedstrijden`} te spelen (ook beker). Op 1 juli gaat het vanzelf.`)
    await doorschuiven(payload, doc, nu)
    return null
  }
  if (a.actie === 'heropenen') {
    if (!doc?.vastgelegdOp) return fout(409, 'De eindstand is niet vastgelegd.')
    const volgend = nextSeason(seizoen)
    const gestart = await payload.count({ collection: 'matches', where: { and: [seizoenWhere(volgend), competitionWhere(), { status: { not_equals: 'scheduled' } }] }, overrideAccess: true })
    if (gestart.totalDocs) return fout(409, `In ${volgend} is al gespeeld: heropenen kan niet meer.`)
    if (doc.doorgeschovenOp && doc.besluit) await zetReeksen(payload, doc.besluit.naar, doc.besluit.van)
    await payload.update({ collection: 'seizoenen', id: doc.id, data: { keuzes: doc.besluit ? { ...doc.keuzes, weigert: doc.besluit.weigert } : doc.keuzes, besluit: null, vastgelegdOp: null, doorgeschovenOp: null }, overrideAccess: true })
    await bewaar(payload, volgend, { strafpunten: null })
    return null
  }
  if (doc?.vastgelegdOp) return fout(409, 'De eindstand is vastgelegd. Heropen ze eerst.')
  const keuzes: Keuzes = doc?.keuzes ?? {}

  if (a.actie === 'kampioen' || a.actie === 'naar' || a.actie === 'weigert') {
    const k: Keuzes = { kampioen: { ...keuzes.kampioen }, naar: { ...keuzes.naar }, weigert: [...(keuzes.weigert ?? [])] }
    if (a.actie === 'kampioen') {
      if (a.ploeg == null) delete k.kampioen![a.reeks]
      else k.kampioen![a.reeks] = Number(a.ploeg)
    } else if (a.actie === 'naar') {
      if (a.reeks == null) delete k.naar![String(a.ploeg)]
      else {
        const beeld = await seizoenBeeld(payload, seizoen)
        const nu_ = beeld.reeksen.find((r) => r.rijen.some((x) => x.teamId === Number(a.ploeg)))
        if (!nu_ || !mogelijkeReeksen(nu_.reeks).includes(a.reeks)) return fout(400, 'Die reeks past niet bij deze ploeg.')
        k.naar![String(a.ploeg)] = a.reeks
      }
    } else {
      k.weigert = k.weigert!.filter((x) => x !== Number(a.ploeg))
      if (a.aan) k.weigert.push(Number(a.ploeg))
      delete k.naar![String(a.ploeg)]
    }
    await bewaar(payload, seizoen, { keuzes: k })
    return null
  }

  if (a.actie === 'test') return testPlannen(payload, seizoen, a, nu)
  if (a.actie === 'test-weg') {
    const m = await payload.findByID({ collection: 'matches', id: Number(a.id), depth: 0, overrideAccess: true }).catch(() => null)
    if (!m?.testVoor || m.seizoen !== seizoen) return fout(404, 'Testwedstrijd niet gevonden.')
    if (m.status !== 'scheduled') return fout(409, 'Deze testwedstrijd is al begonnen.')
    await payload.delete({ collection: 'matches', id: Number(m.id), overrideAccess: true })
    await meld(payload, await stafVan(payload, [relId(m.homeTeam), relId(m.awayTeam)]), { titel: '❌ Testwedstrijd geschrapt', tekst: String(m.title ?? ''), url: '/live' })
    return null
  }
  if (a.actie === 'vastleggen') return vastleggen(payload, me, seizoen, keuzes, nu)
  return fout(400, 'Onbekende actie.')
}

async function stafVan(payload: Payload, teamIds: (number | null)[]): Promise<number[]> {
  const ids = teamIds.filter((x): x is number => x != null)
  if (!ids.length) return []
  const teams = await payload.find({ collection: 'teams', where: { id: { in: ids } }, depth: 0, limit: ids.length, overrideAccess: true })
  const uit = new Set<number>()
  for (const c of new Set(teams.docs.map((t) => relId(t.club)))) for (const u of await clubStaf(payload, c)) uit.add(u)
  return [...uit]
}

async function testPlannen(payload: Payload, seizoen: string, a: Extract<SeizoenActie, { actie: 'test' }>, nu: Date): Promise<Fout | null> {
  const datum = new Date(a.datum)
  if (!Number.isFinite(datum.getTime())) return fout(400, 'Kies een datum en een uur.')
  if (datum.getTime() < nu.getTime() + TEST_VOORAF_DAGEN * DAG) return fout(400, `De clubs moeten het ${TEST_VOORAF_DAGEN} dagen vooraf weten (RCVK item 46).`)
  if (seasonFromDate(datum) !== seizoen) return fout(400, 'Die datum valt buiten het seizoen.')
  const beeld = await seizoenBeeld(payload, seizoen)
  const nodig = beeld.reeksen.find((r) => r.reeks === a.reeks)?.testen.some((t) => t.ploegen.includes(Number(a.thuis)) && t.ploegen.includes(Number(a.uit)))
  if (!nodig || Number(a.thuis) === Number(a.uit)) return fout(409, 'Tussen deze ploegen is geen testwedstrijd nodig.')
  if (beeld.testen.some((t) => t.reeks === a.reeks && !t.klaar && [t.thuis, t.uit].includes(Number(a.thuis)) && [t.thuis, t.uit].includes(Number(a.uit)))) return fout(409, 'Die testwedstrijd staat al gepland.')
  const plaats = String(a.plaats ?? '').trim().slice(0, 120)
  const m = await payload.create({
    collection: 'matches',
    data: { homeTeam: Number(a.thuis), awayTeam: Number(a.uit), date: datum.toISOString(), reeks: 'andere', category: reeksCategorie(a.reeks as Reeks), seizoen, testVoor: a.reeks, plaats: plaats || null, status: 'scheduled' } as never,
    overrideAccess: true,
  })
  await meld(payload, await stafVan(payload, [Number(a.thuis), Number(a.uit)]), {
    titel: `⚖️ Testwedstrijd ${beeld.namen[Number(a.thuis)]} – ${beeld.namen[Number(a.uit)]}`,
    tekst: `${formatDateTimeBE(datum.toISOString())}${plaats ? `, ${plaats}` : ''}. ${reeksNaam(a.reeks)}: deze wedstrijd beslist.`,
    url: `/match/${m.id}`,
  })
  return null
}

async function vastleggen(payload: Payload, me: AuthedUser, seizoen: string, keuzes: Keuzes, nu: Date): Promise<Fout | null> {
  const beeld = await seizoenBeeld(payload, seizoen)
  const b = slotBezwaren(beeld.reeksen)
  if (!beeld.reeksen.some((r) => r.gespeeld)) return fout(409, 'Er is nog niets gespeeld.')
  if (b.open) return fout(409, `Nog ${b.open} ${b.open === 1 ? 'wedstrijd' : 'wedstrijden'} te spelen.`)
  if (b.testen) return fout(409, `Nog ${b.testen} ${b.testen === 1 ? 'testwedstrijd' : 'testwedstrijden'} te spelen of zelf te kiezen.`)
  const besluit: Besluit = { kampioen: {}, van: {}, naar: {}, weigert: keuzes.weigert ?? [] }
  for (const r of beeld.reeksen) {
    if (r.kampioen != null) besluit.kampioen[r.reeks] = r.kampioen
    for (const x of r.rijen) if (x.naar !== r.reeks) {
      besluit.van[String(x.teamId)] = r.reeks
      besluit.naar[String(x.teamId)] = x.naar
    }
  }
  await bewaar(payload, seizoen, { besluit, vastgelegdOp: nu.toISOString(), door: Number(me.id) })
  const strafpunten = Object.fromEntries(besluit.weigert.map((t) => [String(t), STRAF_WEIGEREN]))
  if (besluit.weigert.length) await bewaar(payload, beeld.volgend, { strafpunten })

  // Op de erelijst. Een reeks die er al met de hand in stond, wordt vervangen.
  const nieuw = Object.entries(besluit.kampioen).map(([reeks, t]) => ({ reeksNaam: reeksNaam(reeks), kampioen: beeld.namen[t] ?? '?' }))
  const er = await payload.find({ collection: 'kampioenen', where: { seizoen: { equals: seizoen } }, depth: 0, limit: 1, overrideAccess: true })
  const oud = (er.docs[0]?.reeksen ?? []).filter((x) => !nieuw.some((n) => n.reeksNaam === x.reeksNaam)).map((x) => ({ reeksNaam: x.reeksNaam, kampioen: x.kampioen }))
  if (er.docs[0]) await payload.update({ collection: 'kampioenen', id: er.docs[0].id, data: { reeksen: [...nieuw, ...oud] }, overrideAccess: true })
  else if (nieuw.length) await payload.create({ collection: 'kampioenen', data: { seizoen, seizoenKey: `${seizoen.slice(0, 4)}${seizoen.slice(7)}`, reeksen: nieuw }, overrideAccess: true })

  // Elke club haar eigen nieuws, in één bericht.
  const ids = beeld.reeksen.flatMap((r) => r.rijen.map((x) => x.teamId))
  const teams = await payload.find({ collection: 'teams', where: { id: { in: ids } }, depth: 0, limit: ids.length, pagination: false, overrideAccess: true })
  const perClub = new Map<number, string[]>()
  for (const r of beeld.reeksen) {
    for (const x of r.rijen) {
      const c = relId(teams.docs.find((t) => Number(t.id) === x.teamId)?.club)
      if (c == null) continue
      const delen = [r.kampioen === x.teamId ? `🏆 ${x.naam} is kampioen van ${reeksNaam(r.reeks)}` : '', r.stijgt.includes(x.teamId) ? `⬆️ ${x.naam} naar ${reeksNaam(x.naar)}` : '', r.daalt.includes(x.teamId) ? `⬇️ ${x.naam} naar ${reeksNaam(x.naar)}` : ''].filter(Boolean)
      if (delen.length) perClub.set(c, [...(perClub.get(c) ?? []), ...delen])
    }
  }
  for (const [c, regels] of perClub) await meld(payload, await clubStaf(payload, c), { titel: `🏁 Eindstand ${seizoen}`, tekst: regels.join('. '), url: `/rangschikking?seizoen=${seizoen}` }).catch(() => 0)
  return null
}

/** Enkel ploegen die nog in hun vorige reeks staan: wie zich intussen ergens anders inschreef, blijft daar. */
async function zetReeksen(payload: Payload, van: Record<string, string>, naar: Record<string, string>): Promise<void> {
  for (const [id, reeks] of Object.entries(naar)) {
    const t = await payload.findByID({ collection: 'teams', id: Number(id), depth: 0, overrideAccess: true }).catch(() => null)
    if (!t || t.reeks !== van[id]) continue
    await payload.update({ collection: 'teams', id: Number(id), data: { reeks: reeks as Reeks, category: reeksCategorie(reeks as Reeks) } as never, overrideAccess: true }).catch(() => null)
  }
}

async function doorschuiven(payload: Payload, doc: SeizoenDoc, nu: Date): Promise<void> {
  if (doc.besluit) await zetReeksen(payload, doc.besluit.van, doc.besluit.naar)
  await payload.update({ collection: 'seizoenen', id: doc.id, data: { doorgeschovenOp: nu.toISOString() }, overrideAccess: true })
}

/**
 * Elke ochtend (lib/termijnen.ts): op 1 juli start het nieuwe seizoen vanzelf — het startjaar schuift op
 * (leeftijden, lidgeld, verzekering) en wie steeg of zakte, staat in de nieuwe reeks. In mei en juni een
 * herinnering aan de federatie zodra alles gespeeld is en de eindstand nog niet vastligt.
 */
export async function seizoenRonde(payload: Payload, nu: Date = new Date()): Promise<number> {
  let n = 0
  const lopend = seasonFromDate(nu)
  const start = Number(lopend.slice(0, 4))
  const ingesteld = await huidigSeizoen(payload, nu)
  if (ingesteld.startJaar < start) {
    await payload.updateGlobal({ slug: 'season', data: { startYear: start }, overrideAccess: true })
    n++
  }
  const vorig = await docVan(payload, `${start - 1}-${start}`)
  if (vorig?.vastgelegdOp && !vorig.doorgeschovenOp) {
    await doorschuiven(payload, vorig, nu)
    await meld(payload, await federatieAccounts(payload), { titel: `🆕 Seizoen ${lopend} is gestart`, tekst: 'De stijgers en dalers staan in hun nieuwe reeks.', url: '/beheer/seizoen' })
    n++
  }
  const maand = Number(dateStrBE(nu).slice(5, 7))
  if (maand >= 4 && maand <= 6 && !(await docVan(payload, lopend))?.vastgelegdOp) {
    const nogOpen = await payload.count({ collection: 'matches', where: { and: [seizoenWhere(lopend), competitionWhere(), { reeks: { in: COMPETITIE_REEKSEN.map((r) => r.value) } }, { status: { not_equals: 'finished' } }] }, overrideAccess: true })
    const gespeeld = nogOpen.totalDocs ? 0 : (await payload.count({ collection: 'matches', where: { and: [seizoenWhere(lopend), competitionWhere(), { status: { equals: 'finished' } }] }, overrideAccess: true })).totalDocs
    if (gespeeld) n += (await meldEenmalig(payload, await federatieAccounts(payload), { sleutel: `seizoen:klaar:${lopend}`, titel: `🏁 ${lopend} is uitgespeeld`, tekst: 'Leg de eindstand vast: kampioenen, stijgers en dalers.', url: '/beheer/seizoen' })) ? 1 : 0
  }
  return n
}

/** Voor de publieke rangschikking: wie steeg en zakte, zodra de eindstand vastligt. */
export async function besluitVan(payload: Payload, seizoen: string): Promise<{ stijgt: Set<number>; daalt: Set<number>; kampioen: Record<string, number> } | null> {
  const d = await docVan(payload, seizoen).catch(() => null)
  if (!d?.vastgelegdOp || !d.besluit) return null
  const stijgt = new Set<number>()
  const daalt = new Set<number>()
  for (const [id, naar] of Object.entries(d.besluit.naar)) (isHoger(naar, d.besluit.van[id] ?? naar) ? stijgt : daalt).add(Number(id))
  return { stijgt, daalt, kampioen: d.besluit.kampioen }
}

/** De reeks waarin deze ploegen het volgende seizoen starten, als dat al vastligt maar nog niet doorgeschoven is. */
export async function nieuweReeksen(payload: Payload, seizoen: string): Promise<Record<string, string>> {
  const start = Number(seizoen.slice(0, 4))
  const d = await docVan(payload, `${start - 1}-${start}`).catch(() => null)
  return d?.vastgelegdOp && !d.doorgeschovenOp ? (d.besluit?.naar ?? {}) : {}
}
