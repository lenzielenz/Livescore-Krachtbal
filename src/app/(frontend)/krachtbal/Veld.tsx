'use client'

import { Pause, Play } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { type Beeld, duurVan, type Punt, TAFERELEN, VELD } from '@/lib/spel-uitleg'

// Het bewegende veld. De tekening staat er meteen (eerste beeld, ook zonder JavaScript); daarna schuift één
// klok de spelers en de bal door de beelden. Buiten beeld of op een ander tabblad staat de klok stil.

const zacht = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const tussen = (a: Punt, b: Punt, t: number): Punt => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
]
const boog = (b: Beeld['bal']) =>
  `M${b.van[0]} ${b.van[1]} Q${(b.van[0] + b.naar[0]) / 2} ${(b.van[1] + b.naar[1]) / 2 - b.h * 1.3} ${b.naar[0]} ${b.naar[1]}`

function Speler({
  nr,
  kleur,
  zet,
}: {
  nr: number
  kleur: string
  zet: (el: SVGGElement | null) => void
}) {
  return (
    <g ref={zet}>
      <g transform="scale(1.45)">
        <ellipse cy="9" rx="9" ry="3.4" fill="#000" opacity="0.28" />
        <path d="M-7.5 7c0-7 3-9.5 7.5-9.500S7.5 0 7.5 7z" fill={kleur} />
        <circle cy="-7" r="5" fill="#f3c9a5" />
        <text y="5.2" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#06121f">
          {nr}
        </text>
      </g>
    </g>
  )
}

export function Veld() {
  const [nu, setNu] = useState(0)
  const [speelt, setSpeelt] = useState(true)
  const [sporen, setSporen] = useState<{ d: string; n: number; op: Punt }[]>([])
  const [beeld, setBeeld] = useState(0)
  const kader = useRef<HTMLDivElement>(null)
  const balk = useRef<HTMLSpanElement>(null)
  const a = useRef<(SVGGElement | null)[]>([])
  const b = useRef<(SVGGElement | null)[]>([])
  const bal = useRef<SVGGElement>(null)
  const schaduw = useRef<SVGEllipseElement>(null)
  const tijd = useRef(0)
  const t = TAFERELEN[nu]!

  const teken = useCallback(
    (ms: number) => {
      const taf = TAFERELEN[nu]!
      let rest = ms
      let i = 0
      while (i < taf.beelden.length - 1 && rest >= taf.beelden[i]!.ms) rest -= taf.beelden[i++]!.ms
      const f = taf.beelden[i]!
      const vorige = taf.beelden[Math.max(0, i - 1)]!
      const p = Math.min(1, rest / f.ms)
      const loop = zacht(Math.min(1, p / 0.8))
      for (let k = 0; k < 4; k++) {
        const pa = tussen(vorige.a[k]!, f.a[k]!, loop)
        const pb = tussen(vorige.b[k]!, f.b[k]!, loop)
        a.current[k]?.setAttribute(
          'transform',
          `translate(${pa[0].toFixed(1)} ${pa[1].toFixed(1)})`,
        )
        b.current[k]?.setAttribute(
          'transform',
          `translate(${pb[0].toFixed(1)} ${pb[1].toFixed(1)})`,
        )
      }
      const v = f.bal.h ? Math.min(1, Math.max(0, (p - 0.12) / 0.76)) : loop
      const grond = tussen(f.bal.van, f.bal.naar, v)
      const op = grond[1] - 4 * v * (1 - v) * f.bal.h * 0.65
      // In de handen houdt de speler de bal naast zich: zo blijft zijn nummer leesbaar.
      const hand = f.bal.h ? 1 - Math.min(1, v * 6) : vorige.bal.h && i > 0 ? loop : 1
      const naast = hand * (f.bal.van[0] > VELD.midden + 80 ? -12 : 12)
      bal.current?.setAttribute(
        'transform',
        `translate(${(grond[0] + naast).toFixed(1)} ${op.toFixed(1)}) scale(${(1 + (grond[1] - op) / 130).toFixed(2)})`,
      )
      schaduw.current?.setAttribute('cx', (grond[0] + naast).toFixed(1))
      schaduw.current?.setAttribute('cy', (grond[1] + 5).toFixed(1))
      if (balk.current)
        balk.current.style.transform = `scaleX(${Math.min(1, ms / duurVan(taf)).toFixed(3)})`
      setBeeld((o) => (o === i ? o : i))
      const klaar = taf.beelden.slice(0, i + (p > 0.9 ? 1 : 0)).filter((x) => x.worp)
      setSporen((o) =>
        o.length === klaar.length && o.every((s, k) => s.d === boog(klaar[k]!.bal))
          ? o
          : klaar.map((x) => ({ d: boog(x.bal), n: x.worp!, op: x.bal.naar })),
      )
    },
    [nu],
  )

  const kies = useCallback((i: number) => {
    tijd.current = 0
    setNu((i + TAFERELEN.length) % TAFERELEN.length)
  }, [])

  // Wie minder beweging vraagt, krijgt het laatste beeld met alle worpen erop.
  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = requestAnimationFrame(() => {
      setSpeelt(false)
      tijd.current = duurVan(TAFERELEN[nu]!) - 1
      teken(tijd.current)
    })
    return () => cancelAnimationFrame(id)
  }, [nu, teken])

  useEffect(() => {
    if (!speelt) return
    let id = 0
    let vorig = 0
    let zichtbaar = true
    const kijk = new IntersectionObserver(([e]) => (zichtbaar = Boolean(e?.isIntersecting)))
    if (kader.current) kijk.observe(kader.current)
    const tik = (klok: number) => {
      const stap = vorig ? Math.min(60, klok - vorig) : 0
      vorig = klok
      if (zichtbaar) {
        tijd.current += stap
        if (tijd.current >= duurVan(TAFERELEN[nu]!) + 700) return kies(nu + 1)
        teken(tijd.current)
      }
      id = requestAnimationFrame(tik)
    }
    id = requestAnimationFrame(tik)
    return () => {
      cancelAnimationFrame(id)
      kijk.disconnect()
    }
  }, [kies, nu, speelt, teken])

  const f = t.beelden[Math.min(beeld, t.beelden.length - 1)]!
  const licht = f.licht
  return (
    <div className="kb-spel" ref={kader}>
      <div className="kb-veld">
        <svg
          viewBox={`-6 -14 ${VELD.l + 12} ${VELD.b + 28}`}
          role="img"
          aria-label={`${t.titel}. ${t.tekst}`}
        >
          <defs>
            <linearGradient id="kb-gras" x1="0" x2="1">
              <stop offset="0" stopColor="#1c6b4a" />
              <stop offset="1" stopColor="#1a5f55" />
            </linearGradient>
            <radialGradient id="kb-bal" cx="36%" cy="30%" r="80%">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.6" stopColor="#f1f3f1" />
              <stop offset="1" stopColor="#a9afac" />
            </radialGradient>
          </defs>
          <rect x="-6" y="-14" width={VELD.l + 12} height={VELD.b + 28} rx="12" fill="#12463a" />
          <rect width={VELD.l} height={VELD.b} fill="url(#kb-gras)" />
          {[0, 2, 4, 6].map((k) => (
            <rect
              key={k}
              x={VELD.doelA + k * 38.86}
              width="38.86"
              height={VELD.b}
              fill="#fff"
              opacity="0.035"
            />
          ))}
          <rect
            width={VELD.doelA}
            height={VELD.b}
            fill="#6fb2ff"
            opacity={licht === 'doelen' ? 0.42 : 0.22}
            className="kb-zone"
          />
          <rect
            x={VELD.doelB}
            width={VELD.l - VELD.doelB}
            height={VELD.b}
            fill="#ff8a6b"
            opacity={licht === 'doelen' ? 0.46 : 0.24}
            className="kb-zone"
          />
          <g stroke="#fff" fill="none" strokeWidth="2">
            <rect
              width={VELD.l}
              height={VELD.b}
              strokeWidth={licht === 'zijlijn' ? 5 : 2}
              stroke={licht === 'zijlijn' ? '#f6c544' : '#fff'}
            />
            <path d={`M${VELD.doelA} 0V${VELD.b}M${VELD.doelB} 0V${VELD.b}`} />
            <path
              d={`M${VELD.midden} 0V${VELD.b}`}
              strokeWidth={licht === 'midden' ? 5 : 2}
              stroke={licht === 'midden' ? '#f6c544' : '#fff'}
            />
            <path
              d={`M${VELD.vrijA} 0V${VELD.b}M${VELD.vrijB} 0V${VELD.b}`}
              strokeDasharray="6 6"
              opacity="0.7"
            />
          </g>
          <g fill="#fff" fontSize="11" fontWeight="800" textAnchor="middle" opacity="0.8">
            <text transform={`translate(20 ${VELD.b / 2}) rotate(-90)`}>DOELGEBIED</text>
            <text transform={`translate(${VELD.l - 20} ${VELD.b / 2}) rotate(90)`}>DOELGEBIED</text>
          </g>
          {licht === 'afstand' && (
            <g className="kb-afstand">
              <circle
                cx="270"
                cy="100"
                r="34"
                fill="none"
                stroke="#f6c544"
                strokeWidth="2.5"
                strokeDasharray="5 4"
              />
              <text
                x="270"
                y="152"
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fill="#f6c544"
              >
                2 m
              </text>
              <circle
                cx="270"
                cy="100"
                r="25"
                fill="none"
                stroke="#fff"
                strokeWidth="3"
                pathLength="1"
                strokeDasharray="1"
                className="kb-tel"
                transform="rotate(-90 270 100)"
              />
            </g>
          )}
          {sporen.map((s, i) => (
            <g key={`${nu}-${i}`}>
              <path
                d={s.d}
                fill="none"
                stroke="#fff"
                strokeWidth="1.8"
                strokeDasharray="4 5"
                opacity="0.65"
              />
              <circle cx={s.op[0]} cy={s.op[1] + 15} r="7" fill="#06121f" stroke="#fff" />
              <text
                x={s.op[0]}
                y={s.op[1] + 18.5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill="#fff"
              >
                {s.n}
              </text>
            </g>
          ))}
          <ellipse
            ref={schaduw}
            cx={t.beelden[0]!.bal.van[0]}
            cy={t.beelden[0]!.bal.van[1] + 5}
            rx="6"
            ry="2.6"
            opacity="0.4"
          />
          {[0, 1, 2, 3].map((k) => (
            <Speler
              key={`b${k}`}
              nr={k + 1}
              kleur="#ff8a6b"
              zet={(el) => {
                b.current[k] = el
              }}
            />
          ))}
          {[0, 1, 2, 3].map((k) => (
            <Speler
              key={`a${k}`}
              nr={k + 1}
              kleur="#6fb2ff"
              zet={(el) => {
                a.current[k] = el
              }}
            />
          ))}
          <g ref={bal}>
            <circle r="6" fill="url(#kb-bal)" stroke="#6d736f" strokeWidth="0.7" />
            <path
              d="M-5 -2.500Q0 1 5 -2.500M-4 4Q0 0 4 4"
              fill="none"
              stroke="#8d928e"
              strokeWidth="0.9"
            />
          </g>
          {f.roep && (
            <g
              key={`${nu}-${beeld}`}
              className="kb-roep"
              style={{ transformOrigin: `${f.bal.naar[0]}px ${f.bal.naar[1]}px` }}
            >
              <rect
                x={Math.min(VELD.l - 88, Math.max(0, f.bal.naar[0] - 44))}
                y={f.bal.naar[1] < 50 ? f.bal.naar[1] + 14 : f.bal.naar[1] - 46}
                width="88"
                height="26"
                rx="13"
                fill={f.roep.goed ? '#2fd18b' : '#f6c544'}
              />
              <text
                x={Math.min(VELD.l - 44, Math.max(44, f.bal.naar[0]))}
                y={f.bal.naar[1] < 50 ? f.bal.naar[1] + 32 : f.bal.naar[1] - 28}
                textAnchor="middle"
                fontSize="14"
                fontWeight="800"
                fill="#06121f"
              >
                {f.roep.t}
              </text>
            </g>
          )}
        </svg>
        <span className="kb-balk" aria-hidden>
          <span ref={balk} />
        </span>
      </div>
      <div className="kb-zeg">
        <div aria-live={speelt ? 'off' : 'polite'}>
          <h2>{t.titel}</h2>
          <p>{t.tekst}</p>
        </div>
        <button
          type="button"
          className="kb-stop"
          onClick={() => setSpeelt((s) => !s)}
          aria-label={speelt ? 'Pauze' : 'Speel af'}
        >
          {speelt ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
        </button>
      </div>
      <div className="kb-stappen" role="tablist" aria-label="Kies een stap">
        {TAFERELEN.map((x, i) => (
          <button
            key={x.k}
            type="button"
            role="tab"
            aria-selected={i === nu}
            onClick={() => kies(i)}
          >
            <b>{i + 1}</b>
            <span>{x.titel}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
