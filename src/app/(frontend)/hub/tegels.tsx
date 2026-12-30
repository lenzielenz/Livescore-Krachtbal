import Link from 'next/link'
import type { ReactNode } from 'react'

import Ic from '@/components/Ic'
import { FedIcon } from '@/components/fed-shell/FedIcon'
import { Kanban } from '@/components/Kanban'
import { KiesClub } from '@/components/KiesClub'
import { Samen } from '@/components/Samen'
import { TeamLogo } from '@/components/TeamLogo'
import { tellingen, KOLOMMEN } from '@/lib/aanvragen-bord'
import {
  userClubId,
  userFollowedClubIds,
  userOfficialId,
  userTeamId,
  userTeamIds,
} from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { appVoorId, grootteTekst } from '@/lib/app-downloads'
import { belangrijkVoorMij, overzicht } from '@/lib/berichten'
import { laadBord } from '@/lib/borden'
import { clubKeuzes } from '@/lib/club-keuzes'
import { functieTeamIds } from '@/lib/club-functies'
import { clubTaken } from '@/lib/club-taken'
import { formatDateBE } from '@/lib/datetime'
import { aanvragenLijst } from '@/lib/federatie-aanvragen'
import { federatieTaken } from '@/lib/federatie-dashboard'
import { mijnFeedback } from '@/lib/feedback'
import { IN_PLOEG } from '@/lib/indeling'
import { mijnLidgeld } from '@/lib/lidgeld-server'
import { buildMatchState, clubLogoFit, clubLogoUrl } from '@/lib/match-engine'
import type { getPayloadClient } from '@/lib/payload-client'
import { snelItems, type PlatformBlok } from '@/lib/platform-nav'
import { reeksNaam, type Reeks } from '@/lib/reeksen'
import { samenVoor } from '@/lib/samen'
import { mijnAanduidingen } from '@/lib/sr-aanduiding'
import { mijnTrainingen } from '@/lib/training-komt'
import { eigenSpelers, komtSleutel, mijnVragen } from '@/lib/wie-komt'
import { mijnVerlengingen } from '@/lib/verlengen'
import { Belangrijk } from './Belangrijk'
import { Blijf } from './Blijf'
import { HubWedstrijd, type HubWedstrijdInfo } from './HubWedstrijd'
import { IkFluit } from './IkFluit'
import { KomJe, type Vraag } from './KomJe'
import { Lidgeld } from './Lidgeld'

// De inhoud van de levende tegels op Start (welke er zijn: lib/dashboard.ts). Elke tegel haalt enkel op wat ze
// zelf toont, en enkel als iemand ze op zijn Start heeft staan. `null` = nu niets te tonen: de tegel blijft weg.

type Ctx = {
  payload: Awaited<ReturnType<typeof getPayloadClient>>
  me: unknown
  blokken: PlatformBlok[]
}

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

/** Koos iemand geen ploeg, dan volgt ze uit wat hij doet: hij leidt ze, of hij (of zijn kind) speelt er. */
async function ploegenVanMij(payload: Awaited<ReturnType<typeof getPayloadClient>>, me: unknown): Promise<number[]> {
  const leidt = [...functieTeamIds(me)].map(Number)
  const spelers = eigenSpelers(me)
  if (!spelers.length) return leidt
  const res = await payload.find({ collection: 'players', where: { and: [{ id: { in: spelers } }, { soortLid: { not_equals: 'lid' } }, { actief: { not_equals: false } }, ...IN_PLOEG] }, select: { team: true }, depth: 0, limit: 20, overrideAccess: true }).catch(() => ({ docs: [] as { team?: unknown }[] }))
  return [...new Set([...leidt, ...res.docs.map((p) => relId(p.team)).filter((x): x is number => x != null)])]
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
    .find({
      collection: 'matches',
      where: {
        and: [
          { or: [{ homeTeam: { in: teamIds } }, { awayTeam: { in: teamIds } }] },
          competitionWhere(),
        ],
      },
      sort: 'date',
      depth: 0,
      limit: 300,
    })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  const docs = ms.docs as Record<string, unknown>[]
  // Een wedstrijd die nu live is, gaat voor op de eerstvolgende geplande.
  // Een oude wedstrijd zonder uitslag is niet de volgende.
  const vanaf = Date.now() - 12 * 3_600_000
  const up = docs.find((m) => m.status === 'live') ?? docs.find((m) => m.status !== 'finished' && new Date(String(m.date ?? 0)).getTime() > vanaf)
  const fin = docs
    .filter((m) => m.status === 'finished')
    .sort(
      (a, b) => new Date(String(b.date ?? 0)).getTime() - new Date(String(a.date ?? 0)).getTime(),
    )[0]

  const gekozen = [up, fin].filter((m): m is Record<string, unknown> => Boolean(m))
  const ploegIds = [
    ...new Set(
      gekozen
        .flatMap((m) => [relId(m.homeTeam), relId(m.awayTeam)])
        .filter((id): id is number => id != null),
    ),
  ]
  const ploegen = ploegIds.length
    ? await payload
        .find({
          collection: 'teams',
          where: { id: { in: ploegIds } },
          depth: 1,
          limit: ploegIds.length,
        })
        .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    : { docs: [] as Record<string, unknown>[] }
  const eigen = new Set(teamIds)
  const ploeg = (v: unknown) => {
    const id = relId(v)
    const t = (ploegen.docs as Record<string, unknown>[]).find((d) => Number(d.id) === id)
    return {
      name: t ? String(t.name ?? '—') : '—',
      logoUrl: clubLogoUrl(t),
      logoFit: clubLogoFit(t),
      eigen: id != null && eigen.has(id),
    }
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

const Sectie = ({ titel, children }: { titel: string; children: ReactNode }) => (
  <section className="hub-sec">
    <h2 className="hub-h2">{titel}</h2>
    {children}
  </section>
)

async function komJe({ payload, me }: Ctx) {
  const [wedstrijden, trainingen] = await Promise.all([
    mijnVragen(payload, me).catch(() => []),
    mijnTrainingen(payload, me).catch(() => []),
  ])
  const vragen: Vraag[] = [
    ...wedstrijden.map((v) => ({
      sleutel: komtSleutel(v.matchId, v.playerId),
      playerId: v.playerId,
      speler: v.speler,
      aftrap: v.aftrap,
      wat: `${v.thuis} – ${v.uit}`,
      training: false,
      antwoord: v.antwoord,
    })),
    ...trainingen.map((t) => ({
      sleutel: `${t.urenId}|${t.datum}|${t.playerId}`,
      playerId: t.playerId,
      speler: t.speler,
      aftrap: t.aftrap,
      wat: t.plaats ? `Training, ${t.plaats}` : 'Training',
      training: true,
      antwoord: t.antwoord,
    })),
  ].sort((a, b) => a.aftrap.localeCompare(b.aftrap))
  return vragen.length ? <KomJe vragen={vragen} /> : null
}

async function vervoer({ payload, me }: Ctx) {
  const lijst = (await samenVoor(payload, me)).filter((s) => s.isUit || s.taken.length).slice(0, 4)
  return lijst.length ? (
    <Sectie titel="Vervoer & taken">
      <div className="hub-samen">
        {lijst.map((s) => (
          <Samen key={`${s.matchId}|${s.teamId}`} s={s} kop />
        ))}
      </div>
    </Sectie>
  ) : null
}

async function lidgeld({ payload, me }: Ctx) {
  const lijst = await mijnLidgeld(payload, eigenSpelers(me))
  return lijst.length ? <Lidgeld lijst={lijst} /> : null
}

async function coach({ payload, me }: Ctx) {
  const feedback = await mijnFeedback(payload, me)
  return feedback.length ? (
    <Sectie titel="Van je coach">
      <ul className="hub-fb">
        {feedback.slice(0, 5).map((f) => (
          <li key={f.id} className={f.soort}>
            <span aria-hidden><Ic>{f.soort === 'top' ? '👍' : '🎯'}</Ic></span>
            <div>
              <p>{f.tekst}</p>
              <small>
                {f.speler} · {f.door} · {formatDateBE(f.op, { day: 'numeric', month: 'short' })}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </Sectie>
  ) : null
}

async function fluiten({ payload, me }: Ctx) {
  const id = Number(userOfficialId(me as never))
  if (!id) return null
  const lijst = await mijnAanduidingen(payload, id)
  return (
    <section className="db-kaart">
      <h2>
        <FedIcon naam="fluiten" /> Ik fluit
      </h2>
      <IkFluit lijst={lijst} />
      {!lijst.length && (
        <Link href="/scheidsrechter/portaal?tab=vrij" className="db-rij">
          Bekijk de vrije wedstrijden
        </Link>
      )}
    </section>
  )
}

type Doen = { sleutel: string; titel: string; aantal: number; dringend: string; href: string }
function Doen({ titel, lijst }: { titel: string; lijst: Doen[] }) {
  return (
    <section className="db-kaart">
      <h2>
        <FedIcon naam="oefeningen" /> {titel}
      </h2>
      {lijst.slice(0, 6).map((t) => (
        <Link key={t.sleutel} href={t.href} className="db-rij">
          <span>{t.titel}</span>
          <b className={t.dringend}>{t.aantal}</b>
        </Link>
      ))}
      {!lijst.length && <span className="db-rij"><Ic>✓</Ic> Alles gedaan</span>}
    </section>
  )
}

async function doenClub({ payload, me, blokken }: Ctx) {
  const club = userClubId(me as never)
  if (club == null) return null
  const items = blokken.flatMap((b) => b.groepen.flatMap((g) => g.items))
  const lijst = (await clubTaken(payload, club)).map((t) => ({
    ...t,
    titel: items.find((i) => i.href.split('?')[0] === t.href.split('?')[0])?.label ?? t.sleutel,
  }))
  return <Doen titel="Te doen: club" lijst={lijst} />
}

async function doenFederatie({ payload }: Ctx) {
  return (
    <Doen
      titel="Te doen: federatie"
      lijst={(await federatieTaken(payload)).filter((t) => t.aantal > 0)}
    />
  )
}

async function aanvragen({ payload }: Ctx) {
  const t = tellingen(await aanvragenLijst(payload)) as unknown as Record<string, number>
  return (
    <section className="db-kaart">
      <h2>
        <FedIcon naam="bord" /> Aanvragen
      </h2>
      <div className="db-vier">
        {KOLOMMEN.filter((k) => k.key !== 'klaar').map((k) => (
          <Link key={k.key} href="/federatie/aanvragen">
            <b>{t[k.key] ?? 0}</b>
            <small>{k.titel}</small>
          </Link>
        ))}
      </div>
    </section>
  )
}

function blok({ blokken }: Ctx, key: string) {
  const b = blokken.find((x) => x.key === key)
  return b ? (
    <div className={`hub-blok ${b.key}`}>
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
  ) : null
}

async function wedstrijden({ payload, me: wie, blokken }: Ctx) {
  const me = wie as Parameters<typeof userClubId>[0]
  const clubId = userClubId(me)
  // De federatie zonder eigen club heeft hier niets te kiezen.
  if (clubId == null && blokken.some((b) => b.key === 'federatie') && !userFollowedClubIds(me).length) return null

  // Mijn club: naam + volgende wedstrijd + laatste uitslag. Koos je in je profiel één ploeg (of als
  // coach meteen meerdere, zie /profiel), dan personaliseren we dit naar precies die ploeg(en) i.p.v.
  // eender welke ploeg van de club te tonen — dezelfde ploegkeuze die ook het live-bord highlight.
  let club: {
    id: number
    name: string
    logoUrl: string | null
    logoFit: ReturnType<typeof clubLogoFit>
  } | null = null
  let nextMatch: HubWedstrijdInfo | null = null
  let lastMatch: HubWedstrijdInfo | null = null
  let selectedTeams: {
    id: number
    name: string
    reeks: string | null
    next: HubWedstrijdInfo | null
    last: HubWedstrijdInfo | null
  }[] = []
  if (clubId != null) {
    const c = await payload
      .findByID({ collection: 'clubs', id: Number(clubId), depth: 1 })
      .catch(() => null)
    if (c)
      club = {
        id: c.id as number,
        name: String(c.name),
        logoUrl: clubLogoUrl({ club: c }),
        logoFit: clubLogoFit({ club: c }),
      }

    const soloTeamId = userTeamId(me)
    const multiTeamIds = userTeamIds(me)
    const selectedTeamIds =
      multiTeamIds.length > 0
        ? multiTeamIds
        : soloTeamId != null && Number.isFinite(Number(soloTeamId))
          ? [Number(soloTeamId)]
          : await ploegenVanMij(payload, me)

    if (selectedTeamIds.length > 0) {
      const teamsRes = await payload
        .find({
          collection: 'teams',
          where: { id: { in: selectedTeamIds } },
          sort: 'displayTitle',
          depth: 0,
          limit: selectedTeamIds.length,
          select: { name: true, reeks: true },
        })
        .catch(() => ({
          docs: [] as { id: number; name?: string | null; reeks?: string | null }[],
        }))
      selectedTeams = await Promise.all(
        teamsRes.docs.map(async (t) => {
          const { next, last } = await nextLastForTeamIds(payload, [t.id as number])
          const reeks = typeof t.reeks === 'string' ? reeksNaam(t.reeks as Reeks) : null
          return { id: t.id as number, name: String(t.name ?? 'Ploeg'), reeks, next, last }
        }),
      )
    } else {
      const teamsRes = await payload
        .find({ collection: 'teams', where: { club: { equals: clubId } }, depth: 0, limit: 60 })
        .catch(() => ({ docs: [] as { id: number }[] }))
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
        .find({
          collection: 'clubs',
          where: { id: { in: followedIds } },
          depth: 0,
          sort: 'name',
          limit: followedIds.length,
          pagination: false,
        })
        .catch(() => ({ docs: [] as { id: number; name: string }[] }))
      followedClubs = res.docs.map((c) => ({ id: c.id as number, name: String(c.name) }))
    }
  }

  return club ? (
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
              {!t.next && !t.last && (
                <p className="hub-empty hub-ploeg-leeg">Nog geen wedstrijden.</p>
              )}
            </div>
          ))
        ) : (
          <div className="hub-ploeg">
            {nextMatch && <HubWedstrijd w={nextMatch} />}
            {lastMatch && <HubWedstrijd w={lastMatch} />}
            {!nextMatch && !lastMatch && (
              <p className="hub-empty hub-ploeg-leeg">Nog geen wedstrijden voor je club.</p>
            )}
          </div>
        )}
      </div>
    </section>
  ) : followedClubs.length > 0 ? (
    <section className="hub-sec">
      <h2 className="hub-h2">Gevolgde clubs</h2>
      <div className="hub-tiles">
        {followedClubs.map((c) => (
          <Link key={c.id} href={`/clubs/${c.id}`} className="hub-tile">
            <Ic>🛡️</Ic><span>{c.name}</span>
          </Link>
        ))}
      </div>
      <p className="hub-empty">
        <Link href="/profiel">Aanpassen</Link>
      </p>
    </section>
  ) : (
    <section className="hub-sec">
      <h2 className="hub-h2">Mijn wedstrijden</h2>
      {me ? (
        <KiesClub clubs={await clubKeuzes(payload)} />
      ) : (
        <p className="hub-empty">
          <Link href="/inloggen">Inloggen</Link>
        </p>
      )}
    </section>
  )
}

async function app() {
  // De Android-app om de score live in te vullen: versie en grootte uit het APK-bestand zelf
  // (lib/app-downloads.ts). Ontbreekt het bestand, dan blijft de tegel weg.
  const tafelApp = await appVoorId('aantekenaar')
  return tafelApp ? (
    <Sectie titel="Score live invullen">
      <div className="hub-app">
        <span className="hub-app-icoon" aria-hidden>
          <Ic>📱</Ic>
        </span>
        <div className="hub-app-tekst">
          <strong>{tafelApp.naam}</strong>
          <small>
            Android · versie {tafelApp.versie} · {grootteTekst(tafelApp.grootte)}
          </small>
        </div>
        <div className="hub-app-knoppen">
          <a
            className="hub-app-download"
            href={`/api/app/${tafelApp.id}`}
            download={tafelApp.bestand}
          >
            <Ic>⬇</Ic> Download
          </a>
          <Link href="/app" className="hub-app-uitleg">
            Hulp
          </Link>
        </div>
      </div>
    </Sectie>
  ) : null
}

async function nieuws({ payload }: Ctx) {
  const news = await payload.find({
    collection: 'news',
    where: { published: { equals: true } },
    sort: '-publishedAt',
    depth: 0,
    limit: 3,
  })
  return news.docs.length ? (
    <Sectie titel="Laatste nieuws">
      <div className="hub-news">
        {news.docs.map((n) => (
          <Link
            key={(n as { id: number }).id}
            href={`/nieuws/${(n as { id: number }).id}`}
            className="hub-news-item"
          >
            <span className="hub-news-title">{String((n as { title?: unknown }).title ?? '')}</span>
            {Boolean((n as { excerpt?: unknown }).excerpt) && (
              <span className="hub-news-ex">{String((n as { excerpt?: unknown }).excerpt)}</span>
            )}
          </Link>
        ))}
      </div>
    </Sectie>
  ) : null
}

async function bord({ payload, me }: Ctx, id: number) {
  const b = await laadBord(payload, me as { id?: unknown }, id)
  return b ? (
    <section className="db-kaart">
      <Kanban key={b.id} begin={b} />
    </section>
  ) : null
}

async function berichten({ payload, me }: Ctx) {
  const alle = await overzicht(payload, me as { id?: unknown })
  const lijst = alle.filter((g) => g.laatste)
  // Een gewoon lid leest enkel mee: staat er nog niets, dan valt er ook niets te doen.
  if (!lijst.length && !alle.some((g) => g.schrijven)) return null
  const nieuw = lijst.filter((g) => g.nieuw).length
  return (
    <section className="db-kaart">
      <h2>
        <FedIcon naam="berichten" /> Berichten {nieuw > 0 && <b>{nieuw} nieuw</b>}
      </h2>
      {lijst.slice(0, 4).map((g) => (
        <Link key={g.sleutel} href={`/berichten?g=${encodeURIComponent(g.sleutel)}`} className="db-rij">
          <span>
            {g.titel}
            <small>
              {g.laatste!.wie}: {g.laatste!.tekst}
            </small>
          </span>
          {g.nieuw && <b className="oranje">●</b>}
        </Link>
      ))}
      {!lijst.length && (
        <Link href="/berichten" className="db-rij">
          Schrijf je ploeg of je club
        </Link>
      )}
    </section>
  )
}

async function blijf({ payload, me }: Ctx) {
  const lijst = await mijnVerlengingen(payload, me)
  return lijst.length ? <Blijf lijst={lijst} /> : null
}

async function belangrijk({ payload, me }: Ctx) {
  const lijst = await belangrijkVoorMij(payload, me as { id?: unknown })
  return lijst.length ? <Belangrijk lijst={lijst} /> : null
}

const LIVE: Record<string, (c: Ctx) => Promise<ReactNode>> = {
  belangrijk,
  blijf,
  kom: komJe,
  vervoer,
  lidgeld,
  coach,
  fluiten,
  berichten,
  'doen-club': doenClub,
  'doen-federatie': doenFederatie,
  aanvragen,
  wedstrijden,
  app,
  nieuws,
}

/** De inhoud van één tegel. Gaat er iets mis, dan valt enkel die tegel weg. */
export async function tegelInhoud(k: string, c: Ctx): Promise<ReactNode> {
  try {
    if (k.startsWith('blok-')) return blok(c, k.slice(5))
    if (k.startsWith('bord-')) return await bord(c, Number(k.slice(5)))
    return (await LIVE[k]?.(c)) ?? null
  } catch (err) {
    console.error('[start]', k, err)
    return null
  }
}
