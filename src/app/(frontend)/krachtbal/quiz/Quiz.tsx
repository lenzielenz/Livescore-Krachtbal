'use client'

import { ArrowRight, Check, GraduationCap, RotateCcw, Sprout, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { type Niveau, oordeel, PER_RONDE, ronde } from '@/lib/quiz'

const NIVEAU: Record<Niveau, { t: string; s: string; I: typeof Sprout }> = {
  start: { t: 'Beginner', s: 'De basis', I: Sprout },
  kenner: { t: 'Kenner', s: 'Voor spelers en scheidsrechters', I: GraduationCap },
}
const sleutel = (n: Niveau) => `kb-quiz-${n}`

export function Quiz() {
  const [n, setN] = useState<Niveau | null>(null)
  const [vragen, setVragen] = useState<ReturnType<typeof ronde>>([])
  const [antwoorden, setAntwoorden] = useState<number[]>([])
  const [i, setI] = useState(0)
  const [best, setBest] = useState<Partial<Record<Niveau, number>>>({})
  const verder = useRef<HTMLButtonElement>(null)

  // Je beste score staat enkel op dit toestel.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const lees = (x: Niveau) => Number(localStorage.getItem(sleutel(x))) || undefined
        setBest({ start: lees('start'), kenner: lees('kenner') })
      } catch {
        // Geen opslag op dit toestel: dan is er gewoon geen beste score.
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])

  const begin = (niveau: Niveau) => {
    setN(niveau)
    setVragen(ronde(niveau))
    setAntwoorden([])
    setI(0)
  }

  if (!n)
    return (
      <>
        <h1 className="page-title">Test je kennis</h1>
        <div className="kb-niveau">
          {(Object.keys(NIVEAU) as Niveau[]).map((k) => {
            const { t, s, I } = NIVEAU[k]
            return (
              <button key={k} type="button" onClick={() => begin(k)}>
                <I size={34} aria-hidden />
                <b>{t}</b>
                <small>{s}</small>
                {best[k] ? <span>Beste: {best[k]}/{PER_RONDE}</span> : null}
              </button>
            )
          })}
        </div>
      </>
    )

  const juist = antwoorden.filter((a, k) => a === vragen[k]?.juist).length
  const stippen = (
    <ol className="kb-stippen" aria-label={`Vraag ${Math.min(i + 1, vragen.length)} van ${vragen.length}`}>
      {vragen.map((v, k) => (
        <li key={v.vraag.k} className={antwoorden[k] == null ? (k === i ? 'nu' : '') : antwoorden[k] === v.juist ? 'ja' : 'nee'} />
      ))}
    </ol>
  )

  if (i >= vragen.length)
    return (
      <div className="kb-uitslag">
        <svg viewBox="0 0 120 120" role="img" aria-label={`${juist} van de ${vragen.length} juist`}>
          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--panel-2)" strokeWidth="12" />
          <circle cx="60" cy="60" r="50" fill="none" stroke="#2fd18b" strokeWidth="12" strokeLinecap="round" pathLength="100" strokeDasharray={`${(juist / vragen.length) * 100} 100`} transform="rotate(-90 60 60)" />
          <text x="60" y="72" textAnchor="middle" fontSize="36" fontWeight="800" fill="var(--txt)">
            {juist}
          </text>
        </svg>
        <h1 className="page-title">{oordeel(juist, vragen.length)}</h1>
        {antwoorden.some((a, k) => a !== vragen[k]!.juist) && (
          <ul>
            {vragen.map((v, k) =>
              antwoorden[k] === v.juist ? null : (
                <li key={v.vraag.k}>
                  {v.vraag.v}
                  <b>{v.vraag.a[0]}</b>
                </li>
              ),
            )}
          </ul>
        )}
        <div className="kb-knoppen">
          <button type="button" className="hoofd" onClick={() => begin(n)}>
            <RotateCcw size={18} aria-hidden />
            Opnieuw
          </button>
          {n === 'start' ? (
            <button type="button" onClick={() => begin('kenner')}>
              <GraduationCap size={18} aria-hidden />
              Kenner
            </button>
          ) : (
            <Link href="/info/scheidsrechter-worden">Word scheidsrechter</Link>
          )}
        </div>
      </div>
    )

  const v = vragen[i]!
  const gekozen = antwoorden[i]
  const antwoord = (k: number) => {
    if (gekozen != null) return
    const alle = [...antwoorden, k]
    setAntwoorden(alle)
    if (alle.length === vragen.length) {
      const score = alle.filter((a, x) => a === vragen[x]!.juist).length
      if (score > (best[n] ?? 0)) {
        setBest((b) => ({ ...b, [n]: score }))
        try {
          localStorage.setItem(sleutel(n), String(score))
        } catch {
          // Zie hierboven.
        }
      }
    }
    setTimeout(() => verder.current?.focus({ preventScroll: true }), 0)
  }
  return (
    <div className="kb-quiz">
      {stippen}
      <h1>{v.vraag.v}</h1>
      <div className="kb-antwoorden">
        {v.keuzes.map((k, x) => {
          const staat = gekozen == null ? '' : x === v.juist ? 'ja' : x === gekozen ? 'nee' : 'uit'
          return (
            <button key={k} type="button" className={staat} aria-disabled={gekozen != null} onClick={() => antwoord(x)}>
              <i aria-hidden>{staat === 'ja' ? <Check size={18} /> : staat === 'nee' ? <X size={18} /> : 'ABC'[x]}</i>
              {k}
              {staat === 'ja' && <span className="sr-only"> (juist)</span>}
              {staat === 'nee' && <span className="sr-only"> (fout)</span>}
            </button>
          )
        })}
      </div>
      <div className="kb-waarom" aria-live="polite">
        {gekozen != null && (
          <>
            <p>{v.vraag.w}</p>
            <button ref={verder} type="button" className="hoofd" onClick={() => setI(i + 1)}>
              {i + 1 === vragen.length ? 'Score' : 'Volgende'}
              <ArrowRight size={18} aria-hidden />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
