'use client'

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import Ic from '@/components/Ic'
import { KrachtbalIcon } from '@/components/KrachtbalIcon'
import { TeamLogo } from '@/components/TeamLogo'
import type { ClubLogoMeta } from '@/lib/club-logo-lookup'
import { haltes, lopendeStand, race, type Blad, type Prijs } from '@/lib/tijdreis'

import { ClubNaam, SpelerNaam } from './EntityLinks'
import './tijdreis.css'

const TEMPO = 900
const Teken = ({ soort, maat }: { soort: Prijs['soort']; maat: number }) =>
  soort === 'titel' ? <KrachtbalIcon kleur="geel" size={maat} naam="" /> : <span className={`tr-teken ${soort}`} style={{ fontSize: maat * 0.62 }} aria-hidden><Ic>{soort === 'beker' ? '🏆' : '⭐'}</Ic></span>

/**
 * Door de jaren bladeren: schuif over de balkjes, veeg, spring naar een hoogtepunt of laat de jaren vanzelf lopen.
 * Voor één club toont het haar prijzenkast van dat jaar, anders alle kampioenen en de race om de meeste prijzen.
 */
export function Tijdreis({ bladen, club = false, logos }: { bladen: Blad[]; club?: boolean; logos?: Record<string, ClubLogoMeta> }) {
  const [i, setI] = useState(bladen.length - 1)
  const [speelt, setSpeelt] = useState(false)
  const [alles, setAlles] = useState(false)
  const veeg = useRef<{ x: number; y: number } | null>(null)
  const chips = useRef<HTMLDivElement>(null)

  const stand = useMemo(() => lopendeStand(bladen), [bladen])
  const plaatsen = useMemo(() => (club ? [] : race(bladen)), [bladen, club])
  const stops = useMemo(() => haltes(bladen, club), [bladen, club])
  const hoogste = useMemo(() => Math.max(1, ...bladen.map((b) => b.prijzen.length)), [bladen])
  const laatste = bladen.length - 1

  useEffect(() => {
    if (!speelt) return
    if (i >= laatste) {
      setSpeelt(false)
      return
    }
    const t = setTimeout(() => setI(i + 1), TEMPO)
    return () => clearTimeout(t)
  }, [speelt, i, laatste])
  // Het hoogtepunt van dit jaar schuift in beeld, zonder de pagina zelf te verschuiven.
  useEffect(() => {
    const rij = chips.current
    const aan = rij?.querySelector<HTMLElement>('[aria-current]')
    if (rij && aan) rij.scrollTo({ left: aan.offsetLeft - rij.clientWidth / 2 + aan.clientWidth / 2, behavior: 'smooth' })
  }, [i])

  if (!bladen.length) return null
  const blad = bladen[i]
  const naar = (n: number) => {
    const doel = Math.min(laatste, Math.max(0, n))
    if (doel !== i) navigator.vibrate?.(5)
    setSpeelt(false)
    setI(doel)
  }
  const speel = () => {
    if (!speelt && i >= laatste) setI(0)
    setSpeelt(!speelt)
  }
  const top = club && hoogste > 1 && blad.prijzen.length === hoogste
  const titels = blad.prijzen.filter((p) => p.soort === 'titel')
  const groepen: [string, Prijs[]][] = [['Speler van het jaar', blad.prijzen.filter((p) => p.soort === 'speler')], ['Kampioenen', titels], ['Bekers', blad.prijzen.filter((p) => p.soort === 'beker')]]

  return (
    <section className={`tr${top ? ' tr-top' : ''}`} aria-label="Tijdreis door de erelijst">
      <div className="tr-kop">
        <button type="button" className="tr-stap" onClick={() => naar(i - 1)} disabled={i === 0} aria-label="Een jaar terug">‹</button>
        <h2 className="tr-jaar" key={blad.jaar}>{blad.jaar}<small>{blad.seizoen}</small></h2>
        <button type="button" className="tr-stap" onClick={() => naar(i + 1)} disabled={i === laatste} aria-label="Een jaar verder">›</button>
      </div>

      <div className="tr-lat">
        <button type="button" className="tr-speel" onClick={speel} aria-label={speelt ? 'Pauze' : 'Laat de jaren lopen'}><Ic>{speelt ? '⏸' : '▶'}</Ic></button>
        <div className="tr-balken">
          <div className="tr-staven" aria-hidden>
            {bladen.map((b, n) => <i key={b.jaar} className={n === i ? 'nu' : n < i ? 'voorbij' : ''} style={{ height: `${b.prijzen.length ? 14 + (b.prijzen.length / hoogste) * 86 : 5}%` }} />)}
          </div>
          <input type="range" min={0} max={laatste} value={i} onChange={(e) => naar(Number(e.target.value))} aria-label="Jaar" aria-valuetext={`${blad.jaar}, ${blad.prijzen.length} prijzen`} />
          <div className="tr-schaal" aria-hidden><span>{bladen[0].jaar}</span><span>{bladen[laatste].jaar}</span></div>
        </div>
      </div>

      {stops.length > 0 && (
        <div className="tr-haltes" ref={chips} role="group" aria-label="Hoogtepunten">
          {stops.map((h) => <button key={h.jaar} type="button" aria-current={h.jaar === blad.jaar ? 'true' : undefined} onClick={() => naar(h.jaar - bladen[0].jaar)}>{h.tekst}</button>)}
        </div>
      )}

      {club ? (
        <ul className="tr-tellers" aria-label={`Tot en met ${blad.jaar}`}>
          {([['titel', 'titel', 'titels'], ['beker', 'beker', 'bekers'], ['speler', 'spelersprijs', 'spelersprijzen']] as const).map(([soort, een, meer]) => {
            const n = stand[i][soort]
            const erbij = blad.prijzen.filter((p) => p.soort === soort).length
            return <li key={soort} className={n ? '' : 'leeg'}><Teken soort={soort} maat={30} /><b>{n}{erbij > 0 && <em key={blad.jaar}>+{erbij}</em>}</b><span>{n === 1 ? een : meer}</span></li>
          })}
        </ul>
      ) : (
        <Race plaatsen={plaatsen} i={i} logos={logos} jaar={blad.jaar} />
      )}

      <div
        className="tr-kast"
        aria-live={speelt ? 'off' : 'polite'}
        onTouchStart={(e) => { veeg.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={(e) => {
          const v = veeg.current
          veeg.current = null
          if (!v) return
          const dx = e.changedTouches[0].clientX - v.x
          if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - v.y)) naar(i + (dx < 0 ? 1 : -1))
        }}
      >
        {blad.prijzen.length === 0 ? (
          <p className="tr-stil">{blad.stil ?? 'Een jaar zonder prijzen'}</p>
        ) : club ? (
          <ul className="tr-plank" key={blad.jaar}>
            {blad.prijzen.map((p, n) => (
              <li key={n} style={{ '--n': n } as CSSProperties}><Teken soort={p.soort} maat={52} /><b>{p.wie ? <SpelerNaam naam={p.wie} /> : p.wat}</b>{(p.wie || p.soort === 'beker') && <span>{p.wie ? p.wat : 'Beker'}</span>}</li>
            ))}
          </ul>
        ) : (
          groepen.map(([naam, prijzen]) => prijzen.length > 0 && (
            <div key={naam} className="tr-groep">
              <h3>{naam}</h3>
              <ul>
                {(alles || naam !== 'Kampioenen' ? prijzen : prijzen.slice(0, 6)).map((p, n) => (
                  <li key={n}><span>{p.wat}</span><b>{p.wie ? <SpelerNaam naam={p.wie} /> : <ClubNaam naam={p.club} logos={logos} />}</b></li>
                ))}
              </ul>
              {naam === 'Kampioenen' && prijzen.length > 6 && <button type="button" className="tr-meer" onClick={() => setAlles(!alles)}>{alles ? 'Toon minder' : `Alle ${prijzen.length} kampioenen`}</button>}
            </div>
          ))
        )}
      </div>
    </section>
  )
}

/** De vijf clubs met de meeste prijzen, zoals het er dat jaar voor stond. Wie iemand voorbijgaat, schuift omhoog. */
function Race({ plaatsen, i, logos, jaar }: { plaatsen: ReturnType<typeof race>; i: number; logos?: Record<string, ClubLogoMeta>; jaar: number }) {
  // Elke club die ooit bij de vijf hoorde krijgt een vaste rij: zo schuift ze in plaats van te verspringen.
  const clubs = useMemo(() => [...new Set(plaatsen.flat().map((p) => p.club))], [plaatsen])
  const nu = plaatsen[i]
  const meest = Math.max(1, nu[0]?.aantal ?? 1)
  return (
    <div className="tr-race">
      <h3>Meeste prijzen tot en met {jaar}</h3>
      <ol style={{ '--rijen': 5 } as CSSProperties}>
        {clubs.map((club) => {
          const r = nu.findIndex((p) => p.club === club)
          const p = nu[r]
          const meta = logos?.[club]
          return (
            <li key={club} aria-hidden={!p} className={p ? '' : 'weg'} style={{ '--r': r < 0 ? 5 : r, '--w': p ? p.aantal / meest : 0.1, '--k': meta?.colorPrimary ?? 'var(--accent)' } as CSSProperties}>
              <TeamLogo name={club} logoUrl={meta?.logoUrl ?? null} logoFit={meta?.logoFit ?? null} side="home" size="30px" ringColor={meta?.colorPrimary} />
              <div><span>{club}</span><i /></div>
              <b>{p?.aantal ?? ''}{p && p.erbij > 0 && <em key={jaar}>+{p.erbij}</em>}</b>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
