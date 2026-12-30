import type { Payload } from 'payload'

import { competitionWhere } from './analyse-access'
import { blancoBijClub } from './attest-club'
import type { LidToon } from './club-overzicht'
import type { ClubRecht } from './club-rechten'
import { facturenLijst } from './facturatie-server'
import { clubStanden, lopendeRonde } from './referendum-server'
import { registratieIcoon } from './registratie'
import { emailVanaf } from './registratie-server'

// Wat een club zelf nog moet doen, per menu-item van het clubplatform (lib/club-nav.ts): voedt de
// tellers in de zijbalk. Alles afgeleid uit de leden, blessures, boetes en facturen zoals ze nu zijn;
// niets wordt opgeslagen. Dezelfde ledentoestand als het clubdashboard (ledenToonPerPloeg).

export type ClubTaak = { sleutel: string; recht: ClubRecht; href: string; aantal: number; dringend: 'rood' | 'oranje' | 'groen' }

type Speler = Record<string, unknown> & { team?: unknown }

/** De toestand van elk lid (mag spelen, wacht, aan te vullen…), per ploeg. */
export async function ledenToonPerPloeg(payload: Payload, teamIds: (number | string)[]): Promise<Map<number, LidToon[]>> {
  const perPloeg = new Map<number, LidToon[]>()
  if (!teamIds.length) return perPloeg
  const [spelers, vanaf] = await Promise.all([
    payload.find({ collection: 'players', where: { team: { in: teamIds } }, depth: 0, limit: 3000, pagination: false, overrideAccess: true }),
    emailVanaf(payload),
  ])
  for (const p of spelers.docs as unknown as Speler[]) {
    const tid = Number(typeof p.team === 'object' && p.team ? (p.team as { id?: unknown }).id : p.team)
    const toon = registratieIcoon(
      {
        voornaam: String(p.voornaam ?? ''),
        achternaam: String(p.achternaam ?? ''),
        birthDate: p.birthDate ? String(p.birthDate).slice(0, 10) : '',
        geslacht: String(p.geslacht ?? ''),
        soortLid: String(p.soortLid ?? 'speler'),
        wordtSpeler: p.wordtSpeler === true,
        medischeKeuringOp: p.medischeKeuringOp ? String(p.medischeKeuringOp).slice(0, 10) : '',
        email: String(p.email ?? ''),
        heeftAttest: Boolean(p.medischAttestBestand),
        registratieStatus: String(p.registratieStatus ?? ''),
        vergunningsstatus: String(p.vergunningsstatus ?? 'geen'),
        medischAttest: Boolean(p.medischAttest),
        actief: p.actief !== false,
      },
      undefined,
      vanaf,
    ).toon as LidToon
    perPloeg.set(tid, [...(perPloeg.get(tid) ?? []), toon])
  }
  return perPloeg
}

/** Aan te vullen = alles wat niet mag spelen, niet bij de federatie wacht en geen gewoon lid is. */
export const aanTeVullen = (toon: LidToon) => toon === 'todo' || toon === 'fout'

/** Vraagt de federatie namen voor het referendum, en gaf deze club ze nog niet (volledig) door? Dan 1. */
async function namenGevraagd(payload: Payload, clubId: number | string): Promise<number> {
  const ronde = await lopendeRonde(payload)
  if (ronde?.status !== 'doorgeven') return 0
  return (await clubStanden(payload, ronde)).some((c) => c.id === Number(clubId) && !c.klaar) ? 1 : 0
}

/** De open taken van de club, enkel wat de club zelf moet doen. Taken zonder werk vallen weg. */
export async function clubTaken(payload: Payload, clubId: number | string): Promise<ClubTaak[]> {
  const teams = await payload.find({ collection: 'teams', where: { and: [{ club: { equals: clubId } }, competitionWhere()] }, depth: 0, limit: 200, pagination: false, overrideAccess: true })
  const [toon, blessures, boetes, facturen, voorstellen, aanvragen, attesten, namen] = await Promise.all([
    ledenToonPerPloeg(
      payload,
      teams.docs.map((t) => t.id),
    ),
    payload.count({ collection: 'accidents', where: { and: [{ club: { equals: clubId } }, { status: { equals: 'gemeld' } }] }, overrideAccess: true }).catch(() => ({ totalDocs: 0 })),
    payload.count({ collection: 'boetes', where: { and: [{ club: { equals: clubId } }, { status: { equals: 'opgelegd' } }] }, overrideAccess: true }).catch(() => ({ totalDocs: 0 })),
    facturenLijst(payload, { and: [{ club: { equals: clubId } }, { status: { equals: 'verstuurd' } }] }).catch(() => []),
    payload.count({ collection: 'verplaatsingsaanvragen', where: { and: [{ tegenpartij: { equals: clubId } }, { status: { equals: 'wacht_tegenpartij' } }] }, overrideAccess: true }).catch(() => ({ totalDocs: 0 })),
    payload.count({ collection: 'lid-aanvragen', where: { club: { equals: clubId } }, overrideAccess: true }).catch(() => ({ totalDocs: 0 })),
    blancoBijClub(payload, clubId).catch(() => 0),
    namenGevraagd(payload, clubId).catch(() => 0),
  ])
  const open = facturen.filter((f) => f.beeld.open > 0)
  const vervallen = open.filter((f) => f.beeld.stand === 'vervallen').length
  const leden = [...toon.values()].flat().filter(aanTeVullen).length

  const taken: ClubTaak[] = [
    { sleutel: 'leden', recht: 'leden', href: '/club/leden', aantal: leden, dringend: 'oranje' },
    { sleutel: 'verplaatsen', recht: 'wedstrijden', href: '/club/verplaatsen', aantal: voorstellen.totalDocs, dringend: 'rood' },
    { sleutel: 'referendum', recht: 'leden', href: '/club/referendum', aantal: namen, dringend: 'oranje' },
    { sleutel: 'nieuwe-leden', recht: 'leden', href: '/club/nieuwe-leden', aantal: aanvragen.totalDocs, dringend: 'oranje' },
    { sleutel: 'attesten', recht: 'leden', href: '/club/attesten', aantal: attesten, dringend: 'oranje' },
    { sleutel: 'blessures', recht: 'leden', href: '/ongevallen', aantal: blessures.totalDocs, dringend: 'oranje' },
    { sleutel: 'boetes', recht: 'geld', href: '/club/boetes', aantal: boetes.totalDocs, dringend: 'rood' },
    { sleutel: 'facturen', recht: 'geld', href: '/club/facturen', aantal: open.length, dringend: vervallen ? 'rood' : 'oranje' },
  ]
  return taken.filter((t) => t.aantal > 0)
}
