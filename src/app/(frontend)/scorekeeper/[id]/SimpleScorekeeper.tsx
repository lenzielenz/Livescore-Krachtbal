'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { TeamLogo } from '@/components/TeamLogo'
import { categoryConfig } from '@/lib/categories'
import { EINDE_HELFT_KNOP, inRust, magHelftAfsluiten, type HelftStand } from '@/lib/helft-overgang'
import { DEFAULT_AWAY_COLOR, DEFAULT_HOME_COLOR, readableOnDark } from '@/lib/club-colors'
import type { MatchState } from '@/lib/match-engine'
import { genOpId } from '@/lib/op-id'
import type { SimpleSide } from '@/lib/simple-score'
import { doelSeconden, extraMinuten, speeltTotMinuut } from '@/lib/speeltijd'
import { testId, testRoster, type TestRecht } from '@/lib/testspelers'
import { useActionQueue } from '@/lib/use-action-queue'
import { fmtClock, useLiveClock } from '@/lib/use-live-clock'
import { TestVerloop } from './TestVerloop'
import { WachtrijMeldingen } from './WachtrijMeldingen'
import { useLiveStream } from '@/lib/use-live-stream'
import './simple-scorekeeper.css'

// Voornaam = eerste woord van de naam (compact tonen naast het rugnummer).
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? ''
}

interface RosterPlayer {
  id: number
  name: string
  shirtNumber: number
  teamId: number
}

// Simpele aantekenmodus (snelscoremodus): snel scoren met +1 (nekworp) / +2
// (rugworp), zoals aan de tornooitafel. Geen veldschema, geen worp-per-worp data.
// Anders dan bij tornooien moet hier wél de scorende speler gekozen worden.
export function SimpleScorekeeper({
  matchId,
  initialState,
  roster: echteSpelers,
  reeks,
  exitHref = '/scorekeeper',
  supportersMode = false,
  testspelers = null,
  startKlaar = null,
}: {
  matchId: number
  initialState: MatchState
  roster: RosterPlayer[]
  reeks?: string
  /** Waarheen "eruit gaan" leidt: voor clubwedstrijden Mijn club (daar start je de tijdopname). */
  exitHref?: string
  /** Supporters-modus (vrije livescore): doel is doel — geen scorer kiezen, geen wissel. */
  supportersMode?: boolean
  /** Supporters-modus, enkel met het recht ervoor: vijf testspelers per ploeg (lib/testspelers.ts). */
  testspelers?: TestRecht
  /** Federatieflow vóór de aftrap: wat ontbreekt er nog (opstelling, akkoord scheidsrechter)?
   *  null = startklaar (of niet van toepassing). */
  startKlaar?: { ontbreekt: string[] } | null
}) {
  const [state, setState] = useState<MatchState>(initialState)
  const [error, setError] = useState<string | null>(null)
  // Met testspelers werkt dit scherm zoals in de federatieflow: een scorer kiezen en wisselen.
  const [testAan, setTestAan] = useState(testspelers === 'aan')
  const roster: RosterPlayer[] = testspelers ? testRoster(state.teams.home.id, state.teams.away.id) : echteSpelers
  const metSpelers = !supportersMode || (testspelers != null && testAan)
  const kapiteinVan = (side: SimpleSide) => (testspelers ? (state.test?.kapitein[side] ?? testId(side, 1)) : state.captain[side])
  // Openstaand doelpunt dat wacht op een spelerkeuze (snel-scoren vereist een scorer).
  const [pending, setPending] = useState<{ side: SimpleSide; points: 1 | 2 } | null>(null)
  // Veldscherm koppelen: de code die op de veld-tv staat invoeren, zodat dat scherm naar het
  // scorebord van DEZE wedstrijd springt (zie /club/veldscherm + api/veldscherm/koppel). Puur
  // cosmetisch voor de tv — nooit kritiek pad, dus geen offline-wachtrij, gewoon een losse fetch.
  const [veldOpen, setVeldOpen] = useState(false)
  const [veldPaired, setVeldPaired] = useState(false)
  const [veldQueued, setVeldQueued] = useState(false)
  const [veldCode, setVeldCode] = useState('')
  const [veldBusy, setVeldBusy] = useState(false)
  const [veldMsg, setVeldMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // Veldspelers (max. 4 per ploeg) — enkel zij verschijnen in de scorerkeuze. Begint bij de
  // voorbereide opstelling (of de eerste 4) en kan tijdens de match gewisseld worden.
  const teamRosterOf = (side: SimpleSide) =>
    roster.filter((p) => p.teamId === state.teams[side].id).sort((a, b) => a.shirtNumber - b.shirtNumber)
  const initField = (side: SimpleSide): number[] => {
    const tr = teamRosterOf(side)
    const fromState = ((testspelers ? state.test?.veld[side] : state.lineup[side]) ?? []).filter((id) => tr.some((p) => p.id === id))
    return (fromState.length ? fromState : tr.slice(0, 4).map((p) => p.id)).slice(0, 4)
  }
  const [field, setField] = useState<{ home: number[]; away: number[] }>(() => ({ home: initField('home'), away: initField('away') }))
  const fieldPlayersOf = (side: SimpleSide) => {
    const tr = teamRosterOf(side)
    return field[side].map((id) => tr.find((p) => p.id === id)).filter((p): p is RosterPlayer => !!p)
  }
  // Wisselscherm: kies wie eruit gaat, dan wie erin komt.
  const [subSide, setSubSide] = useState<SimpleSide | null>(null)
  const [subOut, setSubOut] = useState<number | null>(null)
  // Na het wisselen van de kapitein: dwingt het kiezen van een nieuwe kapitein af.
  const [needCaptain, setNeedCaptain] = useState<SimpleSide | null>(null)
  // Scheidsrechter bevestigt de stand vóór de overgang naar de 2e helft.
  const [confirmHalfEnd, setConfirmHalfEnd] = useState(false)
  // Eén bevestigingsstap voor alles wat je niet per ongeluk wil doen: starten, beëindigen,
  // heropenen en terugzetten naar niet-gestart.
  const [bevestig, setBevestig] = useState<
    | null
    | { titel: string; tekst: string; knop: string; gevaar?: boolean; doe: () => void | Promise<unknown> }
  >(null)

  // Offline-bestendigheid: gedeelde wachtrij-hook (localStorage + auto-nasturen + opId-idempotentie,
  // zie use-action-queue.ts). `busy` = er loopt een eigen actie → SSE-updates even negeren.
  const { send, pendingCount, offline, geweigerd, opnieuw, weggooien, oudeWachtrij, oudeVersturen, oudeWeggooien, busyRef: busy } = useActionQueue(matchId, (data) => setState(data as MatchState))

  const half = state.match.currentHalf
  const status = state.match.status
  const finished = status === 'finished'
  const live = status === 'live'
  // Doeltijd van DEZE helft: de basisduur plus één minuut per gevraagde onderbreking (time-outs
  // van beide ploegen + scheidsrechter-minuten). De klok loopt hier gewoon door, dus die minuten
  // zeggen tot wanneer er nog gespeeld wordt — precies zoals het publieke scorebord het al
  // rekende. De tellers zijn per helft, dus na de rust staat de doeltijd weer op de basisduur.
  const basisSec = categoryConfig(state.match.category).halfDurationSeconds
  const onderbrekingen = { timeouts: state.timeouts, refereeStops: state.refereeStops }
  const targetSec = doelSeconden(basisSec, onderbrekingen)
  const extraMin = extraMinuten(onderbrekingen)
  const totMinuut = speeltTotMinuut(basisSec, onderbrekingen)
  // Dezelfde bron als de tornooitafels en het oefenscherm (lib/helft-overgang.ts).
  const helftStand: HelftStand = {
    status: status as HelftStand['status'],
    helft: half,
    klokLoopt: Boolean(state.match.clockRunning),
    klokSeconden: state.match.clockSeconds ?? 0,
  }
  const rust = inRust(helftStand)

  // Lopende klok: reken vanaf clockUpdatedAt (server) zodat een refresh de tijd behoudt.
  const clock = useLiveClock({
    seconds: state.match.clockSeconds,
    running: state.match.clockRunning,
    updatedAt: state.match.clockUpdatedAt,
  })

  // SSE: vang wijzigingen op die op een ander toestel gemaakt worden (met reconnect-backoff).
  // Negeer updates terwijl een eigen actie loopt, zodat we geen optimistische schrijf overschrijven.
  // display=1: de aantekentafel is geen kijker — anders staat het oogje nooit op nul.
  useLiveStream<{ state?: MatchState }>(`/api/match/${matchId}/stream?display=1`, (data) => {
    if (busy.current) return
    if (data.state) setState(data.state)
  })

  const act = useCallback(
    async (body: Record<string, unknown>, optimistic?: (s: MatchState) => MatchState) => {
      setError(null)
      if (optimistic) setState((prev) => optimistic(prev))
      // Eén opId per actie (hergebruikt bij retry) → de server telt een heruitgezonden actie niet
      // dubbel. Blijft in de wachtrij staan zodat een retry exact dezelfde id meestuurt.
      const op = typeof body.opId === 'string' ? body : { ...body, opId: genOpId() }
      const r = await send(op)
      // Gequeued (offline) is géén fout: de optimistische stand blijft staan en de banner meldt
      // dat er nagestuurd wordt. Enkel een echte server-weigering tonen we.
      //
      // Uitzondering: "al gestart". Een stopwatch lokt een dubbeltik uit, en dan is de wedstrijd
      // gewoon bezig — precies wat de aantekenaar wilde. Een rode foutbalk daarvoor is erger dan
      // de bevestigingspop-up die we net weghaalden.
      if (r.status === 'error') setError(/al gestart/i.test(r.message) ? null : r.message)
    },
    [send],
  )

  // De klok werkt als een stopwatch: tik = starten, tik = pauzeren, tik = verder. Geen
  // tussenschermen — iedereen weet hoe een stopwatch werkt, en aan de tafel is elke extra tik er
  // één te veel. Ging het per ongeluk, dan zet "↺ Wedstrijd was nog niet bezig" alles terug.
  //
  // Een stopwatch lokt een dubbeltik uit, en die moet volledig genegeerd worden. Enkel een tweede
  // start tegenhouden volstaat niet: de optimistische update zet `live` meteen op true, dus de
  // tweede tik valt in de pauze-tak en zet de klok stil op 00:00 — waarna de knop weer "▶ Tik om
  // te starten" toont, alsof er niets gebeurd is, terwijl de wedstrijd wél live staat en elk
  // doelpunt op minuut 0 belandt. We onthouden dus het moment van de starttik en negeren álles wat
  // daar vlak achteraan komt.
  const NA_START_DOOF_MS = 1200
  const startTik = useRef(0)
  // Nog niet startklaar in de federatieflow: de klok start de wedstrijd niet (de server weigert
  // het toch) — het scherm toont wat er ontbreekt.
  const geblokkeerd = !live && !finished && !!startKlaar && startKlaar.ontbreekt.length > 0
  // Terwijl de tafel wacht op de vrijgave (opstellingen, controle, akkoord van de scheidsrechter):
  // af en toe herladen, zodat de klok vrijkomt zodra de scheidsrechter klaar is — zonder dat
  // iemand aan de tafel moet weten dat hij moet verversen.
  const router = useRouter()
  useEffect(() => {
    if (!geblokkeerd) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, 15_000)
    return () => clearInterval(t)
  }, [geblokkeerd, router])
  const tikOpKlok = () => {
    if (finished || geblokkeerd) return
    const nu = Date.now()
    if (nu - startTik.current < NA_START_DOOF_MS) return
    if (!live) {
      startTik.current = nu
      void act(
        { action: 'simplestart' },
        // Optimistisch: de cijfers lopen meteen, ook op een trage lijn bij het veld.
        (s) => ({
          ...s,
          match: {
            ...s.match,
            status: 'live',
            currentHalf: 1,
            clockSeconds: 0,
            clockRunning: true,
            clockUpdatedAt: new Date().toISOString(),
          },
        }),
      )
      return
    }
    const loopt = Boolean(state.match.clockRunning)
    // Stuur de verstreken seconden mee. Een stilstaande klok toont exact `clockSeconds`, en die
    // staat pas juist ná het serverantwoord: zonder dit springt het scherm bij het pauzeren terug
    // naar de laatst bewaarde stand (bij een helft die nog niet gepauzeerd werd: 00:00) en blijft
    // het daar offline staan tot de lijn terug is. Meesturen houdt de waarde bovendien juist als
    // de tik pas veel later uit de wachtrij vertrekt. Zelfde aanpak als de veldschema-tafel.
    const seconden = Math.floor(clock)
    void act({ action: 'clock', running: !loopt, seconds: seconden }, (s) => ({
      ...s,
      match: {
        ...s.match,
        clockRunning: !loopt,
        clockSeconds: seconden,
        clockUpdatedAt: new Date().toISOString(),
      },
    }))
  }

  // Klok vergeten te starten (of te laat getikt)? Per minuut bijstellen met −/+. De klok blijft
  // lopen of stilstaan zoals ze was; enkel de stand verschuift.
  const klokBijstellen = (minuten: number) => {
    const seconden = Math.max(0, Math.floor(clock) + minuten * 60)
    void act({ action: 'clock', seconds: seconden }, (s) => ({
      ...s,
      match: { ...s.match, clockSeconds: seconden, clockUpdatedAt: new Date().toISOString() },
    }))
  }

  // Supporters-modus: doel is doel — noteer het doelpunt meteen, zonder een scorer te kiezen.
  const scoreAnon = (side: SimpleSide, points: 1 | 2) =>
    void act(
      { action: 'simplegoal', side, points },
      (s) => ({ ...s, score: { ...s.score, [side]: s.score[side] + points } }),
    )

  const overtime = live && clock >= targetSec

  // Volledig scherm (handig op een tablet bij het veld).
  const rootRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else rootRef.current?.requestFullscreen().catch(() => {})
  }

  const koppelVeldscherm = async () => {
    if (!/^\d{6}$/.test(veldCode.trim())) {
      setVeldMsg({ ok: false, text: 'Voer de 6-cijferige code van het veldscherm in.' })
      return
    }
    setVeldBusy(true)
    setVeldMsg(null)
    try {
      const r = await fetch('/api/veldscherm/koppel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: veldCode.trim(), matchId }),
      })
      const data = (await r.json().catch(() => ({}))) as { error?: string; outcome?: 'paired' | 'queued' }
      if (!r.ok) {
        setVeldMsg({ ok: false, text: data.error ?? 'Koppelen mislukt.' })
        return
      }
      setVeldQueued(data.outcome === 'queued')
      setVeldPaired(true)
      setVeldCode('')
      setVeldMsg(null)
    } catch {
      setVeldMsg({ ok: false, text: 'Koppelen mislukt — probeer opnieuw.' })
    } finally {
      setVeldBusy(false)
    }
  }

  // Verkeerde code getikt (of het verkeerde veld geraakt)? Meteen kunnen rechtzetten zonder eerst
  // naar "Mijn club" → Veldscherm te moeten — zie /api/veldscherm/ontkoppel.
  const ontkoppelVeldscherm = async () => {
    setVeldBusy(true)
    setVeldMsg(null)
    try {
      const r = await fetch('/api/veldscherm/ontkoppel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId }),
      })
      if (!r.ok) {
        const data = (await r.json().catch(() => ({}))) as { error?: string }
        setVeldMsg({ ok: false, text: data.error ?? 'Ontkoppelen mislukt.' })
        return
      }
      setVeldPaired(false)
      setVeldQueued(false)
    } catch {
      setVeldMsg({ ok: false, text: 'Ontkoppelen mislukt — probeer opnieuw.' })
    } finally {
      setVeldBusy(false)
    }
  }

  const homeC = state.teams.home.colors?.primary ?? DEFAULT_HOME_COLOR
  const awayC = state.teams.away.colors?.primary ?? DEFAULT_AWAY_COLOR

  return (
    <div
      className="ssk"
      ref={rootRef}
      style={{ ['--home-c' as string]: homeC, ['--away-c' as string]: awayC }}
    >
      <header className="ssk-top">
        <Link
          href={exitHref}
          className="ssk-home"
          title={`Terug naar ${exitHref === '/club' ? 'Mijn club' : 'het overzicht'} — de wedstrijd blijft gewoon live`}
        >
          <span className="brand">Krachtbal</span> · Aantekentafel
        </Link>
        <span className="ssk-toplinks">
          <button type="button" className="ssk-toplink" onClick={toggleFullscreen}>
            {isFullscreen ? '⛶ Verlaten' : '⛶ Volledig scherm'}
          </button>
          {live && (
            <button type="button" className="ssk-toplink" onClick={() => setVeldOpen((v) => !v)}>
              📡 {veldPaired ? (veldQueued ? 'In wachtrij voor veldscherm' : 'Veldscherm gekoppeld') : 'Veldscherm koppelen'}
            </button>
          )}
          {/* Federatieflow: een blessure tijdens de wedstrijd meteen doorgeven (op het blad, aangifte,
              meldingen). Opent apart, zodat het aantekenen hier gewoon doorloopt. */}
          {!supportersMode && (
            <a href={`/aftekenen/${matchId}#blessure`} target="_blank" rel="noreferrer" className="ssk-toplink">
              🚑 Blessure
            </a>
          )}
          {!supportersMode && (
            <a href={`/api/matchsheet/${matchId}/pdf?nood=1`} target="_blank" rel="noreferrer" className="ssk-toplink">
              📝 Noodblad
            </a>
          )}
          {testspelers && !finished && (
            <button type="button" className={`ssk-toplink ssk-testknop${testAan ? ' aan' : ''}`} aria-pressed={testAan} onClick={() => setTestAan((v) => !v)}>
              🧪 Testspelers {testAan ? 'aan' : 'uit'}
            </button>
          )}
          <Link href={`/veld/${matchId}`} className="ssk-toplink">Veldscherm →</Link>
        </span>
      </header>

      {veldOpen && live && veldPaired && (
        <div className="ssk-veldkoppel" role="group" aria-label="Veldscherm ontkoppelen">
          <span className="ssk-veldkoppel-msg ok">
            {veldQueued ? '📋 In de wachtrij! Springt automatisch over zodra het veld vrijkomt.' : '✓ Veldscherm gekoppeld!'}
          </span>
          <button type="button" className="ssk-veldkoppel-btn ontkoppel" disabled={veldBusy} onClick={() => void ontkoppelVeldscherm()}>
            {veldBusy ? 'Bezig…' : veldQueued ? '✕ Wachtrij annuleren' : '✕ Ontkoppelen'}
          </button>
          {veldMsg && !veldMsg.ok && <span className="ssk-veldkoppel-msg err">{veldMsg.text}</span>}
        </div>
      )}
      {veldOpen && live && !veldPaired && (
        <div className="ssk-veldkoppel" role="group" aria-label="Veldscherm koppelen">
          <input
            className="ssk-veldkoppel-input"
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            value={veldCode}
            onChange={(e) => setVeldCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
          <button type="button" className="ssk-veldkoppel-btn" disabled={veldBusy} onClick={() => void koppelVeldscherm()}>
            {veldBusy ? 'Bezig…' : 'Koppel'}
          </button>
          {veldMsg && <span className={`ssk-veldkoppel-msg ${veldMsg.ok ? 'ok' : 'err'}`}>{veldMsg.text}</span>}
        </div>
      )}

      <WachtrijMeldingen
        geweigerd={geweigerd}
        opnieuw={opnieuw}
        weggooien={weggooien}
        oudeWachtrij={oudeWachtrij}
        oudeVersturen={oudeVersturen}
        oudeWeggooien={oudeWeggooien}
      />
      {(offline || pendingCount > 0) && (
        <div className="ssk-offline" role="status">
          📴 Offline — je blijft aantekenen; {pendingCount > 0 ? `${pendingCount} wijziging${pendingCount === 1 ? '' : 'en'} word${pendingCount === 1 ? 't' : 'en'} bewaard` : 'wijzigingen worden bewaard'} en automatisch gesynct zodra je weer verbinding hebt.
        </div>
      )}

      <div className="ssk-meta">
        <span className="ssk-mode">{reeks ? <>⚡ <span className="ssk-reeks">{reeks}</span></> : '⚡ Aantekenen'}</span>
        <span className={`ssk-status ${status}`}>
          {finished ? 'AFGELOPEN' : live ? `LIVE · H${half}` : 'NOG NIET GESTART'}
        </span>
      </div>

      <div className="ssk-clockrow">
        <span className="ssk-cl-logo home">
          <TeamLogo name={state.teams.home.name} logoUrl={state.teams.home.logoUrl} logoFit={state.teams.home.logoFit} side="home" size="clamp(60px, 15vw, 104px)" ringColor={state.teams.home.colors?.primary ?? null} />
        </span>
        <button
          type="button"
          className={`ssk-clock ${overtime ? 'over' : ''} ${state.match.clockRunning ? 'running' : ''} ${!finished && (!live || (!state.match.clockRunning && clock < 1)) ? 'tostart' : ''}`}
          disabled={finished}
          onClick={tikOpKlok}
        >
          <span className="ssk-clock-time" suppressHydrationWarning>{fmtClock(clock)}</span>
          <span className="ssk-clock-half">
            Helft {half} · {extraMin > 0 ? <>speelt tot <b>{totMinuut}</b> min</> : <>doel {totMinuut} min</>}
            {/* De onderbrekingen erbij: zo zie je meteen waarom deze helft langer loopt. */}
            {extraMin > 0 && <> <span className="ssk-clock-extra">({Math.round(basisSec / 60)} + {extraMin})</span></>}
            {/* In de rust staat de klok op nul en stil. Zonder dit woord is dat niet van een
                vastgelopen tafel te onderscheiden. */}
            {rust && <> · <b>rust</b></>}
          </span>
          {!finished && (
            <span className="ssk-clock-action">
              {geblokkeerd
                ? '🔒 Nog niet startklaar'
                : rust
                ? `▶ Tik om de ${half}e helft te starten`
                : !live || (!state.match.clockRunning && clock < 1)
                  ? '▶ Tik om te starten'
                  : state.match.clockRunning
                    ? '⏸ Tik om te pauzeren'
                    : '▶ Tik om verder te gaan'}
            </span>
          )}
        </button>
        <span className="ssk-cl-logo away">
          <TeamLogo name={state.teams.away.name} logoUrl={state.teams.away.logoUrl} logoFit={state.teams.away.logoFit} side="away" size="clamp(60px, 15vw, 104px)" ringColor={state.teams.away.colors?.primary ?? null} />
        </span>
      </div>

      {geblokkeerd && startKlaar && (
        <div className="ssk-startklaar" role="status">
          <strong>Nog niet klaar om te starten</strong>
          <span>Nog nodig: {startKlaar.ontbreekt.join(', ')}.</span>
          <span className="ssk-startklaar-links">
            <Link href={`/opstelling/${matchId}`} className="ssk-btn zacht">📋 Opstelling</Link>
            <Link href={`/scheidsrechter/${matchId}`} className="ssk-btn zacht">🧑‍⚖️ Scheidsrechter</Link>
          </span>
        </div>
      )}

      {live && !finished && (
        <div className="ssk-clockadj" role="group" aria-label="Klok per minuut bijstellen">
          <button type="button" className="ssk-clockadj-btn" disabled={clock < 1} onClick={() => klokBijstellen(-1)} aria-label="Eén minuut van de klok af">
            − 1 min
          </button>
          <span className="ssk-clockadj-lbl">klok bijstellen</span>
          <button type="button" className="ssk-clockadj-btn" onClick={() => klokBijstellen(1)} aria-label="Eén minuut bij de klok">
            + 1 min
          </button>
        </div>
      )}

      <div className="ssk-board">
        {(['home', 'away'] as SimpleSide[]).map((side) => {
          const team = state.teams[side]
          const teamColor = team.colors?.primary ?? (side === 'home' ? DEFAULT_HOME_COLOR : DEFAULT_AWAY_COLOR)
          const teamInk = readableOnDark(teamColor)
          // Het laatste doelpunt van DEZE ploeg in de lopende helft — wat de ondoen-pijl wegneemt.
          const terug = state.lastSimpleGoalBySide?.[side] ?? null
          return (
            <div
              key={side}
              className={`ssk-team side-${side}`}
              style={{ ['--team-color' as string]: teamColor, ['--team-ink' as string]: teamInk }}
            >
              {/* Ondoen per ploeg, linksboven in de kaart: een misklik bij de ene ploeg zet je
                  recht zonder de andere aan te raken. Uit zodra deze ploeg in deze helft niets
                  meer heeft staan — een afgesloten helft is vergrendeld. */}
              {!finished && (
                <button
                  type="button"
                  className="ssk-undo"
                  disabled={!terug}
                  title={
                    terug
                      ? `Neem +${terug.points} van ${team.name} terug${terug.scorer ? ` (${terug.scorer})` : ''}`
                      : `Niets van ${team.name} om terug te nemen in deze helft`
                  }
                  aria-label={`Laatste doelpunt van ${team.name} terugnemen`}
                  onClick={() =>
                    terug &&
                    act({ action: 'simpleundo', side }, (s) => ({
                      ...s,
                      score: { ...s.score, [side]: Math.max(0, s.score[side] - terug.points) },
                    }))
                  }
                >
                  ↩
                </button>
              )}
              <div className="ssk-team-name">{team.name}</div>
              <div className="ssk-score">{state.score[side]}</div>
              {!finished && (
                <div className="ssk-goalbtns">
                  <button
                    type="button"
                    className="ssk-goal nek"
                    onClick={() => (metSpelers ? setPending({ side, points: 1 }) : scoreAnon(side, 1))}
                  >
                    +1 <small>nekworp</small>
                  </button>
                  <button
                    type="button"
                    className="ssk-goal rug"
                    onClick={() => (metSpelers ? setPending({ side, points: 2 }) : scoreAnon(side, 2))}
                  >
                    +2 <small>rugworp</small>
                  </button>
                </div>
              )}
              {/* Wissel/veldspelers enkel in de gewone modus — in supporters-modus tellen we geen
                  spelers (doel is doel). */}
              {!finished && metSpelers && teamRosterOf(side).length > 0 && (
                <button type="button" className="ssk-wissel" onClick={() => { setSubSide(side); setSubOut(null) }}>
                  ⇄ Wissel · veld: {fieldPlayersOf(side).map((p) => (p.id === kapiteinVan(side) ? `👑${p.shirtNumber}` : `${p.shirtNumber}`)).join(' ') || '—'}
                </button>
              )}
              <div className="ssk-stats">
                <div className="ssk-stat">
                  <span className="ssk-stat-lbl">✖ Kruisjes</span>
                  <span className="ssk-stat-ctrl">
                    {!finished && <button type="button" className="ssk-stat-btn" disabled={state.crosses[side] <= 0} onClick={() => act({ action: 'simplecross', side, delta: -1 })} aria-label="Kruisje min">−</button>}
                    <span className="ssk-stat-n">{state.crosses[side]}</span>
                    {!finished && <button type="button" className="ssk-stat-btn" onClick={() => act({ action: 'simplecross', side, delta: 1 })} aria-label="Kruisje plus">+</button>}
                  </span>
                </div>
                <div className="ssk-stat">
                  <span className="ssk-stat-lbl">⏱ Time-outs</span>
                  <span className="ssk-stat-ctrl">
                    {!finished && <button type="button" className="ssk-stat-btn" disabled={state.timeouts[side] <= 0} onClick={() => act({ action: 'simpletimeout', side, delta: -1 })} aria-label="Time-out min">−</button>}
                    <span className="ssk-stat-n">{state.timeouts[side]}</span>
                    {!finished && <button type="button" className="ssk-stat-btn" disabled={state.timeouts[side] >= 2} onClick={() => act({ action: 'simpletimeout', side, delta: 1 })} aria-label="Time-out plus">+</button>}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {!finished && (
        <div className="ssk-refmin">
          <span className="ssk-refmin-lbl">⏱ Scheidsrechter-minuut</span>
          <span className="ssk-stat-ctrl">
            <button type="button" className="ssk-stat-btn" disabled={state.refereeStops <= 0} onClick={() => act({ action: 'simplerefstop', delta: -1 })} aria-label="SR-minuut min">−</button>
            <span className="ssk-stat-n">{state.refereeStops}</span>
            <button type="button" className="ssk-stat-btn" onClick={() => act({ action: 'simplerefstop', delta: 1 })} aria-label="SR-minuut plus">+</button>
          </span>
        </div>
      )}

      {live && (
        <div className="ssk-controls">
          {/* Ondoen staat nu per ploeg, als pijl linksboven in de ploegkaart — daar hoort het,
              want je wil één ploeg rechtzetten en niet gokken welke de laatste was. */}
          {magHelftAfsluiten(helftStand) && (
            <button type="button" className="ssk-btn primary" onClick={() => setConfirmHalfEnd(true)}>
              {EINDE_HELFT_KNOP}
            </button>
          )}
          {half >= 2 && (
            <button
              type="button"
              className="ssk-btn danger"
              onClick={() =>
                setBevestig({
                  titel: 'Hele wedstrijd beëindigen?',
                  tekst:
                    'De eindstand wordt vastgelegd en het aantekenen stopt. Ging het per ongeluk, dan kan je de wedstrijd daarna nog heropenen — je verliest niets.',
                  knop: '⏹ Ja, de wedstrijd is gedaan',
                  gevaar: true,
                  doe: () => act({ action: 'finish' }),
                })
              }
            >
              ⏹ Einde wedstrijd
            </button>
          )}
          {/* Te vroeg gestart? Terug naar niet-gestart — alles wat ingevoerd is, verdwijnt. */}
          {live && (
          <button
            type="button"
            className="ssk-btn zacht"
            onClick={() =>
              setBevestig({
                titel: 'Terugzetten naar niet-gestart?',
                tekst:
                  'Gebruik dit als de wedstrijd per ongeluk gestart is. Alles wat al ingevoerd werd — doelpunten, kruisjes en de klok — verdwijnt, en de wedstrijd staat weer klaar om later gewoon te beginnen. Dit kan niet ongedaan gemaakt worden.',
                knop: '↺ Ja, terugzetten',
                gevaar: true,
                doe: () => {
                  // Terugzetten wist ook de testwissels: de eerste vier staan er weer.
                  if (testspelers) setField({ home: roster.slice(0, 4).map((p) => p.id), away: roster.slice(5, 9).map((p) => p.id) })
                  return act({ action: 'reset' })
                },
              })
            }
          >
            ↺ Wedstrijd was nog niet bezig
          </button>
          )}
        </div>
      )}

      {finished && (
        <div className="ssk-done">
          ✅ Afgelopen — eindstand <strong>{state.score.home} – {state.score.away}</strong>
          <div className="ssk-after">
            {/* Federatieflow: na de laatste worp volgt het aftekenen (stap 4). Zonder deze knop
                verdween een afgelopen wedstrijd uit Mijn club en wist de tafel niet waar verder. */}
            {!supportersMode && (
              <Link href={`/aftekenen/${matchId}`} className="ssk-btn">✍️ Naar aftekenen →</Link>
            )}
            <Link href={`/match/${matchId}`} className="ssk-btn">Naar wedstrijdpagina</Link>
            {/* Te vroeg op "Einde" gedrukt? Verder doen waar je stond, zonder iets te verliezen. */}
            <button
              type="button"
              className="ssk-btn zacht"
              onClick={() =>
                setBevestig({
                  titel: 'Wedstrijd heropenen?',
                  tekst:
                    'De wedstrijd gaat terug live en je kan verder aantekenen. De score en de kruisjes blijven staan; de klok blijft stil tot je ze zelf weer start.',
                  knop: '🔓 Ja, heropenen',
                  doe: () => act({ action: 'reopen' }),
                })
              }
            >
              🔓 Toch nog niet gedaan?
            </button>
          </div>
        </div>
      )}

      {testspelers && <TestVerloop state={state} />}

      {error && <p className="ssk-error">{error}</p>}

      {bevestig && (
        <div className="ssk-modal-overlay" onClick={() => setBevestig(null)}>
          <div className="ssk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{bevestig.titel}</h3>
            <p className="ssk-confirm-note">{bevestig.tekst}</p>
            <div className="ssk-modal-btns">
              <button type="button" className="ssk-btn" onClick={() => setBevestig(null)}>Nee, terug</button>
              <button
                type="button"
                className={`ssk-btn ${bevestig.gevaar ? 'danger' : 'primary'}`}
                onClick={() => {
                  const doe = bevestig.doe
                  setBevestig(null)
                  void doe()
                }}
              >
                {bevestig.knop}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmHalfEnd && (
        <div className="ssk-modal-overlay" onClick={() => setConfirmHalfEnd(false)}>
          <div className="ssk-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Einde 1e helft — bevestig de stand</h3>
            <div className="ssk-confirm-score">
              <span>{state.teams.home.name}</span>
              <strong>{state.score.home} – {state.score.away}</strong>
              <span>{state.teams.away.name}</span>
            </div>
            <p className="ssk-confirm-note">
              {/* In supportersmodus zit er geen scheidsrechter aan de tafel — hem hier noemen laat
                  de supporter op iemand wachten die niet komt. */}
              {supportersMode
                ? 'Klopt de ruststand? Daarna kan de score van de 1e helft niet meer aangepast worden.'
                : 'De scheidsrechter bevestigt deze stand. Daarna kan de score van de 1e helft niet meer aangepast worden.'}
            </p>
            <div className="ssk-modal-btns">
              <button type="button" className="ssk-btn" onClick={() => setConfirmHalfEnd(false)}>Annuleren</button>
              <button
                type="button"
                className="ssk-btn primary"
                onClick={() => {
                  setConfirmHalfEnd(false)
                  void act({ action: 'simplehalf' })
                }}
              >
                ✓ Bevestigen & naar 2e helft
              </button>
            </div>
          </div>
        </div>
      )}

      {pending && (() => {
        const team = state.teams[pending.side]
        const teamPlayers = fieldPlayersOf(pending.side)
        return (
          <div className="ssk-modal-overlay" onClick={() => setPending(null)}>
            <div className="ssk-modal" onClick={(e) => e.stopPropagation()}>
              <h3>
                Wie scoorde? <span className="ssk-modal-pts">+{pending.points} {pending.points === 2 ? 'rugworp' : 'nekworp'}</span>
              </h3>
              <div className="ssk-modal-team">
                <TeamLogo
                  name={team.name}
                  logoUrl={team.logoUrl}
                  logoFit={team.logoFit}
                  side={pending.side}
                  size="sm"
                  ringColor={team.colors?.primary ?? null}
                />
                <span>{team.name}</span>
              </div>
              {teamPlayers.length === 0 ? (
                <>
                  <p className="ssk-dim">
                    Nog geen spelers ingevuld voor deze ploeg. Je kan het doelpunt tóch noteren en de
                    spelers later aanvullen in de opstelling.
                  </p>
                  <button
                    type="button"
                    className="ssk-goal"
                    onClick={() => {
                      const { side, points } = pending
                      setPending(null)
                      void act(
                        { action: 'simplegoal', side, points },
                        (s) => ({ ...s, score: { ...s.score, [side]: s.score[side] + points } }),
                      )
                    }}
                  >
                    ✓ Noteer +{pending.points} {pending.points === 2 ? 'rugworp' : 'nekworp'} <small>zonder speler</small>
                  </button>
                </>
              ) : (
                <div className="ssk-pick-grid">
                  {teamPlayers.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      className="ssk-pick-player"
                      onClick={() => {
                        const { side, points } = pending
                        setPending(null)
                        void act(
                          { action: 'simplegoal', side, points, playerId: p.id, shirtNumber: p.shirtNumber, playerName: p.name },
                          // Optimistisch: de score loopt meteen verder, ook zonder internet.
                          (s) => ({ ...s, score: { ...s.score, [side]: s.score[side] + points } }),
                        )
                      }}
                    >
                      <span className="ssk-pick-num">{p.shirtNumber}</span>
                      <span className="ssk-pick-naam">{firstName(p.name)}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="ssk-modal-btns">
                <button type="button" className="ssk-btn" onClick={() => { const s = pending.side; setPending(null); setSubSide(s); setSubOut(null) }}>⇄ Wissel</button>
                <button type="button" className="ssk-btn" onClick={() => setPending(null)}>Annuleren</button>
              </div>
            </div>
          </div>
        )
      })()}

      {subSide && (() => {
        const side = subSide
        const team = state.teams[side]
        const onField = fieldPlayersOf(side)
        const bench = teamRosterOf(side).filter((p) => !field[side].includes(p.id))
        const captainId = kapiteinVan(side)
        // De kapitein ging eruit (of staat niet meer op het veld) → er moet een nieuwe aangeduid worden.
        const mustPickCaptain = needCaptain === side
        return (
          <div className="ssk-modal-overlay" onClick={() => { if (!mustPickCaptain) { setSubSide(null); setSubOut(null) } }}>
            <div className="ssk-modal" onClick={(e) => e.stopPropagation()}>
              <h3>{mustPickCaptain ? 'Nieuwe kapitein' : 'Wissel'} <span className="ssk-modal-pts">{team.name}</span></h3>
              {mustPickCaptain ? (
                <>
                  <p className="ssk-sub-hint">👑 De kapitein ging eruit — tik wie nu kapitein is.</p>
                  <div className="ssk-sub-sec">
                    <div className="ssk-pick-grid">
                      {onField.map((p) => (
                        <button
                          type="button"
                          key={p.id}
                          className="ssk-pick-player"
                          onClick={() => { void act({ action: 'setcaptain', side, playerId: p.id }); setNeedCaptain(null) }}
                        >
                          <span className="ssk-pick-num">{p.shirtNumber}</span>
                          <span className="ssk-pick-naam">{firstName(p.name)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="ssk-sub-hint">{subOut == null ? 'Tik wie eruit gaat …' : 'Tik wie erin komt …'}</p>
                  <div className="ssk-sub-sec">
                    <span className="ssk-sub-lbl">Op het veld</span>
                    <div className="ssk-pick-grid">
                      {onField.map((p) => (
                        <button type="button" key={p.id} className={`ssk-pick-player ${subOut === p.id ? 'sel' : ''}`} onClick={() => setSubOut(subOut === p.id ? null : p.id)}>
                          {p.id === captainId && <span className="ssk-cap-badge" aria-hidden>👑</span>}
                          <span className="ssk-pick-num">{p.shirtNumber}</span>
                          <span className="ssk-pick-naam">{firstName(p.name)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="ssk-sub-sec">
                    <span className="ssk-sub-lbl">Bank</span>
                    {bench.length === 0 ? (
                      <p className="ssk-dim">Geen wisselspelers.</p>
                    ) : (
                      <div className="ssk-pick-grid">
                        {bench.map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            className="ssk-pick-player bench"
                            disabled={subOut == null && field[side].length >= 4}
                            onClick={() => {
                              const wasCaptain = subOut != null && subOut === captainId
                              const cur = field[side]
                              const next = subOut != null ? cur.map((id) => (id === subOut ? p.id : id)) : cur.length < 4 ? [...cur, p.id] : cur
                              setField((f) => ({ ...f, [side]: next }))
                              setSubOut(null)
                              // De wissel hoort op het wedstrijdblad (reglement §9: wie eruit, wie erin) en
                              // moet een refresh of een ander toestel overleven: naar de server, via de
                              // wachtrij (ook offline). Enkel met een volledig veld — zo verwacht setLineup het.
                              if (next.length === Math.min(4, teamRosterOf(side).length)) {
                                void act({ action: 'setlineup', side, playerIds: next })
                              }
                              // Ging de kapitein eruit, dan moet er meteen een nieuwe aangeduid worden.
                              if (wasCaptain) setNeedCaptain(side)
                            }}
                          >
                            <span className="ssk-pick-num">{p.shirtNumber}</span>
                            <span className="ssk-pick-naam">{firstName(p.name)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="ssk-modal-btns">
                    <button type="button" className="ssk-btn primary" onClick={() => { setSubSide(null); setSubOut(null) }}>Klaar</button>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
