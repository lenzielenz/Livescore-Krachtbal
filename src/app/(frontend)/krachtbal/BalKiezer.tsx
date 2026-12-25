'use client'

import { useState } from 'react'

import type { Geslacht } from '@/lib/balgewicht'
import { LEEFTIJDEN, speelkaart } from '@/lib/spel-uitleg'

// De kleur van de leren bal per gewicht (de bestellijst van de federatie).
const KLEUR: Record<string, [string, string]> = {
  '800 g': ['#ffb057', '#d9730d'],
  '1 kg': ['#ffe27a', '#d8a411'],
  '1,5 kg': ['#ffd9d3', '#d23a3a'],
  '2 kg': ['#ff9d92', '#c62f2f'],
  '2,5 kg': ['#dbe8ff', '#2f74d0'],
  '3 kg': ['#8cb8ff', '#1f5bb0'],
  '4 kg': ['#ffffff', '#c3c8c5'],
}

export function BalKiezer() {
  const [i, setI] = useState(7)
  const [g, setG] = useState<Geslacht>('dames')
  const l = LEEFTIJDEN[i]!
  const k = speelkaart(l.c, g)
  const [licht, donker] = KLEUR[k.gewicht] ?? KLEUR['4 kg']!
  return (
    <section className="kb-ballen">
      <h2>Welke bal?</h2>
      <div className="kb-keuze" role="group" aria-label="Jongens of meisjes">
        {(['dames', 'heren'] as const).map((x) => (
          <button key={x} type="button" aria-pressed={g === x} onClick={() => setG(x)}>
            {x === 'dames' ? (i >= 6 ? 'Vrouwen' : 'Meisjes') : i >= 6 ? 'Mannen' : 'Jongens'}
          </button>
        ))}
      </div>
      <div className="kb-balrij">
        <svg viewBox="0 0 200 170" role="img" aria-label={`Bal van ${k.gewicht}, ${k.cm} centimeter`}>
          <defs>
            <radialGradient id="kb-leer" cx="36%" cy="28%" r="82%">
              <stop offset="0" stopColor={licht} />
              <stop offset="1" stopColor={donker} />
            </radialGradient>
          </defs>
          <ellipse cx="100" cy="158" rx={k.cm * 1.7} ry="7" opacity="0.35" />
          <g style={{ transform: `translate(100px, ${156 - k.cm * 2.05}px) scale(${(k.cm * 2.05) / 72})`, transition: 'transform 0.35s var(--ease-out)' }}>
            <circle r="72" fill="url(#kb-leer)" stroke="#0006" strokeWidth="2" />
            <g fill="none" stroke="#0005" strokeWidth="3">
              <path d="M-66-28Q0 20 66-28M-70 14Q0 52 70 14M-24-68Q-52 0-20 69M26-67Q50 0 22 68" />
            </g>
          </g>
          <text x="100" y={164 - k.cm * 2.05} textAnchor="middle" fontSize="26" fontWeight="800" fill="#06121f" stroke={licht} strokeWidth="6" paintOrder="stroke" strokeLinejoin="round">
            {k.gewicht}
          </text>
        </svg>
        <dl>
          <div>
            <dt>Worpen</dt>
            <dd>{k.worpen}</dd>
          </div>
          <div>
            <dt>{k.helft ? 'Minuten' : 'Spel'}</dt>
            <dd>{k.helft ? `2 × ${k.helft}` : 'Tornooi'}</dd>
          </div>
          <div>
            <dt>Bal</dt>
            <dd>{k.cm} cm</dd>
          </div>
        </dl>
      </div>
      <div className="kb-leeftijd" role="group" aria-label="Leeftijd">
        {LEEFTIJDEN.map((x, n) => (
          <button key={x.c} type="button" aria-pressed={n === i} onClick={() => setI(n)}>
            <b>{x.jaar}</b>
            <small>{x.c === 'senioren' ? 'Senior' : x.c}</small>
          </button>
        ))}
      </div>
    </section>
  )
}
