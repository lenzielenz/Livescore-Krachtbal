import type { Payload } from 'payload'

import { heeftBlijvendeStukken, persoonlijkeBijzakenWissen } from '../account-opruimen'
import { isDemoOmgeving } from '../omgeving'
import {
  isTesterAccount,
  loginNaarEmail,
  PROEF_DOMEIN,
  testerRol,
  TESTER_ROLLEN,
  type TesterRol,
} from './rollen'

// Eigen accounts in de proefomgeving (docs/DEMORUIMTE.md, "Eigen accounts"). Elke tester maakt zijn eigen
// account met een loginnaam en een eigen wachtwoord, kiest een club (of maakt zijn eigen club aan) en een
// rol. Het account is <loginnaam>@proef.krachtbal.be: er gaat nooit een mail naar een echt adres.
//
// Opnieuw klaarzetten wist de demowereld, maar NIET de testaccounts: vooraf onthouden we bij welke club,
// ploeg en scheidsrechter elk account hoorde (op naam), daarna koppelen we ze opnieuw. Een eigen club van
// een tester komt leeg terug (met een heren- en damesploeg).

export const MAX_TESTERS = 300

type Doc = Record<string, unknown> & { id: number | string }
const id = (v: unknown): number | null =>
  v && typeof v === 'object' && 'id' in v
    ? Number((v as Doc).id)
    : v == null || v === ''
      ? null
      : Number(v)
const tekst = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : ''

export type NieuweTester = {
  naam: unknown
  loginnaam: unknown
  wachtwoord: unknown
  rol: unknown
  /** Een bestaande club van de proefomgeving… */
  club?: unknown
  /** …of een eigen club die er nog niet is: { naam, plaats }. */
  nieuweClub?: { naam?: unknown; plaats?: unknown } | null
  /** Voor coach en trainer: de ploeg (van die club). */
  ploeg?: unknown
}

export class TesterFout extends Error {}

/** Een nieuwe club met een heren- en een damesploeg, zodat er meteen iets te beheren valt. */
async function maakClub(payload: Payload, naam: string, plaats: string): Promise<number> {
  const clubId = Number(
    (
      await payload.create({
        collection: 'clubs',
        data: { name: naam, ...(plaats ? { plaats } : {}) } as never,
        overrideAccess: true,
      })
    ).id,
  )
  for (const [soort, reeks] of [
    ['Heren', 'RHA'],
    ['Dames', 'RDA'],
  ] as const) {
    await payload.create({
      collection: 'teams',
      data: {
        name: `${naam} ${soort}`,
        club: clubId,
        category: 'senioren',
        reeks,
        thuisdag: 'za',
      } as never,
      overrideAccess: true,
    })
  }
  return clubId
}

async function clubOpNaam(payload: Payload, naam: string): Promise<number | null> {
  const r = await payload.find({
    collection: 'clubs',
    where: { name: { equals: naam } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return r.docs[0] ? Number(r.docs[0].id) : null
}

async function maakOfficial(payload: Payload, naam: string): Promise<number> {
  const bestaand = (
    await payload.find({
      collection: 'officials',
      where: { name: { equals: naam } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0]
  if (bestaand) return Number(bestaand.id)
  return Number(
    (
      await payload.create({
        collection: 'officials',
        data: { name: naam, type: 'scheidsrechter' } as never,
        overrideAccess: true,
      })
    ).id,
  )
}

/** De velden van een gebruiker voor deze rol. */
function rolVelden(
  rol: TesterRol,
  club: number | null,
  ploeg: number | null,
  official: number | null,
): Record<string, unknown> {
  switch (rol) {
    case 'federatie':
      return {
        roles: ['federatie'],
        club: null,
        clubFuncties: [],
        functieTeams: [],
        official: null,
      }
    case 'clubbeheerder':
      return { roles: ['club-beheerder'], club, clubFuncties: [], functieTeams: [], official: null }
    case 'clubmedewerker':
      return {
        roles: ['club-medewerker'],
        club,
        clubFuncties: [],
        functieTeams: [],
        official: null,
      }
    case 'coach':
    case 'trainer':
      return {
        roles: ['club-lid'],
        club,
        clubFuncties: [rol],
        functieTeams: ploeg ? [ploeg] : [],
        official: null,
      }
    case 'scheidsrechter':
      return { roles: ['scheidsrechter'], club: null, clubFuncties: [], functieTeams: [], official }
  }
}

/** Maakt het testaccount. Gooit TesterFout met een leesbare boodschap bij foute invoer. */
export async function maakTester(
  payload: Payload,
  invoer: NieuweTester,
): Promise<{ email: string; start: string }> {
  if (!isDemoOmgeving()) throw new TesterFout('Enkel in de proefomgeving.')
  const naam = tekst(invoer.naam, 60)
  if (naam.length < 2) throw new TesterFout('Geef je naam.')
  const email = loginNaarEmail(invoer.loginnaam)
  if (!email)
    throw new TesterFout(
      'Kies een loginnaam van 3 tot 40 letters of cijfers, geen e-mailadres (bv. jan.sintmichiels).',
    )
  if (
    typeof invoer.wachtwoord !== 'string' ||
    invoer.wachtwoord.length < 8 ||
    invoer.wachtwoord.length > 100
  )
    throw new TesterFout('Kies een wachtwoord van minstens 8 tekens.')
  const rol = testerRol(invoer.rol)
  if (!rol) throw new TesterFout('Kies een rol.')

  const bestaat = await payload.count({
    collection: 'users',
    where: { email: { equals: email } },
    overrideAccess: true,
  })
  if (bestaat.totalDocs > 0)
    throw new TesterFout(`De loginnaam "${email.split('@')[0]}" is al genomen. Kies een andere.`)
  const aantal = await payload.count({
    collection: 'users',
    where: { email: { like: `@${PROEF_DOMEIN}` } },
    overrideAccess: true,
  })
  if (aantal.totalDocs >= MAX_TESTERS)
    throw new TesterFout(
      `De proefomgeving heeft al ${MAX_TESTERS} testaccounts. Vraag de beheerder om er op te ruimen.`,
    )

  let club: number | null = null
  let ploeg: number | null = null
  if (rol.club) {
    const nieuw = tekst(invoer.nieuweClub?.naam, 60)
    if (nieuw) {
      if (nieuw.length < 3) throw new TesterFout('Geef de volledige naam van je club.')
      club =
        (await clubOpNaam(payload, nieuw)) ??
        (await maakClub(payload, nieuw, tekst(invoer.nieuweClub?.plaats, 60)))
    } else {
      club = id(invoer.club)
      if (club == null || !Number.isFinite(club))
        throw new TesterFout('Kies je club (of maak je eigen club aan).')
      const c = await payload
        .findByID({ collection: 'clubs', id: club, depth: 0, overrideAccess: true })
        .catch(() => null)
      if (!c) throw new TesterFout('Die club bestaat niet (meer).')
    }
    if (rol.ploeg) {
      const ploegen = await payload.find({
        collection: 'teams',
        where: { club: { equals: club } },
        depth: 0,
        limit: 100,
        sort: 'name',
        overrideAccess: true,
      })
      const gekozen = id(invoer.ploeg)
      const p =
        ploegen.docs.find((d) => Number(d.id) === gekozen) ?? (nieuw ? ploegen.docs[0] : undefined)
      if (!p) throw new TesterFout('Kies de ploeg die je coacht of traint.')
      ploeg = Number(p.id)
    }
  }
  const official = rol.sleutel === 'scheidsrechter' ? await maakOfficial(payload, naam) : null

  await payload.create({
    collection: 'users',
    data: {
      email,
      password: invoer.wachtwoord,
      name: naam,
      ...rolVelden(rol.sleutel, club, ploeg, official),
    } as never,
    overrideAccess: true,
  })
  return { email, start: rol.start }
}

export type TesterRij = {
  id: number
  naam: string
  login: string
  rol: string
  club: string | null
}

/** De rol van een testaccount, afgeleid uit zijn velden (er is geen apart rolveld). */
export function testerRolVan(u: Record<string, unknown>): TesterRol | null {
  const roles = Array.isArray(u.roles) ? (u.roles as string[]) : []
  const functies = Array.isArray(u.clubFuncties) ? (u.clubFuncties as string[]) : []
  if (roles.includes('federatie')) return 'federatie'
  if (roles.includes('club-beheerder')) return 'clubbeheerder'
  if (roles.includes('club-medewerker')) return 'clubmedewerker'
  if (roles.includes('scheidsrechter')) return 'scheidsrechter'
  if (functies.includes('coach')) return 'coach'
  if (functies.includes('trainer')) return 'trainer'
  return null
}

export async function lijstTesters(payload: Payload): Promise<TesterRij[]> {
  const r = await payload.find({
    collection: 'users',
    where: { email: { like: `@${PROEF_DOMEIN}` } },
    depth: 1,
    limit: MAX_TESTERS,
    sort: 'name',
    overrideAccess: true,
  })
  return (r.docs as unknown as Doc[])
    .filter((u) => isTesterAccount(u.email))
    .map((u) => {
      const rol = testerRolVan(u)
      const club = u.club && typeof u.club === 'object' ? String((u.club as Doc).name ?? '') : null
      return {
        id: Number(u.id),
        naam: String(u.name ?? ''),
        login: String(u.email).split('@')[0],
        rol: TESTER_ROLLEN.find((x) => x.sleutel === rol)?.label ?? '—',
        club: club || null,
      }
    })
}

export async function verwijderTester(payload: Payload, testerId: number): Promise<boolean> {
  const u = await payload
    .findByID({ collection: 'users', id: testerId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!u || !isTesterAccount(u.email)) return false
  // Een ondertekend scheidsrechtersrapport blijft bij de wedstrijd (lib/account-opruimen.ts).
  if (await heeftBlijvendeStukken(payload, testerId)) {
    throw new TesterFout(
      'Dit account schreef een scheidsrechtersrapport; dat blijft bij de wedstrijd, dus het account ook.',
    )
  }
  await persoonlijkeBijzakenWissen(payload, testerId)
  await payload.delete({ collection: 'users', id: testerId, overrideAccess: true })
  return true
}

// ── Opnieuw klaarzetten: testaccounts blijven, en hangen daarna weer aan hun club ────────────────

export type TesterKoppeling = {
  id: number
  rol: TesterRol | null
  club: string | null
  plaats: string | null
  ploegen: string[]
  official: string | null
  naam: string
}

/** Vóór het wissen: bij welke club, ploegen en scheidsrechter hoort elk testaccount (op naam)? */
export async function testersOnthouden(payload: Payload): Promise<TesterKoppeling[]> {
  const r = await payload.find({
    collection: 'users',
    where: { email: { like: `@${PROEF_DOMEIN}` } },
    depth: 1,
    limit: MAX_TESTERS,
    pagination: false,
    overrideAccess: true,
  })
  return (r.docs as unknown as Doc[])
    .filter((u) => isTesterAccount(u.email))
    .map((u) => {
      const c = u.club && typeof u.club === 'object' ? (u.club as Doc) : null
      const ploegen = Array.isArray(u.functieTeams)
        ? (u.functieTeams as unknown[])
            .filter((t): t is Doc => Boolean(t) && typeof t === 'object')
            .map((t) => String(t.name ?? ''))
        : []
      const o = u.official && typeof u.official === 'object' ? (u.official as Doc) : null
      return {
        id: Number(u.id),
        naam: String(u.name ?? ''),
        rol: testerRolVan(u),
        club: c ? String(c.name ?? '') || null : null,
        plaats: c ? String(c.plaats ?? '') || null : null,
        ploegen: ploegen.filter(Boolean),
        official: o ? String(o.name ?? '') || null : null,
      }
    })
}

/** Na het opbouwen: koppel elk testaccount opnieuw (een verdwenen eigen club komt leeg terug). */
export async function testersHerkoppelen(
  payload: Payload,
  koppelingen: TesterKoppeling[],
): Promise<number> {
  let n = 0
  for (const k of koppelingen) {
    if (!k.rol) continue
    let club: number | null = null
    let ploeg: number | null = null
    if (k.club)
      club =
        (await clubOpNaam(payload, k.club)) ?? (await maakClub(payload, k.club, k.plaats ?? ''))
    if (club != null && (k.rol === 'coach' || k.rol === 'trainer')) {
      const ploegen = await payload.find({
        collection: 'teams',
        where: { club: { equals: club } },
        depth: 0,
        limit: 100,
        sort: 'name',
        overrideAccess: true,
      })
      ploeg =
        Number(
          (ploegen.docs.find((d) => k.ploegen.includes(String(d.name))) ?? ploegen.docs[0])?.id ??
            NaN,
        ) || null
    }
    const official =
      k.rol === 'scheidsrechter' ? await maakOfficial(payload, k.official ?? k.naam) : null
    await payload
      .update({
        collection: 'users',
        id: k.id,
        data: rolVelden(k.rol, club, ploeg, official) as never,
        overrideAccess: true,
      })
      .catch(() => null)
    n++
  }
  return n
}
