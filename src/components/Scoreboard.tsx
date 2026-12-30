'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'

import type { MatchState, TimelineItem } from '@/lib/match-engine'
import { isAdultReeks, type KrachtbalKleur, type Reeks } from '@/lib/reeksen'
import { ClubColorBlast } from '@/components/ClubColorBlast'
import { MomentumChart } from '@/app/(frontend)/analyse/[id]/MomentumChart'
import { reactieBeeld, Supporters, type ReactieNaam } from '@/components/supporters/Supporters'
import { TeamLogo } from '@/components/TeamLogo'
import { WinProbability } from '@/components/WinProbability'
import { clubkleurInThema, DEFAULT_AWAY_COLOR, DEFAULT_HOME_COLOR, inkOn } from '@/lib/club-colors'
import type { Beeld, Bericht } from '@/lib/supporters'
import { extraMinuten, speeltTotMinuut } from '@/lib/speeltijd'
import { goalPointsFromLabel, goalScorerFromLabel, useLiveStream, useViewerId } from '@/lib/use-live-stream'
import { fotoVensterOpen, isTribuneOpen, TRIBUNE_GRACE_MS } from '@/lib/tribune'
import { fmtClock, useLiveClock } from '@/lib/use-live-clock'
import './scoreboard.css'

type Side = 'home' | 'away'

type Goal = { key: number; side: Side; team: string; points: number; scorer: string | null }
// Eén "deeltje" van een emoji-uitbarsting: start (ox/oy) op de ingedrukte knop, spat dan uiteen
// (tx/ty) en dwarrelt al draaiend omhoog. Eigen schaal/duur per deeltje voor een levendige zwerm.
type FloatItem = {
  key: number
  name: ReactieNaam
  ox: number
  oy: number
  tx: number
  ty: number
  rot: number
  sc: number
  dur: number
  delay: number
  big: boolean
}
const rnd = (min: number, max: number) => min + Math.random() * (max - min)

// Toegelaten reacties (komt overeen met de server-whitelist in match-channel.ts). 'rocket' = de rugworp: die vuurt
// een viering over het hele scherm af.
const REACTIE = new Set<string>(['clap', 'fire', 'heart', 'goal', 'wow', 'rocket'])

export function Scoreboard({
  matchId,
  initial,
  halfSeconds,
  ratePerMin,
  ballKleur = 'wit',
  canChat = false,
  myUserId = null,
  initialReactions,
  initialShouts,
  beheer = false,
  canPostInstant = false,
  photoButtonOpen = canPostInstant,
  initialInstants,
  momentumGoals,
  momentumTimeouts,
  onderMomentum,
}: {
  matchId: number
  initial: { state: MatchState; timeline: TimelineItem[] }
  /** Helftduur (sec), afgeleid uit de reeks — voor de live winstkans. */
  halfSeconds: number
  /** Verwachte punten/ploeg/min — voor de live winstkans. */
  ratePerMin: number
  /** Categoriekleur van de krachtbal (dames rood, heren wit, U12/U14 geel, U16/U18 blauw). */
  ballKleur?: KrachtbalKleur
  /** Mag de bezoeker live shoutouts plaatsen? (enkel ingelogd) */
  canChat?: boolean
  /** Id van de ingelogde bezoeker (null = niet ingelogd) — bepaalt welke berichten "van mij" zijn
      (bewerken) en of de like-knop al actief staat. */
  myUserId?: number | null
  /** Reeds bewaarde emoji-tellers (server-side), zodat ze meteen zichtbaar zijn voor iedereen. */
  initialReactions?: Record<string, number>
  /** Reeds bewaarde shoutouts (server-side), zodat de tribune meteen gevuld is voor iedereen. */
  initialShouts?: Bericht[]
  /** De federatie mag berichten en foto's van anderen weghalen. */
  beheer?: boolean
  /** Mag de bezoeker een foto in de tribune plaatsen? (ingelogd + volwassen reeks + tribune open) */
  canPostInstant?: boolean
  /** Staat het foto-venster open, los van login (volwassen reeks + tribune open)? De knop blijft
      hierdoor altijd zichtbaar zodra de wedstrijd actief is — niet ingelogd tikt naar een
      inlog-uitnodiging i.p.v. dat de knop verdwijnt. */
  photoButtonOpen?: boolean
  /** Reeds geplaatste, niet-verlopen foto's bij deze wedstrijd. */
  initialInstants?: Beeld[]
  /** Doelpunten (op volgorde) voor het scoreverloop onder het scorebord (na afloop). */
  momentumGoals?: { side: 'home' | 'away'; points: number; half: number; gameClock?: number }[]
  /** Time-outs voor het scoreverloop. */
  momentumTimeouts?: { side: 'home' | 'away'; half: number; gameClock: number }[]
  /** Iets kleins dat bij de wedstrijd hoort, onder het momentum (bv. de 3D-knop). */
  onderMomentum?: ReactNode
}) {
  const [state, setState] = useState<MatchState>(initial.state)
  const [timeline, setTimeline] = useState<TimelineItem[]>(initial.timeline)
  // Na de eindstand staat de samenvatting centraal. De volledige tijdlijn blijft met één tik
  // bereikbaar; tijdens een lopende wedstrijd blijft ze vanzelf open.
  const [timelineOpen, setTimelineOpen] = useState(initial.state.match.status !== 'finished')
  const [goal, setGoal] = useState<Goal | null>(null)
  // Reeds geziene doelpunt-events (op stabiel timeline-id), zodat de viering NIET op een numerieke
  // score-diff steunt (die mist gelijktijdige doelpunten en mis-attribueert na een catch-up tick).
  const seenGoals = useRef<Set<string>>(new Set(initial.timeline.filter((i) => i.kind === 'goal').map((i) => i.id)))
  const goalSeq = useRef(0)
  const goalTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Supporter-engagement: live kijkersaantal + zwevende emoji-reacties + zichtbare tellers.
  const [viewers, setViewers] = useState(0)
  const [floats, setFloats] = useState<FloatItem[]>([])
  const floatSeq = useRef(0)
  const sbRef = useRef<HTMLDivElement>(null)
  // Start met de reeds bewaarde tellers/shoutouts (server-side), zodat iedereen — ook
  // niet-ingelogde bezoekers — ze meteen ziet, zonder op de SSE-stream te wachten.
  const [totals, setTotals] = useState<Record<string, number>>(initialReactions ?? {})
  // Fullscreen "rugworp +2"-viering (raket): key = nieuwe trigger, throttle tegen spam.
  const [celebrate, setCelebrate] = useState<number | null>(null)
  const celebrateSeq = useRef(0)
  const lastCelebrate = useRef(0)
  const celebrateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerCelebrate = (force = false) => {
    const now = Date.now()
    if (!force && now - lastCelebrate.current < 2500) return // throttle bij een raket-storm
    lastCelebrate.current = now
    const key = ++celebrateSeq.current
    setCelebrate(key)
    if (celebrateTimer.current) clearTimeout(celebrateTimer.current)
    celebrateTimer.current = setTimeout(() => setCelebrate((c) => (c === key ? null : c)), 1800)
  }
  // Clubkleuren-viering: per ploeg "ladingen" die je verdient (ontgrendelt) en kan afvuren — een
  // fullscreen rook/vuurwerk-explosie in de clubkleuren. Ontgrendelt bij elke rugworp én bij elke
  // 5 doelpunten. We tellen vanaf de HUIDIGE stand: open je een wedstrijd die al op 5 (of 10, …)
  // staat, dan staat de viering meteen klaar — en elke volgende mijlpaal voegt er één toe.
  const [charges, setCharges] = useState<{ home: number; away: number }>({
    home: Math.floor((initial.state.score.home ?? 0) / 5),
    away: Math.floor((initial.state.score.away ?? 0) / 5),
  })
  const awardedMilestone = useRef<{ home: number; away: number }>({
    home: Math.floor((initial.state.score.home ?? 0) / 5),
    away: Math.floor((initial.state.score.away ?? 0) / 5),
  })
  const [blast, setBlast] = useState<{ key: number; colors: { primary: string; secondary: string }; name: string } | null>(null)
  const blastSeq = useRef(0)
  const blastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastBlast = useRef(0)
  const colorsFor = (side: Side): { primary: string; secondary: string } => {
    const c = state.teams[side].colors
    const fallback = side === 'home' ? DEFAULT_HOME_COLOR : DEFAULT_AWAY_COLOR
    return c ?? { primary: fallback, secondary: fallback }
  }
  // Toon de fullscreen clubkleuren-viering (lokaal of via de stream van een ander scherm),
  // met throttle zodat de eigen optimistische trigger + de echo niet dubbel afgaan.
  const triggerBlast = (side: Side) => {
    const now = Date.now()
    if (now - lastBlast.current < 2500) return
    lastBlast.current = now
    const key = ++blastSeq.current
    setBlast({ key, colors: colorsFor(side), name: state.teams[side].name })
    if (blastTimer.current) clearTimeout(blastTimer.current)
    blastTimer.current = setTimeout(() => setBlast((b) => (b && b.key === key ? null : b)), 2800)
  }
  // Afvuren: verbruik een lading, toon ze meteen lokaal én stuur ze naar ALLE schermen.
  const fireBlast = (side: Side) => {
    if (charges[side] <= 0) return
    setCharges((c) => ({ ...c, [side]: Math.max(0, c[side] - 1) }))
    triggerBlast(side)
    fetch(`/api/match/${matchId}/blast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side }),
    }).catch(() => {})
  }

  const [instants, setInstants] = useState<Beeld[]>(initialInstants ?? [])
  const addInstantLocal = (i: Beeld) => {
    setInstants((prev) => (prev.some((x) => x.id === i.id) ? prev.map((x) => (x.id === i.id && i.mijn ? { ...x, mijn: true } : x)) : [i, ...prev].slice(0, 60)))
  }
  const removeInstantLocal = (id: number) => setInstants((prev) => prev.filter((x) => x.id !== id))

  // Het foto-venster volgt de wedstrijd live. De server rekende het één keer uit bij het laden van
  // de pagina; wie de wedstrijd opende vóór het venster openging (of liet openstaan tot de match
  // begon), kreeg de knop daardoor nooit — "soms lukt het en dan is de knop weer weg". Nu wordt het
  // opnieuw getoetst bij elke live-update (status, eindtijd) en elke halve minuut (de klok).
  // Tot na het mounten geldt de servermomentopname, zodat de eerste render overeenkomt.
  const [nu, setNu] = useState<number | null>(null)
  useEffect(() => {
    setNu(Date.now())
    const t = setInterval(() => setNu(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const fotoOpen =
    nu == null
      ? photoButtonOpen
      : fotoVensterOpen(
          {
            volwassen: isAdultReeks(state.match.reeks as Reeks | null),
            status: state.match.status,
            finishedAt: state.match.finishedAt,
            date: state.match.date,
          },
          nu,
        )
  // Posten vereist daarnaast een login: wie niet ingelogd is, ziet de knop en tikt door naar de
  // inlogpagina (zie PhotoTribune).
  const magFotoPosten = fotoOpen && (canPostInstant || canChat)

  // Live tribune (shoutouts van ingelogde supporters). Begin met de bewaarde berichten.
  const [shouts, setShouts] = useState<Bericht[]>(initialShouts ?? [])
  // Tijdlijn: wie scoorde is standaard verborgen; je onthult het per doelpunt door erop te tikken.
  const [revealedScorers, setRevealedScorers] = useState<Set<string>>(new Set())
  const toggleScorer = (id: string) =>
    setRevealedScorers((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  // Eén uitbarsting: deeltjes spatten vanuit (ox,oy) in alle richtingen uiteen en dwarrelen omhoog.
  const burst = (name: ReactieNaam, ox: number, oy: number, count: number) => {
    if (!REACTIE.has(name)) return
    const isRocket = name === 'rocket'
    const next: FloatItem[] = []
    for (let i = 0; i < count; i++) {
      const ang = rnd(0, Math.PI * 2)
      // Ingetogen: kleinere spreiding en schaal, zodat het verzorgd oogt i.p.v. een explosie.
      const dist = rnd(35, isRocket ? 130 : 100)
      next.push({
        key: ++floatSeq.current,
        name,
        ox,
        oy,
        tx: Math.cos(ang) * dist,
        ty: Math.sin(ang) * dist - rnd(40, 110), // zachte opwaartse drift
        rot: rnd(-120, 120),
        sc: isRocket ? rnd(0.95, 1.3) : rnd(0.7, 1.05),
        dur: isRocket ? rnd(1.8, 2.4) : rnd(1.6, 2.2),
        delay: rnd(0, 0.12),
        big: isRocket,
      })
    }
    setFloats((prev) => [...prev.slice(-70), ...next])
    const keys = new Set(next.map((f) => f.key))
    setTimeout(() => setFloats((prev) => prev.filter((f) => !keys.has(f.key))), 3000)
  }

  // Inkomende reacties (van anderen): laat ze opborrelen nabij de reactiebalk.
  const spawnFloats = (counts: Record<string, number>) => {
    const rect = sbRef.current?.getBoundingClientRect()
    const w = rect?.width ?? 360
    const h = rect?.height ?? 600
    for (const [name, n] of Object.entries(counts)) {
      if (!REACTIE.has(name)) continue
      const isRocket = name === 'rocket'
      const count = Math.min(n, isRocket ? 6 : 4)
      burst(name as ReactieNaam, w / 2 + rnd(-w * 0.32, w * 0.32), h - rnd(70, 150), count)
    }
  }

  // Per-browser kijker-id zodat het oogje personen telt (één persoon = één kijker).
  const viewerId = useViewerId()
  const { connected } = useLiveStream<{ state: MatchState; timeline: TimelineItem[] }>(
    `/api/match/${matchId}/stream${viewerId ? `?v=${viewerId}` : ''}`,
    (data) => {
      // Nieuwe doelpunten = timeline-items 'goal' met een id dat we nog niet zagen.
      const fresh = data.timeline.filter((i) => i.kind === 'goal' && !seenGoals.current.has(i.id))
      fresh.forEach((i) => seenGoals.current.add(i.id))

      setState(data.state)
      setTimeline(data.timeline)

      const last = fresh[fresh.length - 1]
      if (last && last.side) {
        goalSeq.current += 1
        setGoal({
          key: goalSeq.current,
          side: last.side,
          team: data.state.teams[last.side].name,
          points: goalPointsFromLabel(last.label),
          scorer: goalScorerFromLabel(last.label),
        })
        if (goalTimer.current) clearTimeout(goalTimer.current)
        goalTimer.current = setTimeout(() => setGoal(null), 5000)
      }

      // Clubkleuren-viering ontgrendelen: +1 lading per nieuwe rugworp (2 ptn) én per nieuwe
      // 5-doelpunten-mijlpaal van een ploeg.
      const add = { home: 0, away: 0 }
      for (const g of fresh) {
        if (g.side && goalPointsFromLabel(g.label) === 2) add[g.side] += 1
      }
      for (const side of ['home', 'away'] as const) {
        const ms = Math.floor((data.state.score[side] ?? 0) / 5)
        if (ms > awardedMilestone.current[side]) {
          add[side] += ms - awardedMilestone.current[side]
          awardedMilestone.current[side] = ms
        }
      }
      if (add.home || add.away) setCharges((c) => ({ home: c.home + add.home, away: c.away + add.away }))
    },
    {
      viewers: (d) => setViewers((d as { count?: number }).count ?? 0),
      reactions: (d) => {
        const r = d as { delta?: Record<string, number>; totals?: Record<string, number> }
        if (r.delta) spawnFloats(r.delta)
        if (r.delta?.rocket) triggerCelebrate() // iemand vuurde een rugworp af → fullscreen-viering
        if (r.totals) setTotals(r.totals)
      },
      shoutout: (d) => setShouts((prev) => [...prev.slice(-199), d as Bericht]),
      shoutouts: (d) => setShouts(d as Bericht[]),
      shout_edited: (d) => {
        const edited = d as Bericht
        setShouts((prev) => prev.map((s) => (s.id === edited.id ? edited : s)))
      },
      shout_liked: (d) => {
        const { id, likes, likedBy } = d as { id: number; likes: number; likedBy: number[] }
        setShouts((prev) => prev.map((s) => (s.id === id ? { ...s, likes, likedBy } : s)))
      },
      instant: (d) => addInstantLocal(d as Beeld),
      instant_removed: (d) => removeInstantLocal((d as { id: number }).id),
      blast: (d) => {
        const side = (d as { side?: string }).side
        if (side === 'home' || side === 'away') triggerBlast(side)
      },
    },
  )

  // Eigen tikken gebatcht versturen (client-throttle ~300ms) zodat één supporter de server niet spamt.
  const pendingReacts = useRef<Record<string, number>>({})
  const reactTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sendReaction = (name: ReactieNaam, ev?: React.MouseEvent<HTMLButtonElement>) => {
    if (!canChat) return
    // Eigen tik = een uitbarsting vanaf de ingedrukte knop (raket = grotere zwerm).
    const sbRect = sbRef.current?.getBoundingClientRect()
    let ox = (sbRect?.width ?? 360) / 2
    let oy = (sbRect?.height ?? 600) - 90
    if (ev && sbRect) {
      const b = ev.currentTarget.getBoundingClientRect()
      ox = b.left + b.width / 2 - sbRect.left
      oy = b.top + b.height / 2 - sbRect.top
    }
    burst(name, ox, oy, name === 'rocket' ? 8 : 6)
    if (name === 'rocket') triggerCelebrate(true) // eigen tik → meteen de strakke rugworp-melding
    pendingReacts.current[name] = (pendingReacts.current[name] ?? 0) + 1
    if (reactTimer.current) return
    reactTimer.current = setTimeout(() => {
      const batch = pendingReacts.current
      pendingReacts.current = {}
      reactTimer.current = null
      for (const [emoji, count] of Object.entries(batch)) {
        fetch(`/api/match/${matchId}/react`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji, count }),
        }).catch(() => {})
      }
    }, 350)
  }

  // Like togglen: optimistisch lokaal bijwerken (voelt meteen aan) + de server-broadcast bevestigt
  // het nadien voor iedereen, ook voor jezelf (onschadelijk dubbel, zie shout_liked hierboven).
  const likeShout = (s: Bericht) => {
    if (!canChat || myUserId == null) return
    const iLiked = (s.likedBy ?? []).includes(myUserId)
    setShouts((prev) =>
      prev.map((x) =>
        x.id === s.id
          ? { ...x, likes: Math.max(0, (x.likes ?? 0) + (iLiked ? -1 : 1)), likedBy: iLiked ? (x.likedBy ?? []).filter((u) => u !== myUserId) : [...(x.likedBy ?? []), myUserId] }
          : x,
      ),
    )
    fetch(`/api/match/${matchId}/shoutout/${s.id}/like`, { method: 'POST' }).catch(() => {})
  }

  useEffect(() => {
    return () => {
      if (goalTimer.current) clearTimeout(goalTimer.current)
      if (reactTimer.current) clearTimeout(reactTimer.current)
      if (celebrateTimer.current) clearTimeout(celebrateTimer.current)
      if (blastTimer.current) clearTimeout(blastTimer.current)
    }
  }, [])

  const clock = useLiveClock({
    seconds: state.match.clockSeconds,
    running: state.match.clockRunning,
    updatedAt: state.match.clockUpdatedAt,
  })

  const statusLabel =
    state.match.status === 'live' ? 'LIVE' : state.match.status === 'finished' ? 'Afgelopen' : 'Gepland'

  // De tribune (reacties + shoutouts) staat open tijdens de wedstrijd en nog tot 1u erna.
  // Een tikje state zorgt dat ze vanzelf sluit op het einde van dat venster, zonder refresh.
  const [, forceTribuneTick] = useState(0)
  const tribuneOpen = isTribuneOpen(state.match.status, state.match.finishedAt, state.match.date)
  useEffect(() => {
    if (state.match.status !== 'finished' || !state.match.finishedAt) return
    const remaining = new Date(state.match.finishedAt).getTime() + TRIBUNE_GRACE_MS - Date.now()
    if (remaining <= 0) return
    const t = setTimeout(() => forceTribuneTick((n) => n + 1), remaining + 500)
    return () => clearTimeout(t)
  }, [state.match.status, state.match.finishedAt])

  // Speelduur-melding: tot waar de klok van deze helft loopt (de klok telt op tot `halfSeconds`)
  // + hoeveel minuten er in totaal gevraagd zijn (time-outs van beide ploegen + SR-minuten), want
  // die pauzeren de klok en rekken de échte speeltijd op.
  // Gevraagde extra minuten in DEZE helft (time-outs van beide ploegen + SR-minuten). We spreken
  // steeds over één helft. De helftduur volgt het reglement per leeftijd (reeksHalfDurationSeconds:
  // U12/U14/U16 = 20 min, U18/landelijk/nationaal = 25 min).
  // Dezelfde formule als de aantekentafel (lib/speeltijd.ts), zodat het bord en de tafel nooit
  // een andere eindminuut noemen.
  const onderbrekingen = { timeouts: state.timeouts, refereeStops: state.refereeStops }
  const requestedMin = extraMinuten(onderbrekingen)
  // Tot welke minuut deze helft loopt als er minuten bijkomen (anders zeggen we niets).
  const playsUntilMin = speeltTotMinuut(halfSeconds, onderbrekingen)

  // Accenten in de clubkleuren (ringen, tijdlijn, doelpunt-gloed). Valt terug op groen/blauw.
  // De rauwe kleur dient voor de ring/logo; voor TEKST/cijfers op het paneel klemmen we
  // naar een leesbare variant per thema zodat donkere (of net bleke) crests de naam/score niet onzichtbaar maken (AUDIT §1).
  const homeColor = state.teams.home.colors?.primary ?? DEFAULT_HOME_COLOR
  const awayColor = state.teams.away.colors?.primary ?? DEFAULT_AWAY_COLOR
  const homeInk = clubkleurInThema(homeColor)
  const awayInk = clubkleurInThema(awayColor)
  // "Krachtmeting": de kleur van de leidende ploeg verovert steeds meer van het scherm.
  // 0.5 bij gelijke stand; ~6% per puntverschil, geklemd zodat beide kleuren zichtbaar blijven.
  const diff = state.score.home - state.score.away
  const homeShare = Math.max(0.16, Math.min(0.84, 0.5 + diff * 0.06))
  const sbStyle = {
    '--home': homeInk,
    '--away': awayInk,
    '--home-ink': inkOn(homeColor),
    '--away-ink': inkOn(awayColor),
    '--home-share': homeShare,
  } as React.CSSProperties

  // Clubkleuren-viering: laad op met elke 5 doelpunten of een rugworp; vuur ze dan af op
  // ÁLLE schermen — een fullscreen rook/vuurwerk-explosie in de clubkleuren.
  const vieren = tribuneOpen && state.match.status !== 'scheduled' && (
        <div className="sb-blast">
          <div className="sb-blast-bar">
            {(['home', 'away'] as const).map((side) => {
              const team = state.teams[side]
              const c = colorsFor(side)
              const armed = charges[side] > 0
              const inCycle = (state.score[side] ?? 0) % 5
              const remaining = 5 - inCycle
              const pct = armed ? 100 : Math.round((inCycle / 5) * 100)
              return (
                <button
                  key={side}
                  type="button"
                  className={`sb-blast-btn ${armed ? 'armed' : 'locked'}`}
                  style={{ ['--bc' as string]: c.primary, ['--bc1' as string]: c.primary, ['--bc2' as string]: c.secondary || c.primary }}
                  onClick={() => fireBlast(side)}
                  disabled={!armed}
                  aria-label={armed ? `Vier ${team.name} op alle schermen` : `${team.name} vieren: nog ${remaining} ${remaining === 1 ? 'doelpunt' : 'doelpunten'}`}
                >
                  <span className="sb-blast-top">
                    <span className="sb-blast-dot" aria-hidden />
                    <span className="sb-blast-team">{team.name}</span>
                    <span className="sb-blast-status">
                      {armed ? `Vier!${charges[side] > 1 ? ` ×${charges[side]}` : ''}` : `nog ${remaining}`}
                    </span>
                  </span>
                  <span className="sb-blast-meter" aria-hidden>
                    <span className="sb-blast-fill" style={{ width: `${pct}%` }} />
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )

  return (
    <div className="sb-geheel" ref={sbRef}>
    <div className="sb" style={sbStyle}>
      {/* Levende clubkleuren-arena: beide ploegkleuren strijden; de leider verovert meer terrein. */}
      <div className="sb-arena" aria-hidden>
        <div className="sb-arena-grad" />
        <div className="sb-arena-blob home" />
        <div className="sb-arena-blob away" />
        <div className="sb-arena-sheen" />
      </div>
      <div className="sb-status">
        <span className={`sb-badge ${state.match.status}`}>{statusLabel}</span>
        {state.match.status === 'live' &&
          (connected ? (
            <span className="sb-conn on">● live</span>
          ) : (
            <span className="sb-conn off" title="Verbinding verbroken — opnieuw verbinden…">● verbinden…</span>
          ))}
        {/* Vertrouwenslabel: enkel tonen wanneer de stand NIET uit de officiële wedstrijdflow komt
            ÉN de wedstrijd al bezig is/was — een geplande match heeft nog geen score om te
            vertrouwen of te wantrouwen, dus "nog niet bevestigd" zegt daar niets zinvols (zie
            src/lib/score-trust.ts). Een supporters-score is "nog niet bevestigd" tot genoeg kijkers
            ze bevestigden — zo blijft het leuk én eerlijk. */}
        {state.trust.label !== 'official' && state.match.status !== 'scheduled' && (
          <span className={`sb-trust ${state.trust.label}`} title={state.trust.long}>
            {state.trust.emoji} {state.trust.short}
          </span>
        )}
        {state.match.status === 'live' && viewers > 0 && (
          <span className="sb-viewers" title="Kijkers nu">
            👁 {viewers}
          </span>
        )}
      </div>

      <div className="sb-main">
        <div className={`sb-side-team ${goal?.side === 'home' ? 'scored' : ''}`}>
          <TeamLogo name={state.teams.home.name} logoUrl={state.teams.home.logoUrl} logoFit={state.teams.home.logoFit} side="home" size="lg" float medallion ringColor={state.teams.home.colors?.primary} />
          <div className="sb-name">{state.teams.home.name}</div>
          <div className="sb-teamstats home">
            <span title="Kruisjes">✖ {state.crosses.home}</span>
            <span title="Time-outs">⏱ {state.timeouts.home}</span>
          </div>
        </div>
        <div className="sb-scorebox">
          <div className="sb-score">
            <span className={goal?.side === 'home' ? 'sb-pulse' : ''}>{state.score.home}</span>
            <span className="sb-dash">–</span>
            <span className={goal?.side === 'away' ? 'sb-pulse' : ''}>{state.score.away}</span>
          </div>
          {/* Na het einde zegt de klok niets meer, en "afgelopen" staat al in de pil bovenaan:
              enkel de eindstand blijft. */}
          {state.match.status !== 'finished' && (
            <>
              <div className="sb-clock" suppressHydrationWarning>{fmtClock(clock)}</div>
              <div className="sb-half">Helft {state.match.currentHalf}</div>
              {/* Enkel iets tonen als er minuten bijkomen: dan loopt deze helft tot een latere minuut. */}
              {requestedMin > 0 && (
                <div className="sb-playto" title="Time-outs en SR-minuten rekken deze helft op: ze speelt tot deze minuut.">
                  speelt tot minuut {playsUntilMin}
                </div>
              )}
            </>
          )}
          {state.refereeStops > 0 && (
            <div className="sb-refmin" title="Time-outs scheidsrechter">🧑‍⚖️ ⏱ {state.refereeStops}</div>
          )}
        </div>
        <div className={`sb-side-team ${goal?.side === 'away' ? 'scored' : ''}`}>
          <TeamLogo name={state.teams.away.name} logoUrl={state.teams.away.logoUrl} logoFit={state.teams.away.logoFit} side="away" size="lg" float medallion ringColor={state.teams.away.colors?.primary} />
          <div className="sb-name">{state.teams.away.name}</div>
          <div className="sb-teamstats away">
            <span title="Kruisjes">✖ {state.crosses.away}</span>
            <span title="Time-outs">⏱ {state.timeouts.away}</span>
          </div>
        </div>
      </div>

      {/* Scoreverloop (momentum) vlak onder het scorebord — verschijnt zodra er doelpunten zijn
          (na afloop). Verbergt zichzelf bij geen doelpunten. */}
      {momentumGoals && momentumGoals.length > 0 && (
        <MomentumChart
          goals={momentumGoals}
          timeouts={momentumTimeouts}
          teams={{ home: state.teams.home.name, away: state.teams.away.name }}
          colors={{ home: state.teams.home.colors?.primary ?? null, away: state.teams.away.colors?.primary ?? null }}
        />
      )}
      {onderMomentum && <div className="sb-verloop3d">{onderMomentum}</div>}

      {canChat && goal && (
        <div key={goal.key} className={`sb-goal side-${goal.side}`}>
          <div className="sb-goal-card">
            <div className="sb-goal-title">DOELPUNT!</div>
            <div className="sb-goal-team">{goal.team}</div>
            {goal.scorer && <div className="sb-goal-scorer">{goal.scorer}</div>}
            <div className="sb-goal-pts">{goal.points === 2 ? 'Rugworp +2' : 'Nekworp +1'}</div>
          </div>
        </div>
      )}

    </div>

      <Supporters
        matchId={matchId}
        open={tribuneOpen}
        afgelopen={state.match.status === 'finished'}
        kijkers={viewers}
        tellers={totals}
        berichten={shouts}
        beelden={instants}
        fotoOpen={magFotoPosten}
        ikId={canChat ? myUserId : null}
        beheer={beheer}
        balKleur={ballKleur}
        opReactie={sendReaction}
        opHart={likeShout}
        opBeeld={addInstantLocal}
        opBeeldWeg={removeInstantLocal}
        vieren={vieren}
      />

    {/* Uitgelogd zie je de score en de tijd; het verloop en de supporters vragen een account. */}
    {canChat && (timeline.length > 0 || state.match.status === 'live') && (
    <div className="sb sb-verloop" style={sbStyle}>
      <WinProbability
        score={state.score}
        currentHalf={state.match.currentHalf}
        clockSeconds={clock}
        halfSeconds={halfSeconds}
        ratePerMin={ratePerMin}
        status={state.match.status}
        homeColor={homeInk}
        awayColor={awayInk}
        timeline={timeline}
      />


      <section className={`sb-timeline ${timelineOpen ? 'open' : 'collapsed'}`}>
        <button
          type="button"
          className="sb-section-toggle"
          aria-expanded={timelineOpen}
          aria-controls={`match-${matchId}-timeline`}
          onClick={() => setTimelineOpen((open) => !open)}
        >
          <span className="sb-section-toggle-title">Tijdlijn</span>
          <span className="sb-section-toggle-meta">
            {timeline.length === 1 ? '1 moment' : `${timeline.length} momenten`}
          </span>
          <span className="sb-section-toggle-chevron" aria-hidden>⌄</span>
        </button>
        <div id={`match-${matchId}-timeline`} className="sb-timeline-content" hidden={!timelineOpen}>
        {timeline.length === 0 && <p className="sb-dim">Nog geen gebeurtenissen.</p>}
        <ul>
          {(() => {
            // Kort & krachtig: enkel doelpunten (en kruisjes) als compacte chips in meerdere
            // kolommen — met een "Xe helft"-scheiding zodra een nieuwe helft begint, zodat een
            // lange stand (richting 25-25) overzichtelijk blijft i.p.v. eindeloos lang.
            const out: React.ReactNode[] = []
            let lastHalf = 0
            const divider = (half: number) => (
              <li key={`half-${half}`} className="sb-tl-half">
                {half === 1 ? '1e helft' : half === 2 ? '2e helft' : `${half}e helft`}
              </li>
            )
            for (const item of timeline) {
              if (item.kind === 'half_start') {
                if (item.half > lastHalf) { lastHalf = item.half; out.push(divider(item.half)) }
                continue
              }
              if (item.kind !== 'goal' && item.kind !== 'cross') continue // time-out/sr enz. weglaten
              if (item.half > lastHalf) { lastHalf = item.half; out.push(divider(item.half)) }
              const team = item.side ? state.teams[item.side] : null
              const min = Math.floor((item.gameClock ?? 0) / 60)
              const isGoal = item.kind === 'goal'
              const points = isGoal ? goalPointsFromLabel(item.label) : 0
              const scorer = isGoal ? goalScorerFromLabel(item.label) : null
              const open = revealedScorers.has(item.id)
              out.push(
                <li
                  key={item.id}
                  className={`sb-tl sb-tl-${item.kind} ${item.side ? `side-${item.side}` : ''} ${isGoal ? 'sb-tl-clickable' : ''} ${open ? 'open' : ''}`}
                  onClick={isGoal ? () => toggleScorer(item.id) : undefined}
                  role={isGoal ? 'button' : undefined}
                  tabIndex={isGoal ? 0 : undefined}
                  onKeyDown={
                    isGoal
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            toggleScorer(item.id)
                          }
                        }
                      : undefined
                  }
                  title={isGoal ? 'Tik om te zien wie scoorde' : undefined}
                >
                  <span className="sb-tl-min">{min}&apos;</span>
                  {team ? (
                    <TeamLogo name={team.name} logoUrl={team.logoUrl} logoFit={team.logoFit} side={item.side ?? undefined} size={22} ringColor={team.colors?.primary} />
                  ) : (
                    <span className="sb-tl-logo-ph" aria-hidden />
                  )}
                  {isGoal ? (
                    <span className={`sb-tl-pts ${points === 2 ? 'rug' : 'nek'}`}>+{points}</span>
                  ) : (
                    <span className="sb-tl-x" aria-hidden>✖</span>
                  )}
                  {/* Wie scoorde verschijnt pas als je op het doelpunt tikt (en enkel voor ingelogden). */}
                  {isGoal && open && (
                    <span className="sb-tl-scorer">
                      <span className="sb-tl-scorer-ico" aria-hidden>{canChat ? '⚡' : '🔒'}</span>
                      <span className="sb-tl-scorer-name">{canChat ? (scorer ?? 'Onbekend') : 'Log in om te zien'}</span>
                    </span>
                  )}
                  {isGoal && <span className={`sb-tl-rev ${open ? 'open' : ''}`} aria-hidden>›</span>}
                </li>,
              )
            }
            return out
          })()}
        </ul>
        </div>
      </section>

    </div>
    )}

      {/* Supporter-reacties: zwevende emoji's + een reactiebalk (enkel tijdens een live wedstrijd). */}
      <div className="sb-floats" aria-hidden>
        {floats.map((f) => (
          <span
            key={f.key}
            className={`sb-float${f.big ? ' rocket' : ''}`}
            style={{
              ['--ox' as string]: `${f.ox}px`,
              ['--oy' as string]: `${f.oy}px`,
              ['--tx' as string]: `${f.tx}px`,
              ['--ty' as string]: `${f.ty}px`,
              ['--rot' as string]: `${f.rot}deg`,
              ['--sc' as string]: f.sc,
              ['--dur' as string]: `${f.dur}s`,
              animationDelay: `${f.delay}s`,
            }}
          >
            {reactieBeeld(f.name, ballKleur)}
          </span>
        ))}
      </div>
      {/* Fullscreen clubkleuren-explosie (rook + vuurwerk). */}
      {blast && <ClubColorBlast key={blast.key} colors={blast.colors} teamName={blast.name} />}

      {/* Strakke "rugworp +2"-melding: een verzorgde flits met clean typografie (geen cartoon). */}
      {celebrate != null && (
        <div className="sb-celebrate" key={celebrate} aria-hidden>
          <div className="sb-celebrate-flash" />
          <div className="sb-celebrate-rocket">🚀</div>
          <div className="sb-celebrate-text">
            <span className="sb-celebrate-word">Rugworp</span>
            <span className="sb-celebrate-pts">+2</span>
          </div>
        </div>
      )}

    </div>
  )
}
