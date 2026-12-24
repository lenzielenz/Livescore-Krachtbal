import Link from 'next/link'

import { FedIcon } from '@/components/fed-shell/FedIcon'
import { SiteHeader } from '@/components/SiteHeader'
import { isClubStaff, isFederationLevel, userClubId, userFollowedClubIds, userPlayerId, userTeamId, userTeamIds } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { appVoorId, grootteTekst } from '@/lib/app-downloads'
import { buildMatchState, clubLogoFit, clubLogoUrl } from '@/lib/match-engine'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnLidgeld } from '@/lib/lidgeld-server'
import { mijnFeedback } from '@/lib/feedback'
import { samenVoor } from '@/lib/samen'
import { mijnTrainingen } from '@/lib/training-komt'
import { eigenSpelers, komtSleutel, mijnVragen } from '@/lib/wie-komt'
import { snelItems } from '@/lib/platform-nav'
import { mijnPlatform } from '@/lib/platform-server'
import { reeksNaam, type Reeks } from '@/lib/reeksen'
import { TeamLogo } from '@/components/TeamLogo'
import { Samen } from '@/components/Samen'
import { formatDateBE } from '@/lib/datetime'
import { KomJe, type Vraag } from './KomJe'
import { Lidgeld } from './Lidgeld'
import { HubWedstrijd, type HubWedstrijdInfo } from './HubWedstrijd'
import './hub.css'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Mijn Krachtbal — Krachtbal Live' }

const scoreOf = async (payload: Awaited<ReturnType<typeof getPayloadClient>>, id: number) => {
  try {
    const st = await buildMatchState(payload, id)
    return { home: st.score.home, away: st.score.away }
  } catch {
    return null
  }
}

const relId = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  const n = Number(raw)
  return raw != null && Number.isFinite(n) ? n : null
}

// Volgende + laatste wedstrijd voor een set ploegen (club-breed = alle ploegen van de club, of
// net één specifieke ploeg voor een gepersonaliseerde kaart — zie "Mijn ploeg(en)" hieronder).
// Eerst de wedstrijden zonder relaties (licht), daarna enkel de ploegen van de twee gekozen
// wedstrijden mét club erbij, voor naam en logo.
async function nextLastForTeamIds(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  teamIds: number[],
): Promise<{ next: HubWedstrijdInfo | null; last: HubWedstrijdInfo | null }> {
  if (teamIds.length === 0) return { next: null, last: null }
  const ms = await payload
    .find({ collection: 'matches', where: { and: [{ or: [{ homeTeam: { in: teamIds } }, { awayTeam: { in: teamIds } }] }, competitionWhere()] }, sort: 'date', depth: 0, limit: 300 })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  const docs = ms.docs as Record<string, unknown>[]
  // Een wedstrijd die nu live is, gaat voor op de eerstvolgende geplande.
  const up = docs.find((m) => m.status === 'live') ?? docs.find((m) => m.status !== 'finished')
  const fin = docs
    .filter((m) => m.status === 'finished')
    .sort((a, b) => new Date(String(b.date ?? 0)).getTime() - new Date(String(a.date ?? 0)).getTime())[0]

  const gekozen = [up, fin].filter((m): m is Record<string, unknown> => Boolean(m))
  const ploegIds = [...new Set(gekozen.flatMap((m) => [relId(m.homeTeam), relId(m.awayTeam)]).filter((id): id is number => id != null))]
  const ploegen = ploegIds.length
    ? await payload.find({ collection: 'teams', where: { id: { in: ploegIds } }, depth: 1, limit: ploegIds.length }).catch(() => ({ docs: [] as Record<string, unknown>[] }))
    : { docs: [] as Record<string, unknown>[] }
  const eigen = new Set(teamIds)
  const ploeg = (v: unknown) => {
    const id = relId(v)
    const t = (ploegen.docs as Record<string, unknown>[]).find((d) => Number(d.id) === id)
    return { name: t ? String(t.name ?? '—') : '—', logoUrl: clubLogoUrl(t), logoFit: clubLogoFit(t), eigen: id != null && eigen.has(id) }
  }
  const info = async (m: Record<string, unknown> | undefined): Promise<HubWedstrijdInfo | null> => {
    if (!m) return null
    const id = Number(m.id)
    const status = String(m.status ?? 'scheduled')
    return {
      id,
      date: typeof m.date === 'string' ? m.date : null,
      status,
      home: ploeg(m.homeTeam),
      away: ploeg(m.awayTeam),
      score: status === 'finished' || status === 'live' ? await scoreOf(payload, id) : null,
    }
  }
  const [next, last] = await Promise.all([info(up), info(fin)])
  return { next, last }
}

export default async function HubPage() {
  const { user: me, blokken } = await mijnPlatform()
  const payload = await getPayloadClient()
  const heeftSpelers = eigenSpelers(me).length > 0
  const [wedstrijdVragen, trainingen, samen, feedback] = heeftSpelers
    ? await Promise.all([mijnVragen(payload, me).catch(() => []), mijnTrainingen(payload, me).catch(() => []), samenVoor(payload, me).catch(() => []), mijnFeedback(payload, me).catch(() => [])])
    : [[], [], [], []]
  const vragen: Vraag[] = [
    ...wedstrijdVragen.map((v) => ({ sleutel: komtSleutel(v.matchId, v.playerId), playerId: v.playerId, speler: v.speler, aftrap: v.aftrap, wat: `${v.thuis} – ${v.uit}`, training: false, antwoord: v.antwoord })),
    ...trainingen.map((t) => ({ sleutel: `${t.urenId}|${t.datum}|${t.playerId}`, playerId: t.playerId, speler: t.speler, aftrap: t.aftrap, wat: t.plaats ? `Training, ${t.plaats}` : 'Training', training: true, antwoord: t.antwoord })),
  ].sort((a, b) => a.aftrap.localeCompare(b.aftrap))
  const regelen = samen.filter((s) => s.isUit || s.taken.length).slice(0, 4)
  const lidgeld = me ? await mijnLidgeld(payload, eigenSpelers(me)).catch(() => []) : []
  const clubId = userClubId(me)
  // Account gekoppeld aan een speler-dossier? Dan tonen we de eigen ontwikkeling.
  const myPlayerId = userPlayerId(me)
  const isStaff = isClubStaff(me)
  const isFed = isFederationLevel(me)

  // Mijn club: naam + volgende wedstrijd + laatste uitslag. Koos je in je profiel één ploeg (of als
  // coach meteen meerdere, zie /profiel), dan personaliseren we dit naar precies die ploeg(en) i.p.v.
  // eender welke ploeg van de club te tonen — dezelfde ploegkeuze die ook het live-bord highlight.
  let club: { id: number; name: string; logoUrl: string | null; logoFit: ReturnType<typeof clubLogoFit> } | null = null
  let nextMatch: HubWedstrijdInfo | null = null
  let lastMatch: HubWedstrijdInfo | null = null
  let selectedTeams: { id: number; name: string; reeks: string | null; next: HubWedstrijdInfo | null; last: HubWedstrijdInfo | null }[] = []
  if (clubId != null) {
    const c = await payload.findByID({ collection: 'clubs', id: Number(clubId), depth: 1 }).catch(() => null)
    if (c) club = { id: c.id as number, name: String(c.name), logoUrl: clubLogoUrl({ club: c }), logoFit: clubLogoFit({ club: c }) }

    const soloTeamId = userTeamId(me)
    const multiTeamIds = userTeamIds(me)
    const selectedTeamIds = multiTeamIds.length > 0 ? multiTeamIds : soloTeamId != null && Number.isFinite(Number(soloTeamId)) ? [Number(soloTeamId)] : []

    if (selectedTeamIds.length > 0) {
      const teamsRes = await payload
        .find({ collection: 'teams', where: { id: { in: selectedTeamIds } }, sort: 'displayTitle', depth: 0, limit: selectedTeamIds.length, select: { name: true, reeks: true } })
        .catch(() => ({ docs: [] as { id: number; name?: string | null; reeks?: string | null }[] }))
      selectedTeams = await Promise.all(
        teamsRes.docs.map(async (t) => {
          const { next, last } = await nextLastForTeamIds(payload, [t.id as number])
          const reeks = typeof t.reeks === 'string' ? reeksNaam(t.reeks as Reeks) : null
          return { id: t.id as number, name: String(t.name ?? 'Ploeg'), reeks, next, last }
        }),
      )
    } else {
      const teamsRes = await payload.find({ collection: 'teams', where: { club: { equals: clubId } }, depth: 0, limit: 60 }).catch(() => ({ docs: [] as { id: number }[] }))
      const teamIds = teamsRes.docs.map((t) => t.id)
      const { next, last } = await nextLastForTeamIds(payload, teamIds)
      nextMatch = next
      lastMatch = last
    }
  }

  // Geen eigen club? Dan tonen we de club(s) die deze supporter koos te volgen (zie /registreren
  // "Alleen supporter" en /profiel) — snelle links i.p.v. de kale "stel je club in"-melding.
  let followedClubs: { id: number; name: string }[] = []
  if (clubId == null) {
    const followedIds = userFollowedClubIds(me)
    if (followedIds.length > 0) {
      const res = await payload
        .find({ collection: 'clubs', where: { id: { in: followedIds } }, depth: 0, sort: 'name', limit: followedIds.length, pagination: false })
        .catch(() => ({ docs: [] as { id: number; name: string }[] }))
      followedClubs = res.docs.map((c) => ({ id: c.id as number, name: String(c.name) }))
    }
  }

  // De Android-app om de score live in te vullen (Krachtbal Aantekenaar): versie en grootte uit het
  // APK-bestand zelf (lib/app-downloads.ts). Ontbreekt het bestand, dan blijft de kaart weg.
  const tafelApp = await appVoorId('aantekenaar').catch(() => null)

  // Laatste nieuws.
  const news = await payload
    .find({ collection: 'news', where: { published: { equals: true } }, sort: '-publishedAt', depth: 0, limit: 3 })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))

  return (
    <>
      <SiteHeader />
      <div className="site hub">
        <h1 className="page-title">🏠 <span className="brand">Mijn Krachtbal</span></h1>

        {vragen.length > 0 && <KomJe vragen={vragen} />}
        {regelen.length > 0 && (
          <section className="hub-sec">
            <h2 className="hub-h2">Vervoer &amp; taken</h2>
            <div className="hub-samen">{regelen.map((s) => <Samen key={`${s.matchId}|${s.teamId}`} s={s} kop />)}</div>
          </section>
        )}
        {lidgeld.length > 0 && <Lidgeld lijst={lidgeld} />}
        {feedback.length > 0 && (
          <section className="hub-sec">
            <h2 className="hub-h2">Van je coach</h2>
            <ul className="hub-fb">
              {feedback.slice(0, 5).map((f) => (
                <li key={f.id} className={f.soort}>
                  <span aria-hidden>{f.soort === 'top' ? '👍' : '🎯'}</span>
                  <div><p>{f.tekst}</p><small>{f.speler} · {f.door} · {formatDateBE(f.op, { day: 'numeric', month: 'short' })}</small></div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Jouw blokken: dezelfde als in de zijbalk (lib/platform-nav.ts). Krijg je er rechten bij, dan
            komt er een blok bij. Een gewone supporter heeft er geen en begint meteen bij zijn club. */}
        {blokken.length > 1 && (
          <section className="hub-sec">
            <div className="hub-blokken">
              {blokken
                .filter((b) => b.key !== 'jij')
                .map((b) => (
                  <div key={b.key} className={`hub-blok ${b.key}`}>
                    <Link href={b.href} className="hub-blok-kop">
                      <strong>{b.titel}</strong>
                    </Link>
                    <ul>
                      {snelItems(b).map((i) => (
                        <li key={i.key}>
                          <Link href={i.href} title={i.hint}>
                            <FedIcon naam={i.icon} /> {i.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Mijn club — gepersonaliseerd naar de ploeg(en) uit je profiel (zie /profiel "Mijn functie"
            / "Mijn ploeg(en)"); zonder gekozen ploeg valt dit terug op de club-brede wedstrijden. Elke
            rij springt bij een klik meteen naar de live wedstrijdpagina (/match/[id]). */}
        {club ? (
          <section className="hub-sec">
            <h2 className="hub-h2">Mijn wedstrijden</h2>
            <div className="hub-club">
              <div className="hub-club-head">
                <Link href={`/clubs/${club.id}`} className="hub-club-name">
                  <TeamLogo name={club.name} logoUrl={club.logoUrl} logoFit={club.logoFit} size={28} />
                  <span>{club.name}</span>
                </Link>
              </div>
              {selectedTeams.length > 0 ? (
                selectedTeams.map((t) => (
                  <div key={t.id} className="hub-ploeg">
                    <div className="hub-ploeg-kop">
                      <span className="hub-ploeg-naam">{t.name}</span>
                      {t.reeks && <span className="hub-ploeg-reeks">{t.reeks}</span>}
                    </div>
                    {t.next && <HubWedstrijd w={t.next} />}
                    {t.last && <HubWedstrijd w={t.last} />}
                    {!t.next && !t.last && <p className="hub-empty hub-ploeg-leeg">Nog geen wedstrijden.</p>}
                  </div>
                ))
              ) : (
                <div className="hub-ploeg">
                  {nextMatch && <HubWedstrijd w={nextMatch} />}
                  {lastMatch && <HubWedstrijd w={lastMatch} />}
                  {!nextMatch && !lastMatch && <p className="hub-empty hub-ploeg-leeg">Nog geen wedstrijden voor je club.</p>}
                </div>
              )}
            </div>
          </section>
        ) : followedClubs.length > 0 ? (
          <section className="hub-sec">
            <h2 className="hub-h2">Gevolgde clubs</h2>
            <div className="hub-tiles">
              {followedClubs.map((c) => (
                <Link key={c.id} href={`/clubs/${c.id}`} className="hub-tile">🛡️<span>{c.name}</span></Link>
              ))}
            </div>
            <p className="hub-empty"><Link href="/profiel">Aanpassen →</Link></p>
          </section>
        ) : (
          <section className="hub-sec">
            <h2 className="hub-h2">Mijn wedstrijden</h2>
            <p className="hub-empty">
              {me ? <Link href="/profiel">Kies je club →</Link> : <Link href="/inloggen">Inloggen →</Link>}
            </p>
          </section>
        )}

        {/* De app om de score live in te vullen: rechtstreeks het APK-bestand downloaden, met de
            uitleg (installeren, controlegetal, de federatie-app) op /app. */}
        {tafelApp && (
          <section className="hub-sec">
            <h2 className="hub-h2">Score live invullen</h2>
            <div className="hub-app">
              <span className="hub-app-icoon" aria-hidden>📱</span>
              <div className="hub-app-tekst">
                <strong>{tafelApp.naam}</strong>
                <small>
                  Android · versie {tafelApp.versie} · {grootteTekst(tafelApp.grootte)}
                </small>
              </div>
              <div className="hub-app-knoppen">
                <a className="hub-app-download" href={`/api/app/${tafelApp.id}`} download={tafelApp.bestand}>
                  ⬇ Download
                </a>
                <Link href="/app" className="hub-app-uitleg">Hulp</Link>
              </div>
            </div>
          </section>
        )}

        {/* Kantinescherm, Veldscherm, Ideeënbus en Zo werkt het — verhuisd van de menubalk naartoe hier: het
            zijn geen "leesvoer" zoals Weekoverzicht/Nieuws (die staan bij Ontdekken), maar directe
            hulpmiddelen die bij je eigen startpagina horen. Altijd zichtbaar, ook uitgelogd, want
            deze pagina zelf blokkeert niet op een account. */}
        <section className="hub-sec">
          <h2 className="hub-h2">Krachtbal-tools</h2>
          <div className="hub-tiles hub-tiles-4">
            {/* Kantinescherm voor iedereen: een supporter stelt er zijn eigen tv-scherm samen. Het
                veldscherm koppelen is clubwerk: enkel voor de clubstaf en de federatie. */}
            <Link href="/kantine" className="hub-tile">📺<span>Kantinescherm</span></Link>
            {(isStaff || isFed) && <Link href="/club/veldscherm" className="hub-tile">🏟️<span>Veldscherm</span></Link>}
            <Link href="/ideeenbus" className="hub-tile">💡<span>Ideeënbus</span></Link>
            <Link href="/uitleg" className="hub-tile">🎓<span>Zo werkt het</span></Link>
          </div>
        </section>

        {/* Mijn ontwikkeling — enkel als het account aan een speler gekoppeld is. */}
        {myPlayerId != null && (
          <section className="hub-sec">
            <h2 className="hub-h2">Mijn ontwikkeling</h2>
            <div className="hub-tiles">
              <Link href="/ontwikkeling" className="hub-tile">📈<span>Skill &amp; Fame</span></Link>
            </div>
          </section>
        )}

        {/* Mijn profiel & seizoen — alles wat persoonlijk aan dit account hangt: instellingen,
            gamification en de eigen seizoensverhalen. Wat al via de hoofdnavigatie bereikbaar is
            (stand, tornooien, nieuws, ...) staat daar en wordt hier niet gedupliceerd. */}
        {me && (
          <section className="hub-sec">
            <h2 className="hub-h2">Mijn profiel &amp; seizoen</h2>
            <div className="hub-tiles">
              <Link href="/profiel" className="hub-tile">👤<span>Mijn profiel</span></Link>
              <Link href="/profiel/paspoort" className="hub-tile">🎟️<span>Paspoort</span></Link>
              <Link href="/profiel/badges" className="hub-tile">🏅<span>Badges</span></Link>
              <Link href="/profiel/scorecard" className="hub-tile">🃏<span>Scorecard</span></Link>
              <Link href="/pronostiek" className="hub-tile">🔮<span>Pronostiek</span></Link>
              <Link href="/fans" className="hub-tile">📣<span>Supporters</span></Link>
              <Link href="/wrapped" className="hub-tile">🎁<span>Wrapped</span></Link>
              <Link href="/weekendplan" className="hub-tile">📲<span>Weekendplan</span></Link>
            </div>
          </section>
        )}

        {/* Laatste nieuws */}
        {news.docs.length > 0 && (
          <section className="hub-sec">
            <h2 className="hub-h2">Laatste nieuws</h2>
            <div className="hub-news">
              {news.docs.map((n) => (
                <Link key={(n as { id: number }).id} href={`/nieuws/${(n as { id: number }).id}`} className="hub-news-item">
                  <span className="hub-news-title">{String((n as { title?: unknown }).title ?? '')}</span>
                  {Boolean((n as { excerpt?: unknown }).excerpt) && <span className="hub-news-ex">{String((n as { excerpt?: unknown }).excerpt)}</span>}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
