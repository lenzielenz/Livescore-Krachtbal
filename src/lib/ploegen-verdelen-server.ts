import type { Payload, Where } from 'payload'

import { hasRole, isFederationLevel, userClubId, userRoles } from './access'
import { magInClub } from './club-rechten'
import { AGE_CATEGORIES, type AgeCategory, categorieVoorGeboortedatum } from './age-categories'
import { withLock } from './async-mutex'
import { geslachtVanReeks } from './balgewicht'
import { clubFunctiesVan, functieTeamIds, leidtOpstelling } from './club-functies'
import { withDbLock } from './db-lock'
import { IN_PLOEG, INDELEN, leesIndeling, ZONDER_PLOEG } from './indeling'
import { toonVan } from './leden-register'
import { getSeasonStartYear } from './matchsheet-data'
import { accountsVanSpeler, meld, relId } from './meldingen'
import { eigenPloegen, kanInvallen, past, type Plek, vlinderPloeg, type Volgende, vrijNummer, type VPloeg, type VSpeler } from './ploegen-verdelen'
import { reeksNaam, reeksRang } from './reeksen'
import { ploegenVan, wieKomt } from './wie-komt'

type Ploeg = Awaited<ReturnType<typeof ploegenVan>>[number]
type Uit<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string }
const nee = (status: number, error: string) => ({ ok: false as const, status, error })

/** Verdelen mag de clubstaf voor elke ploeg, en de jeugdverantwoordelijke tussen de jeugdploegen. Een coach niet. */
const verdeelt = (user: unknown, p: Ploeg) =>
  userClubId(user) != null && (isFederationLevel(user) || magInClub(user, 'leden') || (clubFunctiesVan(user).includes('jeugdverantwoordelijke') && Boolean(p.category) && p.category !== 'senioren'))
/** Coaches kiezen is rollen uitdelen: enkel de clubbeheerder, zoals op Rechten. */
const magCoachKiezen = (user: unknown) => hasRole(user, 'club-beheerder') && userClubId(user) != null

const vpCat = (p: Ploeg) => (AGE_CATEGORIES.includes(p.category as AgeCategory) ? (p.category as AgeCategory) : 'senioren')
const vpVoor = (p: Ploeg): 'm' | 'v' | null => {
  const g = geslachtVanReeks(p.reeks)
  return g === 'heren' ? 'm' : g === 'dames' ? 'v' : null
}
const kern = (p: Ploeg) => ({ cat: vpCat(p), voor: vpVoor(p) })
const ploegNaam = (p: Ploeg) => String(p.name ?? '')
/** Elke ploeg heet zoals de club: binnen één club zegt de reeks welke het is. Enkel wie ploegen van meer clubs ziet, krijgt de clubnaam. */
const ploegNamen = (l: Ploeg[]): Map<number, string> => new Map(new Set(l.map((p) => relId(p.club))).size === 1 ? eigenPloegen(l).map((p) => [p.id, p.naam]) : l.map((p) => [p.id, ploegNaam(p)]))

async function spelersIn(payload: Payload, waar: Where, jaar: number): Promise<VSpeler[]> {
  const res = await payload.find({
    collection: 'players',
    where: { and: [waar, { analyseOnly: { not_equals: true } }, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] },
    select: { name: true, shirtNumber: true, team: true, birthDate: true, geslacht: true, hogerSpelenVerbod: true, vergunningsstatus: true, medischAttest: true, registratieStatus: true, actief: true, soortLid: true, indeling: true },
    sort: ['shirtNumber', 'name'],
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs.map((p) => ({
    id: Number(p.id),
    naam: String(p.name),
    nr: Number(p.shirtNumber ?? 0),
    ploeg: relId(p.team) ?? 0,
    plek: plekVan(p),
    cat: categorieVoorGeboortedatum(p.birthDate, jaar),
    geslacht: p.geslacht === 'm' || p.geslacht === 'v' ? p.geslacht : null,
    hogerVerbod: Boolean(p.hogerSpelenVerbod),
    toon: toonVan(p),
  }))
}

const plekVan = (p: { team?: unknown; indeling?: unknown }): Plek => {
  const i = leesIndeling(p.indeling)
  return i === 'ploeg' ? (relId(p.team) ?? 0) : i
}

/**
 * De spelers bij deze ploegen, en van de club wie in de poule zit of vlinder is. De clubstaf ziet die allemaal; een
 * jeugdverantwoordelijke wie in zijn ploegen past; een coach enkel de vlinders die bij hem kunnen aanvullen.
 */
async function spelersVoor(payload: Payload, user: unknown, ploegen: Ploeg[], jaar: number): Promise<VSpeler[]> {
  const alle = await spelersIn(payload, { or: [{ and: [{ team: { in: ploegen.map((p) => p.id) } }, ...IN_PLOEG] }, { and: [{ 'team.club': { equals: userClubId(user) } }, ZONDER_PLOEG] }] }, jaar)
  if (isFederationLevel(user) || magInClub(user, 'leden')) return alle
  const leidt = ploegen.some((p) => verdeelt(user, p))
  return alle.filter((s) => typeof s.plek === 'number' || ((leidt || s.plek === 'vlinder') && ploegen.some((p) => kanInvallen(s, kern(p)))))
}

const seizoen = async (payload: Payload) => (await getSeasonStartYear(payload)) ?? new Date().getFullYear()
const isCoachVan = (u: unknown, ploeg: number) => clubFunctiesVan(u).includes('coach') && functieTeamIds(u).has(String(ploeg))

async function clubAccounts(payload: Payload, club: number) {
  return (await payload.find({ collection: 'users', where: { club: { equals: club } }, select: { name: true, email: true, roles: true, clubFuncties: true, functieTeams: true, club: true }, sort: 'name', depth: 0, limit: 2000, pagination: false, overrideAccess: true })).docs
}
const accountNaam = (u: { name?: unknown; email?: unknown }) => String(u.name ?? '').trim() || String(u.email ?? '').split('@')[0]!

export type Verdeling = { ploegen: VPloeg[]; spelers: VSpeler[]; accounts: { id: number; naam: string }[]; verdeelt: boolean; /** Mag de ledenfiches aanvullen. */ leden: boolean; ik: number }

/** De ploegen die deze gebruiker leidt, met hun spelers, coaches en eerstvolgende wedstrijd. Null = geen ploegen. */
export async function laadVerdeling(payload: Payload, user: { id: unknown } | null, nu = Date.now()): Promise<Verdeling | null> {
  const club = userClubId(user)
  const alle = user && club != null ? await ploegenVan(payload, user) : []
  if (!alle.length) return null
  const [spelers, accounts, komt] = await Promise.all([spelersVoor(payload, user, alle, await seizoen(payload)), clubAccounts(payload, Number(club)), wieKomt(payload, alle, nu)])
  const eerst = new Map(alle.flatMap((p) => komt.find((w) => w.teamId === p.id) ?? []).map((w) => [w.teamId, w]))
  const matchIds = [...eerst.values()].map((w) => w.matchId)
  const bladen = matchIds.length ? await payload.find({ collection: 'matchsheets', where: { match: { in: matchIds } }, select: { match: true, homeLineup: true, awayLineup: true, homeLineupConfirmed: true, awayLineupConfirmed: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }) : { docs: [] }
  const blad = new Map(bladen.docs.map((b) => [relId(b.match), b]))
  const matchen = matchIds.length ? await payload.find({ collection: 'matches', where: { id: { in: matchIds } }, select: { homeTeam: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }) : { docs: [] }
  const thuisPloeg = new Map(matchen.docs.map((m) => [Number(m.id), relId(m.homeTeam)]))

  const volgende = (p: Ploeg): Volgende | null => {
    const ploeg = p.id
    const w = eerst.get(ploeg)
    if (!w) return null
    const thuis = thuisPloeg.get(w.matchId) === ploeg
    const b = blad.get(w.matchId)
    const rijen = (thuis ? b?.homeLineup : b?.awayLineup) ?? []
    const tel = (a: string | null) => w.spelers.filter((s) => s.antwoord === a).length
    return { match: w.matchId, mag: leidtOpstelling(user, { id: ploeg, club: p.club, category: p.category }), datum: w.aftrap, tegen: thuis ? w.uit : w.thuis, thuis, ja: tel('ja'), nee: tel('nee'), open: tel(null), stand: (thuis ? b?.homeLineupConfirmed : b?.awayLineupConfirmed) ? 'klaar' : rijen.length ? 'bezig' : null }
  }
  const heet = ploegNamen(alle)
  const ploegen = alle
    // De hulpploeg van een ledenbestand: leeg zodra iedereen in de poule staat.
    .filter((p) => !ploegNaam(p).startsWith(INDELEN) || spelers.some((s) => s.plek === p.id))
    .map((p): VPloeg => ({ id: p.id, naam: heet.get(p.id)!, reeks: p.reeks ? reeksNaam(p.reeks) : '', ...kern(p), coaches: accounts.filter((u) => isCoachVan(u, p.id)).map((u) => ({ id: Number(u.id), naam: accountNaam(u) })), volgende: volgende(p), verdeelt: verdeelt(user, p) }))
    .sort((a, b) => AGE_CATEGORIES.indexOf(b.cat) - AGE_CATEGORIES.indexOf(a.cat) || (reeksRang(alle.find((p) => p.id === a.id)?.reeks) ?? 99) - (reeksRang(alle.find((p) => p.id === b.id)?.reeks) ?? 99) || a.naam.localeCompare(b.naam))
  const mij = Number(user!.id)
  return {
    ploegen,
    spelers,
    accounts: magCoachKiezen(user) ? accounts.filter((u) => Number(u.id) === mij || !userRoles(u).some((r) => BESCHERMD.has(r))).map((u) => ({ id: Number(u.id), naam: accountNaam(u) })) : [],
    verdeelt: ploegen.some((p) => p.verdeelt),
    leden: magInClub(user, 'leden'),
    ik: mij,
  }
}
/** Accounts met een hogere rol beheert een club niet (zie api/club/team). Jezelf mag wel: een beheerder die coacht. */
const BESCHERMD = new Set<string>(['admin', 'federatie', 'club-beheerder'])

const namen = (l: string[]) => (l.length > 4 ? `${l.slice(0, 3).join(', ')} en ${l.length - 3} anderen` : l.join(', '))

const leesPlek = (v: unknown): Plek | null => (v === 'poule' || v === 'vlinder' ? v : relId(v))

/**
 * Spelers verhuizen naar een ploeg, de poule of de vlinders, allemaal in één keer: klopt er één niet, dan verandert er
 * niets. `van` is de plek die het scherm toonde; zette een collega hem intussen elders, dan krijgt deze gebruiker dat te zien in plaats van het te overschrijven.
 */
export async function verdeel(payload: Payload, user: { id: unknown }, wissels: unknown): Promise<Uit<{ nieuwNummer: { naam: string; nr: number }[] }> | null> {
  const club = userClubId(user)
  if (club == null) return nee(403, 'Dit mag je niet.')
  if (!Array.isArray(wissels) || !wissels.length || wissels.length > 500) return null
  const vraag = new Map<number, { van: Plek; naar: Plek }>()
  for (const w of wissels as Record<string, unknown>[]) {
    const [speler, van, naar] = [relId(w?.speler), leesPlek(w?.van), leesPlek(w?.naar)]
    if (speler == null || van == null || naar == null) return null
    if (van !== naar) vraag.set(speler, { van, naar })
  }
  if (!vraag.size) return { ok: true, nieuwNummer: [] }

  const r = await withLock(`ploegen:${club}`, () =>
    withDbLock(payload, 'ploegen', Number(club), async () => {
      const alle = await ploegenVan(payload, user)
      const heet = ploegNamen(alle)
      const ploegen = new Map(alle.filter((p) => verdeelt(user, p)).map((p) => [p.id, p]))
      if (!ploegen.size) return nee(403, 'Je kan enkel verdelen tussen ploegen van je eigen club.')
      const jaar = await seizoen(payload)
      const spelers = await spelersVoor(payload, user, [...ploegen.values()], jaar)
      const perId = new Map(spelers.map((s) => [s.id, s]))
      for (const [id, { van, naar }] of vraag) {
        const s = perId.get(id)
        const p = typeof naar === 'number' ? ploegen.get(naar) : null
        if (p === undefined || (typeof van === 'number' && !ploegen.has(van))) return nee(403, 'Je kan enkel verdelen tussen ploegen van je eigen club.')
        if (!s || s.plek !== van) return nee(409, 'Iemand anders verdeelde intussen ook. Kijk nog eens na.')
        if (!p) continue
        const o = past(s, kern(p))
        if (!o.mag) return nee(400, `${s.naam} kan niet naar ${heet.get(p.id)}: ${o.let!.toLowerCase()}.`)
      }
      // Rugnummers: wie blijft houdt het zijne, wie toekomt ook als het vrij is.
      const bezet = new Map([...ploegen.keys()].map((id) => [id, new Set(spelers.filter((s) => s.plek === id && !vraag.has(s.id)).map((s) => s.nr))]))
      const nieuwNummer: { naam: string; nr: number }[] = []
      const weg = new Set(vraag.keys())
      const clubPloegen = [...vraag.values()].some((v) => v.naar === 'vlinder') ? (await payload.find({ collection: 'teams', where: { and: [{ club: { equals: club } }, { analyseOnly: { not_equals: true } }] }, depth: 0, limit: 200, overrideAccess: true })).docs.map((t) => ({ id: Number(t.id), ...kern(t as unknown as Ploeg), rang: reeksRang(t.reeks) })) : []
      for (const [id, { naar }] of vraag) {
        const s = perId.get(id)!
        // In de poule en bij de vlinders houdt hij zijn nummer; dat zit daar niemand in de weg.
        if (typeof naar !== 'number') {
          await payload.update({ collection: 'players', id, data: { indeling: naar, ...(naar === 'vlinder' ? { team: vlinderPloeg(s, clubPloegen) ?? s.ploeg } : {}) }, depth: 0, overrideAccess: true })
          continue
        }
        const nr = vrijNummer(s.nr, bezet.get(naar)!)
        bezet.get(naar)!.add(nr)
        if (nr !== s.nr) nieuwNummer.push({ naam: s.naam, nr })
        await payload.update({ collection: 'players', id, data: { team: naar, indeling: 'ploeg', shirtNumber: nr }, depth: 0, overrideAccess: true })
      }
      // Uit de vaste opstelling van hun vorige ploeg.
      for (const id of new Set([...vraag.values()].map((v) => v.van))) {
        if (typeof id !== 'number') continue
        const t = await payload.findByID({ collection: 'teams', id, depth: 0, overrideAccess: true })
        const vast = String(t.vasteOpstellingIds ?? '').split(',').filter(Boolean)
        const over = vast.filter((x) => !weg.has(Number(x)))
        if (over.length !== vast.length) await payload.update({ collection: 'teams', id, data: { vasteOpstellingIds: over.join(',') }, depth: 0, overrideAccess: true })
      }
      // En uit een opstelling die al klaarstond: die staat dan weer open voor de coach. Vrijgegeven bladen blijven, en een
      // vlinder ook: die mag er blijven aanvullen. Wie een vlinder was, blijft enkel bij zijn nieuwe ploeg staan.
      const moetWeg = (speler: number | null, team: number | null) => {
        const v = speler == null ? null : vraag.get(speler)
        if (!v || v.naar === 'vlinder' || team == null) return false
        return typeof v.van === 'number' ? v.van === team : ploegen.has(team) && v.naar !== team
      }
      const bladen = await payload.find({
        collection: 'matchsheets',
        where: { and: [{ 'match.status': { equals: 'scheduled' } }, { or: [{ 'homeLineup.player': { in: [...weg] } }, { 'awayLineup.player': { in: [...weg] } }] }] },
        depth: 1,
        limit: 0,
        pagination: false,
        overrideAccess: true,
      })
      for (const b of bladen.docs) {
        const m = b.match && typeof b.match === 'object' ? b.match : null
        if (!m || b.wedstrijdstart?.akkoord) continue
        for (const [rijen, klaar, team] of [
          ['homeLineup', 'homeLineupConfirmed', relId(m.homeTeam)],
          ['awayLineup', 'awayLineupConfirmed', relId(m.awayTeam)],
        ] as const) {
          const was = b[rijen] ?? []
          const over = was.filter((x) => !moetWeg(relId(x.player), team))
          if (over.length !== was.length) await payload.update({ collection: 'matchsheets', id: b.id, data: { [rijen]: over.map((x) => ({ ...x, player: relId(x.player)! })), [klaar]: false }, depth: 0, overrideAccess: true })
        }
      }
      return { ok: true as const, nieuwNummer, ploegen, heet, perId }
    }),
  )
  if (!r.ok) return r

  // Eén bericht per coach en per speler, niet per tik.
  const mij = Number(user.id)
  const accounts = await clubAccounts(payload, Number(club))
  const coaches = (ploeg: number) => accounts.filter((u) => isCoachVan(u, ploeg) && Number(u.id) !== mij)
  for (const id of r.ploegen.keys()) {
    const bij = [...vraag].filter(([, v]) => v.naar === id).map(([s]) => r.perId.get(s)!.naam)
    const uit = [...vraag].filter(([, v]) => v.van === id).map(([s]) => r.perId.get(s)!.naam)
    if (!bij.length && !uit.length) continue
    await meld(payload, coaches(id).map((u) => Number(u.id)), { titel: `👥 ${r.heet.get(id)}: je ploeg wijzigde`, tekst: [bij.length && `Erbij: ${namen(bij)}`, uit.length && `Weg: ${namen(uit)}`].filter(Boolean).join('. '), url: '/club/ploegen' })
  }
  for (const [s, { naar }] of vraag) {
    // Terug in de poule is een tussenstap van de club: daar hoeft niemand van te weten.
    if (naar === 'poule') continue
    const wie = (await accountsVanSpeler(payload, s)).filter((x) => x !== mij)
    if (naar === 'vlinder') {
      if (wie.length) await meld(payload, wie, { titel: `🦋 ${r.perId.get(s)!.naam} is vlinder`, tekst: 'Vult aan bij elke ploeg waar het nodig is.', url: '/hub' })
      continue
    }
    const c = accounts.filter((u) => isCoachVan(u, naar)).map(accountNaam)
    if (wie.length) await meld(payload, wie, { titel: `👕 ${r.perId.get(s)!.naam} speelt bij ${r.heet.get(naar)}`, tekst: c.length ? `Coach: ${c.join(', ')}` : '', url: `/ploegen/${naar}` })
  }
  return { ok: true, nieuwNummer: r.nieuwNummer }
}

/** Een coach bij een ploeg zetten of weghalen. */
export async function zetCoach(payload: Payload, user: { id: unknown }, ploegId: number | null, coachId: number | null, aan: boolean): Promise<Uit | null> {
  if (!magCoachKiezen(user)) return nee(403, 'Enkel de clubbeheerder kiest de coaches.')
  if (ploegId == null || coachId == null) return null
  const club = Number(userClubId(user))
  const alle = await ploegenVan(payload, user)
  const p = alle.find((x) => x.id === ploegId)
  if (!p) return nee(403, 'Dit is geen ploeg van je club.')
  return withLock(`ploegen:${club}`, () =>
    withDbLock(payload, 'ploegen', club, async (): Promise<Uit> => {
      const u = await payload.findByID({ collection: 'users', id: coachId, depth: 0, disableErrors: true, overrideAccess: true })
      if (!u || relId(u.club) !== club) return nee(404, 'Dit account hoort niet bij je club.')
      const zelf = Number(user.id) === coachId
      if (!zelf && userRoles(u).some((r) => BESCHERMD.has(r))) return nee(403, 'Een beheerder kiest zelf zijn ploeg.')
      const was = isCoachVan(u, ploegId)
      if (was === aan) return { ok: true }
      const teams = new Set([...functieTeamIds(u)].map(Number))
      if (aan) teams.add(ploegId)
      else teams.delete(ploegId)
      const functies = new Set<string>(clubFunctiesVan(u))
      if (aan) functies.add('coach')
      else if (!teams.size) functies.delete('coach')
      await payload.update({ collection: 'users', id: coachId, data: { functieTeams: [...teams], clubFuncties: [...functies] as never }, depth: 0, overrideAccess: true })
      if (aan && !zelf) await meld(payload, [coachId], { titel: `👕 Je bent coach van ${ploegNamen(alle).get(p.id)}`, tekst: 'Bekijk je spelers en maak je opstelling.', url: '/club/ploegen' })
      return { ok: true }
    }),
  )
}
