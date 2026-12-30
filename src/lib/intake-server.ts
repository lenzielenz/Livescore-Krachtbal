import type { Payload } from 'payload'

import type { Player } from '@/payload-types'

import { isFederationLevel, userClubId } from './access'
import { categorieVoorGeboortedatum } from './age-categories'
import { lidgeldMaken, type Fout } from './lidgeld-server'
import { geldigeTelefoon } from './ledenfiche'
import { leesIndeling } from './indeling'
import { intakeStand, type Stand } from './intake'
import { clubStaf, meldEenmalig, relId } from './meldingen'
import { kinderIds } from './ouders'
import { emailVerplicht, geldigEmail, leeftijd } from './registratie'
import { emailVanaf, ledenIndienen, lidOpslaan, registratieInput } from './registratie-server'
import { huidigSeizoen } from './uitlening'
import { isDag } from './sr-beschikbaarheid'

// Een nieuw lid aan de balie, in twee stappen. Eerst is hij lid (naam en geboortedatum); met zijn gegevens erbij wordt
// hij speler. Alles wat daarop volgt gaat vanzelf: lidgeld, login voor de ouder, na het attest indienen bij de federatie.

const DAG = 86_400_000
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const veld = (v: Record<string, unknown>) => (k: string) => String(v[k] ?? '').replace(/\s+/g, ' ').trim()

/** Stap 1: lid. `account`: iemand die jullie club zelf koos; zijn account hangt meteen aan zijn fiche. */
export async function wordLid(payload: Payload, club: number, v: Record<string, unknown>): Promise<{ ok: true; id: number } | Fout> {
  const t = veld(v)
  const birthDate = t('birthDate')
  const jaar = isDag(birthDate) ? leeftijd(birthDate) : null
  if (jaar == null || jaar < 3 || jaar > 100) return fout(400, 'Controleer de geboortedatum.')
  const accountId = v.account == null ? null : Number(v.account)
  const account = accountId == null ? null : (await zonderFiche(payload, club, accountId))[0]
  if (accountId != null && !account) return fout(404, 'Dat account koos jullie club niet, of heeft al een ledenfiche.')
  const dag = new Date(`${birthDate}T12:00:00Z`).getTime()
  const al = await payload.find({
    collection: 'players',
    where: {
      and: [
        { 'team.club': { equals: club } },
        { voornaam: { equals: t('voornaam') } },
        { achternaam: { equals: t('achternaam') } },
        { birthDate: { greater_than_equal: new Date(dag - DAG).toISOString() } },
        { birthDate: { less_than_equal: new Date(dag + DAG).toISOString() } },
      ],
    },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })
  if (al.docs.length) return fout(409, `${t('voornaam')} staat al in jullie ledenlijst.`)
  const lid = await lidOpslaan(payload, club, { teamId: null, voornaam: t('voornaam'), achternaam: t('achternaam'), birthDate, geslacht: '', email: account?.email ?? null, soortLid: 'lid', wordtSpeler: true })
  if (!lid.ok) return lid
  if (account) await payload.update({ collection: 'users', id: account.id, data: { player: lid.id, ...(account.rol ? {} : { roles: [...account.rollen, 'club-lid'] as never }) }, overrideAccess: true })
  return { ok: true, id: lid.id }
}

/** Stap 2: zijn gegevens. Staat alles er, dan is hij speler en staat zijn lidgeld klaar. */
export async function wordSpeler(payload: Payload, club: number, v: Record<string, unknown>): Promise<{ ok: true; id: number; lidgeld: boolean } | Fout> {
  const t = veld(v)
  const p = await lidVan(payload, club, v.id)
  if (!p) return fout(404, 'Lid niet gevonden in jouw club.')
  if (p.soortLid !== 'lid') return fout(409, `${p.voornaam || p.name} is al speler.`)
  if (t('geslacht') !== 'm' && t('geslacht') !== 'v') return fout(400, 'Kies het geslacht.')
  if ((leeftijd(p.birthDate) ?? 18) < 18 && !geldigEmail(t('ouderEmail'))) return fout(400, 'Vul het e-mailadres van een ouder in.')
  if (t('telefoon') && !geldigeTelefoon(t('telefoon'))) return fout(400, 'Dat telefoonnummer klopt niet.')
  const teamId = Number(v.teamId)
  if (!Number.isInteger(teamId) || teamId <= 0) return fout(400, 'Kies een ploeg.')
  // Later verdelen: dan staat hij in de poule (/club/ploegen), en zegt de ploeg enkel bij welke club hij hoort.
  const indeling = v.later === true ? ('poule' as const) : ('ploeg' as const)
  const vanaf = await emailVanaf(payload)
  if (!t('email') && emailVerplicht(p.birthDate, vanaf)) return fout(400, `Vanaf ${vanaf} jaar is een eigen e-mailadres nodig.`)
  const r = await lidOpslaan(payload, club, { playerId: p.id, teamId, indeling, ...naamEnDag(p), geslacht: t('geslacht'), email: t('email') || p.email || null, ouderEmail: t('ouderEmail') || null, ouder2Email: p.ouder2Email, soortLid: 'lid', wordtSpeler: true, medischeKeuringOp: p.medischeKeuringOp })
  if (!r.ok) return r
  if (!r.speler) return fout(400, 'Er ontbreekt nog iets.')
  if (t('telefoon')) await payload.update({ collection: 'players', id: r.id, data: { telefoon: t('telefoon') }, overrideAccess: true })
  const geld = await lidgeldMaken(payload, club, [r.id])
  return { ok: true, id: r.id, lidgeld: 'gemaakt' in geld && geld.gemaakt > 0 }
}

/** Of hij speelt niet: dan blijft hij lid, en is er niets meer te doen. */
export async function speeltNiet(payload: Payload, club: number, id: unknown): Promise<{ ok: true; id: number } | Fout> {
  const p = await lidVan(payload, club, id)
  if (!p || p.soortLid !== 'lid') return fout(404, 'Lid niet gevonden in jouw club.')
  await payload.update({ collection: 'players', id: p.id, data: { wordtSpeler: false }, overrideAccess: true })
  return { ok: true, id: p.id }
}

async function lidVan(payload: Payload, club: number, id: unknown): Promise<Player | null> {
  const nr = Number(id)
  if (!Number.isInteger(nr) || nr <= 0) return null
  return (await payload.find({ collection: 'players', where: { and: [{ id: { equals: nr } }, { 'team.club': { equals: club } }] }, depth: 0, limit: 1, overrideAccess: true })).docs[0] ?? null
}
const naamEnDag = (p: Player) => ({ voornaam: p.voornaam || p.name.split(' ')[0]!, achternaam: p.achternaam || p.name.split(' ').slice(1).join(' '), birthDate: String(p.birthDate ?? '').slice(0, 10) })

export type ZonderFiche = { id: number; naam: string; email: string }

/** Accounts die jullie club kozen maar nog niet in de ledenlijst staan: geen fiche, en geen ouder van een lid. */
export async function zonderFiche(payload: Payload, club: number, enkel?: number): Promise<(ZonderFiche & { /** Heeft al een clubrol. */ rol: boolean; staf: boolean; rollen: string[] })[]> {
  const res = await payload.find({
    collection: 'users',
    where: { and: [{ club: { equals: club } }, { player: { exists: false } }, ...(enkel != null ? [{ id: { equals: enkel } }] : [])] },
    select: { name: true, email: true, roles: true, kinderen: true },
    sort: 'name',
    depth: 0,
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs
    .filter((u) => !kinderIds(u).length && !isFederationLevel(u))
    .map((u) => {
      const rollen = (u.roles ?? []) as string[]
      return { id: Number(u.id), naam: String(u.name || u.email), email: String(u.email), rol: rollen.some((r) => r.startsWith('club-')), staf: rollen.includes('club-beheerder') || rollen.includes('club-medewerker'), rollen }
    })
}

/**
 * Het attest van een nieuw lid is in orde: is alles volledig, dan gaat het meteen naar de federatie. De club
 * hoeft er niet meer aan te denken. Enkel bij een registratie die nog open staat; anders gebeurt er niets.
 */
export async function vanzelfIndienen(payload: Payload, playerId: number): Promise<boolean> {
  const p = await payload.findByID({ collection: 'players', id: playerId, depth: 1, disableErrors: true, overrideAccess: true })
  if (!p || p.registratieStatus !== 'concept') return false
  const club = relId(p.club) ?? (p.team && typeof p.team === 'object' ? relId(p.team.club) : null)
  if (club == null) return false
  return (await ledenIndienen(payload, club, [playerId])).ingediend.length > 0
}

export type NieuweSpeler = { id: number; naam: string; voornaam: string; ploeg: number | null; categorie: string; ouderEmail: string; stand: Stand; /** Nog lid: dit staat er al, de rest vraagt stap 2. */ lid: { birthDate: string; geslacht: string; email: string; ouderEmail: string; telefoon: string } | null }

/** Wie er de laatste vier maanden bij kwam, met waar hij zit. Een lid dat nog speler moet worden, blijft staan. */
export async function nieuweSpelers(payload: Payload, club: number, nu: Date = new Date()): Promise<NieuweSpeler[]> {
  const [res, vanaf, { startJaar }] = await Promise.all([
    payload.find({
      collection: 'players',
      where: {
        and: [
          { 'team.club': { equals: club } },
          {
            or: [
              { wordtSpeler: { equals: true } },
              { and: [{ createdAt: { greater_than: new Date(nu.getTime() - 120 * DAG).toISOString() } }, { registratieStatus: { in: ['concept', 'ingediend', 'afgekeurd', 'goedgekeurd'] } }, { soortLid: { not_equals: 'lid' } }] },
            ],
          },
          { actief: { not_equals: false } },
          { analyseOnly: { not_equals: true } },
        ],
      },
      sort: '-createdAt',
      depth: 1,
      limit: 200,
      overrideAccess: true,
    }),
    emailVanaf(payload),
    huidigSeizoen(payload, nu),
  ])
  return res.docs.map((p) => {
    const attest = p.medischAttestBestand && typeof p.medischAttestBestand === 'object' ? (p.medischAttestBestand as { status?: string | null }) : null
    return {
      id: Number(p.id),
      naam: String(p.name ?? ''),
      voornaam: String(p.voornaam || p.name || ''),
      ploeg: p.wordtSpeler || leesIndeling(p.indeling) !== 'ploeg' ? null : relId(p.team),
      categorie: categorieVoorGeboortedatum(p.birthDate, startJaar) ?? '',
      ouderEmail: String(p.ouderEmail ?? ''),
      lid: p.wordtSpeler ? { birthDate: String(p.birthDate ?? '').slice(0, 10), geslacht: String(p.geslacht ?? ''), email: String(p.email ?? ''), ouderEmail: String(p.ouderEmail ?? ''), telefoon: String(p.telefoon ?? '') } : null,
      stand: intakeStand({ ...registratieInput(p as unknown as Record<string, unknown>), attestStatus: attest?.status ?? null, afkeurReden: p.afkeurReden }, vanaf, nu),
    }
  })
}

/** Wie enkel de club koos, vraagt met één tik om echt lid te worden. De club ziet hem al staan bij Nieuw lid. */
export async function vraagLid(payload: Payload, user: { id?: unknown; name?: unknown }): Promise<{ ok: true } | Fout> {
  const club = relId(userClubId(user))
  const id = relId(user.id)
  if (club == null || id == null || !(await zonderFiche(payload, club, id)).length) return fout(400, 'Je bent al lid, of je koos nog geen club.')
  await meldEenmalig(payload, await clubStaf(payload, club, 'leden'), { titel: `🙋 ${String(user.name || 'Iemand')} wil lid worden`, tekst: 'Maak lid, of koppel aan het kind.', url: '/club/nieuwe-leden', sleutel: `wil-lid|${club}|${id}` })
  return { ok: true }
}
