'use client'

import { ArrowRight, Check, CircleAlert, CircleCheck, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { brusselsWallUtc, dateStrBE, formatDateBE, formatTimeBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import { post } from '@/lib/post'
import { formatEuro } from '@/lib/vergoeding'
import type { Controle, VerplaatsingRij } from '@/lib/verplaatsing'

export type Wedstrijd = { id: number; datum: string; thuis: string; uit: string; isThuis: boolean; reeks: string }

const REDENEN = ['Te weinig spelers', 'Terrein niet vrij', 'Andere wedstrijd', 'Overmacht']
const LOPEND = new Set(['wacht_tegenpartij', 'wacht_federatie'])
const kort = (d: string) => `${formatDateBE(d, { weekday: 'short', day: 'numeric', month: 'short' })} ${formatTimeBE(d)}`

export function Verplaatsen({ club, wedstrijden, aanvragen, start }: { club: number; wedstrijden: Wedstrijd[]; aanvragen: VerplaatsingRij[]; start: number | null }) {
  const lopend = new Map(aanvragen.filter((a) => LOPEND.has(a.status)).map((a) => [a.matchId, a]))
  const [kies, setKies] = useState<number | null>(start != null && !lopend.has(start) ? start : null)
  const [enkelThuis, setEnkelThuis] = useState(false)
  const gekozen = wedstrijden.find((w) => w.id === kies)
  const lijst = wedstrijden.filter((w) => !lopend.has(w.id) && (!enkelThuis || w.isThuis))

  return (
    <div className="vp">
      {aanvragen.length > 0 && (
        <ul className="vp-lijst">
          {aanvragen.map((a) => <Aanvraag key={a.id} a={a} club={club} />)}
        </ul>
      )}
      {wedstrijden.some((w) => w.isThuis) && (
        <div className="vp-chips" role="group" aria-label="Welke wedstrijden">
          <button type="button" aria-pressed={!enkelThuis} onClick={() => setEnkelThuis(false)}>Alles</button>
          <button type="button" aria-pressed={enkelThuis} onClick={() => setEnkelThuis(true)}>Thuis</button>
        </div>
      )}
      {!lijst.length && <p className="empty">Geen wedstrijden.</p>}
      <ul className="vp-lijst">
        {lijst.map((w) => (
          <li key={w.id}>
            <button type="button" className="vp-wedstrijd" onClick={() => setKies(w.id)}>
              <span className="vp-datum">{formatDateBE(w.datum, { weekday: 'short', day: 'numeric', month: 'numeric' })}<b>{formatTimeBE(w.datum)}</b></span>
              <span className="vp-wat"><strong>{w.thuis} – {w.uit}</strong><small>{w.isThuis ? 'Thuis' : 'Uit'} · {w.reeks}</small></span>
              <ArrowRight size={20} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {gekozen && <Voorstel key={gekozen.id} w={gekozen} onKlaar={() => setKies(null)} />}
    </div>
  )
}

/** Een lopende of net behandelde aanvraag, met waar ze staat. */
function Aanvraag({ a, club }: { a: VerplaatsingRij; club: number }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [bezwaar, setBezwaar] = useState<string | null>(null)
  const mijn = a.aanvragerId === club
  const ja = a.status === 'goedgekeurd'
  const nee = a.status === 'afgewezen' || a.status === 'geweigerd'
  // De uitclub vraagt het eerst aan de thuisclub; een thuisclub gaat rechtstreeks naar de federatie.
  const viaTegenpartij = a.status === 'wacht_tegenpartij' || a.status === 'geweigerd'
  const stappen: [string, 'ok' | 'nu' | 'nee' | ''][] = [
    ['Voorgesteld', 'ok'],
    ...(viaTegenpartij ? [['Tegenpartij', a.status === 'geweigerd' ? 'nee' : 'nu'] as [string, 'nu' | 'nee']] : []),
    ['Federatie', ja ? 'ok' : a.status === 'afgewezen' ? 'nee' : a.status === 'wacht_federatie' ? 'nu' : ''],
  ]
  const doe = async (actie: string, klaar: string, opmerking?: string) => {
    setBezig(true)
    try {
      await post(`/api/match/${a.matchId}/verplaatsing`, { actie, id: a.id, opmerking })
      toast('success', klaar)
      setBezwaar(null)
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  return (
    <li className={`vp-aanvraag${ja ? ' ja' : nee ? ' nee' : ''}`}>
      <strong>{a.titel}</strong>
      <p className="vp-van">
        {a.oorspronkelijk && <s>{kort(a.oorspronkelijk)}</s>} <ArrowRight size={15} aria-hidden /> <b>{kort(a.voorgesteld)}</b>
      </p>
      <ol>
        {stappen.map(([n, s]) => (
          <li key={n} className={s}>
            <i aria-hidden>{s === 'ok' ? <Check size={13} strokeWidth={4} /> : s === 'nee' ? <X size={13} strokeWidth={4} /> : null}</i> {n}
            <span className="vp-sr">{s === 'ok' ? 'in orde' : s === 'nee' ? 'nee' : s === 'nu' ? 'bezig' : 'nog niet'}</span>
          </li>
        ))}
      </ol>
      {(a.federatieOpmerking || a.tegenpartijOpmerking) && <p className="vp-opm">“{a.federatieOpmerking || a.tegenpartijOpmerking}”</p>}
      {LOPEND.has(a.status) && (
        <div className="vp-acties">
          {mijn ? (
            <button type="button" disabled={bezig} onClick={() => doe('intrekken', 'Ingetrokken')}>Trek in</button>
          ) : bezwaar != null ? (
            <>
              <input aria-label="Waarom past het niet?" placeholder="Waarom?" maxLength={300} value={bezwaar} onChange={(e) => setBezwaar(e.target.value)} />
              <button type="button" className="nee" disabled={bezig || !bezwaar.trim()} onClick={() => doe(a.status === 'wacht_tegenpartij' ? 'weigeren' : 'bezwaar', 'Doorgegeven', bezwaar)}>Stuur</button>
            </>
          ) : (
            <>
              {a.status === 'wacht_tegenpartij' && <button type="button" className="ja" disabled={bezig} onClick={() => doe('akkoord', 'Akkoord')}><Check size={17} strokeWidth={3} aria-hidden /> Akkoord</button>}
              {!a.tegenpartijOpmerking && <button type="button" className="nee" disabled={bezig} onClick={() => setBezwaar('')}><X size={17} strokeWidth={3} aria-hidden /> Past niet</button>}
            </>
          )}
        </div>
      )}
    </li>
  )
}

function Voorstel({ w, onKlaar }: { w: Wedstrijd; onKlaar: () => void }) {
  const router = useRouter()
  const nu = dateStrBE(new Date(w.datum))
  const za = zaterdagVan(nu)
  const vandaag = dateStrBE()
  // Eerst hetzelfde weekend, dan de vier volgende. Wat voorbij is of nu al zo staat, valt weg.
  const dagen = [0, 1, 2, 3, 4].flatMap((n) => [shiftDateStr(za, n * 7), shiftDateStr(za, n * 7 + 1)]).filter((d) => d > vandaag && d !== nu)
  const [dag, setDag] = useState(dagen[0] ?? shiftDateStr(nu, 7))
  const [uur, setUur] = useState(formatTimeBE(w.datum))
  const [reden, setReden] = useState('')
  const [bezig, setBezig] = useState(false)
  const [controle, setControle] = useState<{ voor: string; c: Controle } | null>(null)

  const moment = (() => {
    const [y, m, d] = dag.split('-').map(Number)
    const [h, min] = uur.split(':').map(Number)
    return y && Number.isFinite(h) && Number.isFinite(min) ? brusselsWallUtc(y, m, d, h, min).toISOString() : ''
  })()
  useEffect(() => {
    if (!moment) return
    const stop = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/match/${w.id}/verplaatsing?voorgesteld=${encodeURIComponent(moment)}`, { credentials: 'include', signal: stop.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((c: Controle | null) => c && setControle({ voor: moment, c }))
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(t)
      stop.abort()
    }
  }, [moment, w.id])
  const c = controle?.voor === moment ? controle.c : null

  const stuur = async () => {
    setBezig(true)
    try {
      await post(`/api/match/${w.id}/verplaatsing`, { actie: 'aanvragen', voorgesteld: moment, reden })
      toast('success', w.isThuis ? 'Naar de federatie gestuurd' : 'Naar de thuisploeg gestuurd')
      onKlaar()
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
      setBezig(false)
    }
  }

  return (
    <FedDialoog titel={`${w.thuis} – ${w.uit}`} onClose={onKlaar}>
      <div className="vp-form">
        <p className="vp-nu">Nu {kort(w.datum)}</p>
        <div className="vp-dagen" role="group" aria-label="Nieuwe dag">
          {dagen.map((d) => (
            <button key={d} type="button" aria-pressed={dag === d} onClick={() => setDag(d)}>
              {formatDateBE(`${d}T12:00:00Z`, { weekday: 'short' })}
              <b>{formatDateBE(`${d}T12:00:00Z`, { day: 'numeric', month: 'short' })}</b>
            </button>
          ))}
        </div>
        <div className="vp-moment">
          <label>Dag<input type="date" min={shiftDateStr(vandaag, 1)} value={dag} onChange={(e) => e.target.value && setDag(e.target.value)} /></label>
          <label>Uur<input type="time" step={300} value={uur} onChange={(e) => setUur(e.target.value)} /></label>
        </div>
        <ul className="vp-controle" aria-live="polite">
          {c?.punten.map((p) => <li key={p.tekst} className={p.ok ? 'ok' : 'let'}>{p.ok ? <CircleCheck size={17} aria-hidden /> : <CircleAlert size={17} aria-hidden />} {p.tekst}</li>)}
        </ul>
        <div className="vp-chips" role="group" aria-label="Reden">
          {REDENEN.map((r) => <button key={r} type="button" aria-pressed={reden === r} onClick={() => setReden(reden === r ? '' : r)}>{r}</button>)}
        </div>
        <input aria-label="Reden" placeholder="Reden" maxLength={300} value={reden} onChange={(e) => setReden(e.target.value)} />
        <button type="button" className="vp-stuur" disabled={bezig || !moment || !reden.trim()} onClick={stuur}>
          Stel voor: {moment ? kort(moment) : '…'}
        </button>
        {c != null && c.kost > 0 && <small>Kan {formatEuro(c.kost)} kosten.</small>}
      </div>
    </FedDialoog>
  )
}
