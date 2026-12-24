import type { Payload } from 'payload'

import { categorieVoorGeboortedatum } from './age-categories'
import { lidgeldMaken, type Fout } from './lidgeld-server'
import { geldigeTelefoon } from './ledenfiche'
import { intakeStand, type Stand } from './intake'
import { relId } from './meldingen'
import { geldigEmail, leeftijd } from './registratie'
import { emailVanaf, ledenIndienen, lidOpslaan, registratieInput } from './registratie-server'
import { huidigSeizoen } from './uitlening'
import { isDag } from './sr-beschikbaarheid'

// Een nieuwe speler aan de balie: één kort formulier, en alles wat daarop volgt gaat vanzelf (lidgeld,
// login voor de ouder, na het attest indienen bij de federatie).

const DAG = 86_400_000
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })

export async function intake(payload: Payload, club: number, v: Record<string, unknown>): Promise<{ ok: true; id: number; lidgeld: boolean } | Fout> {
  const t = (k: string) => String(v[k] ?? '').trim()
  const jaar = isDag(t('birthDate')) ? leeftijd(t('birthDate')) : null
  if (jaar == null || jaar < 3 || jaar > 100) return fout(400, 'Controleer de geboortedatum.')
  if (jaar < 18 && !geldigEmail(t('ouderEmail'))) return fout(400, 'Vul het e-mailadres van een ouder in.')
  if (t('telefoon') && !geldigeTelefoon(t('telefoon'))) return fout(400, 'Dat telefoonnummer klopt niet.')
  const teamId = Number(v.teamId)
  if (!Number.isFinite(teamId) || teamId <= 0) return fout(400, 'Kies een ploeg.')
  const dag = new Date(`${t('birthDate').slice(0, 10)}T12:00:00Z`).getTime()
  const al = await payload.find({
    collection: 'players',
    where: {
      and: [
        { 'team.club': { equals: club } },
        { voornaam: { equals: t('voornaam').replace(/\s+/g, ' ') } },
        { achternaam: { equals: t('achternaam').replace(/\s+/g, ' ') } },
        { birthDate: { greater_than_equal: new Date(dag - DAG).toISOString() } },
        { birthDate: { less_than_equal: new Date(dag + DAG).toISOString() } },
      ],
    },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })
  if (al.docs.length) return fout(409, `${t('voornaam')} staat al in jullie ledenlijst.`)
  const lid = await lidOpslaan(payload, club, { teamId, voornaam: t('voornaam'), achternaam: t('achternaam'), birthDate: t('birthDate'), geslacht: t('geslacht'), email: t('email') || null, ouderEmail: t('ouderEmail') || null, soortLid: 'speler' })
  if (!lid.ok) return lid
  if (t('telefoon')) await payload.update({ collection: 'players', id: lid.id, data: { telefoon: t('telefoon') }, overrideAccess: true })
  const geld = await lidgeldMaken(payload, club, [lid.id])
  return { ok: true, id: lid.id, lidgeld: 'gemaakt' in geld && geld.gemaakt > 0 }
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

export type NieuweSpeler = { id: number; naam: string; voornaam: string; ploeg: number | null; categorie: string; ouderEmail: string; stand: Stand }

/** De spelers die er de laatste vier maanden bij kwamen, met waar ze zitten. */
export async function nieuweSpelers(payload: Payload, club: number, nu: Date = new Date()): Promise<NieuweSpeler[]> {
  const [res, vanaf, { startJaar }] = await Promise.all([
    payload.find({
      collection: 'players',
      where: {
        and: [
          { 'team.club': { equals: club } },
          { createdAt: { greater_than: new Date(nu.getTime() - 120 * DAG).toISOString() } },
          { registratieStatus: { in: ['concept', 'ingediend', 'afgekeurd', 'goedgekeurd'] } },
          { soortLid: { not_equals: 'lid' } },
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
      ploeg: relId(p.team),
      categorie: categorieVoorGeboortedatum(p.birthDate, startJaar) ?? '',
      ouderEmail: String(p.ouderEmail ?? ''),
      stand: intakeStand({ ...registratieInput(p as unknown as Record<string, unknown>), attestStatus: attest?.status ?? null, afkeurReden: p.afkeurReden }, vanaf, nu),
    }
  })
}
