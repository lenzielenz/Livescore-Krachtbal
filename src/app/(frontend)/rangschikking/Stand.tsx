'use client'

import { Activity, ChevronDown, ChevronUp, Hash, ListOrdered, Shirt } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { TeamLogo } from '@/components/TeamLogo'
import type { LogoFit } from '@/lib/logo-fit'
import type { Uitslag } from '@/lib/ploegvorm'

export type StandRij = {
  teamId: number
  plaats: number
  naam: string
  logoUrl: string | null
  logoFit: LogoFit | null
  ringColor: string | null
  /** Je eigen ploeg, of een andere ploeg van je club. */
  eigen: 'ploeg' | 'club' | null
  gespeeld: number
  gewonnen: number
  gelijk: number
  verloren: number
  forfaits: number
  voor: number
  tegen: number
  punten: number
  vorm: Uitslag[]
  /** Plaatsen gestegen (+) of gedaald (−) sinds vorige week. */
  loop: number
  /** De plaats die zakt (enkel volwassen reeksen). */
  gevaar: boolean
  kampioen: boolean
  /** Vastgelegd door de federatie: naar een hogere of lagere reeks. */
  gevolg: 'stijgt' | 'daalt' | null
  straf: number
}

const BEELDEN = [
  { k: 'stand', naam: 'Stand', Icoon: ListOrdered },
  { k: 'cijfers', naam: 'Cijfers', Icoon: Hash },
  { k: 'vorm', naam: 'Vorm', Icoon: Activity },
] as const
type Beeld = (typeof BEELDEN)[number]['k']
const BEWAAR = 'kb-stand-beeld'

const UITSLAG: Record<Uitslag, string> = { W: 'gewonnen', G: 'gelijk', V: 'verloren' }
const metTeken = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

// Kleiner dan dit is een rij niet meer vlot aan te tikken; een langere reeks scrolt dan gewoon.
const MIN_DICHTHEID = 0.35

/** De stand. Op een gsm kies je wat je ziet (stand, cijfers of vorm), op een groter scherm staat alles naast
 *  elkaar. Een tik op een ploeg klapt haar cijfers open. */
export function Stand({ rijen }: { rijen: StandRij[] }) {
  const [beeld, setBeeld] = useState<Beeld>('stand')
  const [open, setOpen] = useState<number | null>(null)
  const lijst = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      const b = localStorage.getItem(BEWAAR)
      if (BEELDEN.some((x) => x.k === b)) setBeeld(b as Beeld)
    } catch {
      /* geen opslag: gewoon de stand */
    }
  }, [])
  const kies = (b: Beeld) => {
    setBeeld(b)
    try {
      localStorage.setItem(BEWAAR, b)
    } catch {
      /* idem */
    }
  }

  // De hele stand in één oogopslag: maak de rijen net zoveel lager dat de laatste ploeg nog op het scherm past.
  useLayoutEffect(() => {
    const el = lijst.current
    if (!el) return
    const pas = () => {
      el.style.setProperty('--dichtheid', '1')
      const hoog = el.offsetHeight
      const plaats = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - 12
      // Een rij is 28px vast + 18px die mag krimpen.
      const teveel = (hoog - plaats) / (18 * rijen.length)
      el.style.setProperty('--dichtheid', String(Math.max(MIN_DICHTHEID, Math.min(1, 1 - teveel))))
    }
    pas()
    window.addEventListener('resize', pas)
    return () => window.removeEventListener('resize', pas)
  }, [rijen.length])

  const gevaar = rijen.some((r) => r.gevaar)
  return (
    <>
      <div className="stnd-seg stnd-beeld" role="group" aria-label="Wat wil je zien?">
        {BEELDEN.map(({ k, naam, Icoon }) => (
          <button key={k} type="button" aria-pressed={beeld === k} onClick={() => kies(k)}>
            <Icoon size={17} aria-hidden /> {naam}
          </button>
        ))}
      </div>

      <div className="stnd" data-beeld={beeld} ref={lijst} role="table" aria-label="Rangschikking">
        <div className="stnd-rij stnd-hoofd" role="row">
          <span role="columnheader" aria-label="Plaats" />
          <span className="c-logo" aria-hidden />
          <span role="columnheader" className="c-naam">Ploeg</span>
          <span role="columnheader" className="c-vorm">Vorm</span>
          <span role="columnheader" className="c-sp" title="Gespeeld">Sp</span>
          <span role="columnheader" className="c-cijfer" title="Gewonnen">W</span>
          <span role="columnheader" className="c-cijfer" title="Gelijk">G</span>
          <span role="columnheader" className="c-cijfer" title="Verloren">V</span>
          <span role="columnheader" className="c-cijfer" title="Forfait">FF</span>
          <span role="columnheader" className="c-saldo" title="Doelsaldo">+/−</span>
          <span role="columnheader">Ptn</span>
        </div>
        {rijen.map((r) => {
          const isOpen = open === r.teamId
          return (
            <div key={r.teamId} className={`stnd-ploeg${r.eigen ? ` eigen-${r.eigen}` : ''}${isOpen ? ' open' : ''}`} role="rowgroup">
              <div className="stnd-rij" role="row">
                <span role="cell">
                  <span className={`stnd-plaats${r.plaats <= 3 ? ` m${r.plaats}` : r.gevaar ? ' zakt' : ''}`}>{r.plaats}</span>
                </span>
                <span className="c-logo" aria-hidden>
                  <TeamLogo name={r.naam} logoUrl={r.logoUrl} logoFit={r.logoFit} size="xs" ringColor={r.ringColor} />
                </span>
                <span role="cell" className="c-naam">
                  {/* De knop ligt over de hele rij (::after), zodat je overal kan tikken. */}
                  <button type="button" className="stnd-naam" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.teamId)}>
                    {r.naam}
                  </button>
                  {r.kampioen && <span title="Kampioen"><Ic>🏆</Ic></span>}
                  {r.gevolg && <span className={`stnd-tag ${r.gevolg}`}>{r.gevolg}</span>}
                  {r.loop !== 0 && (
                    <span className={`stnd-loop ${r.loop > 0 ? 'op' : 'neer'}`} title={`${Math.abs(r.loop)} ${Math.abs(r.loop) === 1 ? 'plaats' : 'plaatsen'} ${r.loop > 0 ? 'gestegen' : 'gedaald'} sinds vorige week`}>
                      {r.loop > 0 ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                      {Math.abs(r.loop)}
                    </span>
                  )}
                </span>
                <span role="cell" className="c-vorm">
                  {r.vorm.length ? r.vorm.map((u, i) => <i key={i} className={`stnd-u ${u}`} role="img" aria-label={UITSLAG[u]}>{u}</i>) : '–'}
                </span>
                <span role="cell" className="c-sp">{r.gespeeld}</span>
                <span role="cell" className="c-cijfer">{r.gewonnen}</span>
                <span role="cell" className="c-cijfer">{r.gelijk}</span>
                <span role="cell" className="c-cijfer">{r.verloren}</span>
                <span role="cell" className="c-cijfer">{r.forfaits}</span>
                <span role="cell" className="c-saldo">{metTeken(r.voor - r.tegen)}</span>
                <span role="cell" className="c-ptn">{r.punten}</span>
              </div>
              {isOpen && (
                <div className="stnd-meer" role="row">
                  <div role="cell">
                    <dl>
                      <div><dt>gewonnen</dt><dd>{r.gewonnen}</dd></div>
                      <div><dt>gelijk</dt><dd>{r.gelijk}</dd></div>
                      <div><dt>verloren</dt><dd>{r.verloren}</dd></div>
                      <div><dt>forfait</dt><dd>{r.forfaits}</dd></div>
                      <div><dt>gemaakt</dt><dd>{r.voor}</dd></div>
                      <div><dt>gekregen</dt><dd>{r.tegen}</dd></div>
                      <div><dt>saldo</dt><dd>{metTeken(r.voor - r.tegen)}</dd></div>
                      {r.straf ? <div><dt>strafpunten</dt><dd>−{r.straf}</dd></div> : <div><dt>gespeeld</dt><dd>{r.gespeeld}</dd></div>}
                    </dl>
                    <Link href={`/ploegen/${r.teamId}`} className="sh-tegel">
                      <Shirt className="sh-tegel-ic" aria-hidden />
                      <span>Uitslagen en volgende wedstrijden</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="stnd-uitleg">
        {gevaar && <><i aria-hidden /> degradatieplaats · </>}tik op een ploeg voor meer
      </p>
    </>
  )
}
