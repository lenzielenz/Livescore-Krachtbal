import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, userClubId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { knipjesTekst, vastspelenVoorClub } from '@/lib/competitieregels'
import { emailVanaf } from '@/lib/registratie-server'
import { clubFunctiesVan, functieTeamIds } from '@/lib/club-functies'
import { isLedenFilter } from '@/lib/leden-lijst'
import { wachtFuncties } from '@/lib/lid-functies'
import { geslachtVanReeks } from '@/lib/balgewicht'
import { eigenPloegen } from '@/lib/ploegen-verdelen'
import type { Reeks } from '@/lib/reeksen'
import { huidigSeizoen } from '@/lib/uitlening'
import { ClubLeden } from './ClubLeden'
import type { ClubLid } from './leden-types'
import '@/components/namenlijst.css'
import './club-leden.css'

export const dynamic = 'force-dynamic'

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}
const dag = (v: unknown) => (v ? new Date(String(v)).toISOString().slice(0, 10) : '')

// De leden van de eigen club, ook als het er 500 zijn: een lijst met één regel per naam. Een lid open je om zijn functie,
// gegevens en keuring in te vullen en in te dienen. ?toon=todo opent een filter, ?lid=12 meteen dat lid.
export default async function ClubLedenPage({ searchParams }: { searchParams: Promise<{ toon?: string; lid?: string }> }) {
  const vraag = await searchParams
  const me = await getAuthUser()
  const clubId = userClubId(me)
  const mag = hasRole(me, 'club-beheerder', 'club-medewerker') && clubId != null

  if (!mag) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site site-breed">
          <h1 className="page-title">Leden</h1>
          <p className="empty">
            {me ? 'Enkel de staf van een club (met een club aan het account) beheert de leden.' : 'Log in als clubverantwoordelijke.'}{' '}
            {!me && <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link>}
          </p>
        </div>
      </>
    )
  }

  const payload = await getPayloadClient()
  const [club, teamsRes] = await Promise.all([
    payload.findByID({ collection: 'clubs', id: clubId, depth: 0 }).catch(() => null),
    payload.find({
      collection: 'teams',
      where: { and: [{ club: { equals: clubId } }, { analyseOnly: { not_equals: true } }] },
      sort: 'name',
      depth: 0,
      limit: 200,
      pagination: false,
    }),
  ])
  // Elke ploeg heet zoals de club; pas de reeks zegt welke het is.
  const teams = eigenPloegen(teamsRes.docs).map((t) => {
    const g = geslachtVanReeks(t.reeks as Reeks | null)
    return { ...t, voor: g === 'heren' ? ('m' as const) : g === 'dames' ? ('v' as const) : null }
  })
  const playersRes = teams.length
    ? await payload.find({
        collection: 'players',
        where: { team: { in: teams.map((t) => t.id) } },
        sort: 'name',
        depth: 1,
        limit: 3000,
        pagination: false,
        overrideAccess: true,
      })
    : { docs: [] }

  // Wie heeft al een login (account gekoppeld aan het dossier), welke jeugdspeler een ouder met login?
  // En wie heeft een open aanvraag voor een medische kaart?
  const spelerIds = playersRes.docs.map((p) => Number(p.id))
  const [accounts, ouders, aanvragen, vanaf, { startJaar }] = await Promise.all([
    spelerIds.length
      ? payload.find({ collection: 'users', where: { player: { in: spelerIds } }, depth: 0, limit: 3000, pagination: false, overrideAccess: true })
      : { docs: [] },
    spelerIds.length
      ? payload.find({ collection: 'users', where: { kinderen: { in: spelerIds } }, depth: 0, limit: 3000, pagination: false, overrideAccess: true })
      : { docs: [] },
    spelerIds.length
      ? payload.find({
          collection: 'medische-kaart-aanvragen',
          where: { and: [{ player: { in: spelerIds } }, { status: { equals: 'aangevraagd' } }] },
          depth: 0,
          limit: 3000,
          pagination: false,
          overrideAccess: true,
        })
      : { docs: [] },
    emailVanaf(payload),
    huidigSeizoen(payload),
  ])
  const vast = await vastspelenVoorClub(payload, Number(clubId)).catch(() => null)
  const loginVan = new Map(accounts.docs.map((u) => [relId(u.player), u]))
  const ouderVan = new Map<number, { id: number; email: string }>()
  for (const u of ouders.docs) {
    for (const k of Array.isArray(u.kinderen) ? u.kinderen : []) {
      const kid = relId(k)
      if (kid != null && !ouderVan.has(kid)) ouderVan.set(kid, { id: Number(u.id), email: String(u.email ?? '') })
    }
  }
  const kaartOpen = new Set(aanvragen.docs.map((a) => relId(a.player)))

  const leden: ClubLid[] = playersRes.docs.map((p) => {
    const account = loginVan.get(Number(p.id))
    const wacht = wachtFuncties(p)
    const attest = p.medischAttestBestand && typeof p.medischAttestBestand === 'object' ? p.medischAttestBestand : null
    return {
      id: Number(p.id),
      teamId: relId(p.team) ?? 0,
      naam: String(p.name ?? ''),
      voornaam: String(p.voornaam ?? ''),
      achternaam: String(p.achternaam ?? ''),
      birthDate: dag(p.birthDate),
      geslacht: String(p.geslacht ?? ''),
      soortLid: String(p.soortLid ?? 'speler'),
      shirtNumber: Number(p.shirtNumber ?? 0),
      medischeKeuringOp: dag(p.medischeKeuringOp),
      attestUrl: attest?.filename ? `/api/medische-attesten/file/${encodeURIComponent(String(attest.filename))}` : null,
      registratieStatus: String(p.registratieStatus ?? ''),
      afkeurReden: String(p.afkeurReden ?? ''),
      vergunningsstatus: String(p.vergunningsstatus ?? 'geen'),
      medischAttest: Boolean(p.medischAttest),
      actief: p.actief !== false,
      email: String(p.email ?? ''),
      login: account ? { id: Number(account.id), email: String(account.email ?? '') } : null,
      functies: account ? clubFunctiesVan(account) : wacht.functies,
      functieTeams: account ? [...functieTeamIds(account)].map(Number) : wacht.teams,
      ouderEmail: String(p.ouderEmail ?? ''),
      ouder2Email: String(p.ouder2Email ?? ''),
      ouder: ouderVan.get(Number(p.id)) ?? null,
      kaartOpen: kaartOpen.has(Number(p.id)),
      knipjes: knipjesTekst(vast?.get(Number(p.id))),
    }
  })

  // De ouders, zoals ze op de fiches van hun kinderen staan; de naam komt van hun account.
  const perOuder = new Map<string, { email: string; naam: string; kinderen: number[] }>()
  const ouderNaam = new Map(ouders.docs.map((u) => [String(u.email ?? '').toLowerCase(), String(u.name ?? '')]))
  for (const l of leden) {
    for (const e of new Set([l.ouderEmail, l.ouder2Email].map((x) => x.trim().toLowerCase()).filter(Boolean))) {
      const o = perOuder.get(e) ?? { email: e, naam: ouderNaam.get(e) ?? '', kinderen: [] }
      o.kinderen.push(l.id)
      perOuder.set(e, o)
    }
  }
  const ouderLijst = [...perOuder.values()].sort((a, b) => (a.naam || a.email).localeCompare(b.naam || b.email, 'nl'))

  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">
          Leden <span className="cl-club">{String(club?.name ?? '')}</span>
        </h1>
        {teams.length === 0 ? (
          <p className="empty">Je club heeft nog geen ploegen. Vraag de federatie om je ploegen aan te maken.</p>
        ) : (
          <ClubLeden
            teams={teams}
            leden={leden}
            ouders={ouderLijst}
            startJaar={startJaar}
            emailVanaf={vanaf}
            beheert={hasRole(me, 'club-beheerder')}
            begin={{ filter: isLedenFilter(vraag.toon) ? vraag.toon : 'alle', lid: Number(vraag.lid) || null }}
          />
        )}
      </div>
    </>
  )
}
