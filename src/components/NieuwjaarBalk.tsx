'use client'

import { useEffect, useState } from 'react'

import { dateStrBE } from '@/lib/datetime'
import { aftellen, feestjaar, isNieuwjaar, middernacht, VUURWERK } from '@/lib/nieuwjaar'

import './nieuwjaar.css'

const vuur = (n: number) => window.dispatchEvent(new CustomEvent(VUURWERK, { detail: n }))

/** Bovenaan de wedstrijden: aftellen naar het nieuwe jaar, en daarna de wens. Een tik geeft vuurwerk.
 *  `nu` komt van de server, zodat de eerste tekst op beide kanten dezelfde is. */
export function NieuwjaarBalk({ nu: start }: { nu: number }) {
  const [nu, setNu] = useState(start)

  // Tikt per seconde in de laatste 24 uur, anders per minuut. Slaat het middernacht terwijl de pagina
  // openstaat, dan gaat er een groot salvo de lucht in.
  useEffect(() => {
    let id = 0
    let vorig = Date.now()
    const tik = () => {
      const t = Date.now()
      const jaar = feestjaar(dateStrBE(new Date(t)))
      const rest = middernacht(jaar) - t
      if (vorig < middernacht(jaar) && rest <= 0 && t - vorig < 120_000) vuur(16)
      vorig = t
      setNu(t)
      id = window.setTimeout(tik, rest > 0 && rest <= 86_460_000 ? 1000 - (t % 1000) : 60_000)
    }
    tik()
    return () => window.clearTimeout(id)
  }, [])

  const dag = dateStrBE(new Date(nu))
  if (!isNieuwjaar(dag)) return null
  const jaar = feestjaar(dag)
  const nog = aftellen(nu, jaar)
  const cijfers = String(jaar)
  return (
    <button type="button" className="nj-balk donker" onClick={() => vuur(5)} aria-label={`${nog ? `${nog} tot` : 'Gelukkig Nieuwjaar'} ${jaar}`}>
      {/* De nul is de gouden krachtbal. */}
      <span className="nj-jaar" aria-hidden>
        {[...cijfers].map((c, i) =>
          c === '0' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src="/nieuwjaar/gouden-krachtbal.webp" alt="" width={28} height={28} />
          ) : (
            <span key={i}>{c}</span>
          ),
        )}
      </span>
      <span className="nj-tekst" suppressHydrationWarning>
        {nog ?? 'Gelukkig Nieuwjaar!'}
      </span>
    </button>
  )
}
