'use client'

import { ArrowRight, Eraser, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

// Eén handtekening op het volledige scherm. De gsm gaat van hand tot hand: wie moet tekenen staat groot bovenaan, en na
// "Akkoord" komt vanzelf de volgende.

type Punt = [number, number]

/** Alle lijnen, met zachte bochten tussen de punten. */
function teken(ctx: CanvasRenderingContext2D, lijnen: Punt[][]) {
  for (const l of lijnen) {
    ctx.beginPath()
    ctx.moveTo(...l[0]!)
    if (l.length === 1) ctx.lineTo(l[0]![0] + 0.1, l[0]![1])
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1]!, l[i]!]
      ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    }
    ctx.stroke()
  }
}
const stijl = (ctx: CanvasRenderingContext2D, dik: number) => {
  ctx.lineWidth = dik
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = '#14213d'
}
const lengte = (lijnen: Punt[][]) => lijnen.reduce((n, l) => n + l.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - l[i - 1]![0], p[1] - l[i - 1]![1]) : 0), 0), 0)

/** Enkel de handtekening zelf, klein genoeg voor het blad: bijgesneden en hoogstens 560 × 190. */
function naarBeeld(lijnen: Punt[][]): string {
  const xs = lijnen.flat().map((p) => p[0])
  const ys = lijnen.flat().map((p) => p[1])
  const [x0, y0] = [Math.min(...xs) - 10, Math.min(...ys) - 10]
  const [b, h] = [Math.max(...xs) - x0 + 10, Math.max(...ys) - y0 + 10]
  const f = Math.min(2, 560 / b, 190 / h)
  const c = document.createElement('canvas')
  c.width = Math.ceil(b * f)
  c.height = Math.ceil(h * f)
  const ctx = c.getContext('2d')!
  ctx.scale(f, f)
  ctx.translate(-x0, -y0)
  stijl(ctx, 3 / Math.min(1, f))
  teken(ctx, lijnen)
  return c.toDataURL('image/png')
}

export function TekenBlad({ wie, ploeg, kleur, stap, uitslag, naam: vooraf, naamNodig, onTeken, onDicht }: { wie: string; ploeg?: string; kleur?: string; stap?: string; uitslag: { thuis: string; uit: string; stand: string }; naam?: string; naamNodig: boolean; onTeken: (naam: string, beeld: string) => Promise<string | null>; onDicht: () => void }) {
  const dialoog = useRef<HTMLDialogElement>(null)
  const vak = useRef<HTMLCanvasElement>(null)
  const lijnen = useRef<Punt[][]>([])
  const bezigMet = useRef(false)
  const [klaar, setKlaar] = useState(false)
  const [getypt, setGetypt] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const naam = (vooraf || getypt).trim()

  // Het vak volgt de echte grootte en pixeldichtheid; draait iemand de gsm, dan blijft wat er staat staan.
  const hertekenen = useCallback(() => {
    const c = vak.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    c.width = Math.round(c.clientWidth * dpr)
    c.height = Math.round(c.clientHeight * dpr)
    ctx.scale(dpr, dpr)
    stijl(ctx, 3)
    teken(ctx, lijnen.current)
  }, [])
  useEffect(() => {
    const d = dialoog.current
    d?.showModal()
    hertekenen()
    const o = new ResizeObserver(hertekenen)
    if (vak.current) o.observe(vak.current)
    return () => {
      o.disconnect()
      d?.close()
    }
  }, [hertekenen])

  const punt = (e: React.PointerEvent<HTMLCanvasElement>): Punt => {
    const r = e.currentTarget.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const zet = (p: Punt, nieuw: boolean) => {
    if (nieuw) lijnen.current.push([p])
    else lijnen.current.at(-1)!.push(p)
    const ctx = vak.current?.getContext('2d')
    // Enkel het laatste stukje bijtekenen: vlot, ook op een oude gsm.
    if (ctx) teken(ctx, [lijnen.current.at(-1)!.slice(-3)])
  }
  const wis = () => {
    lijnen.current = []
    setKlaar(false)
    hertekenen()
  }
  const akkoord = async () => {
    if (naamNodig && !naam) return setFout('Vul de naam in.')
    setBezig(true)
    setFout(null)
    setFout(await onTeken(naam, naarBeeld(lijnen.current)))
    setBezig(false)
  }

  return (
    <dialog ref={dialoog} className="tb" aria-label={`Aftekenen: ${wie}`} onCancel={(e) => (e.preventDefault(), onDicht())} style={{ '--tb': kleur ?? 'var(--accent)' } as React.CSSProperties}>
      <header>
        <div>
          {stap && <small>{stap}</small>}
          <h2>{wie}</h2>
          {ploeg && <p>{ploeg}</p>}
        </div>
        <button type="button" aria-label="Sluiten" onClick={onDicht}>
          <X size={24} aria-hidden />
        </button>
      </header>
      <p className="tb-stand">
        <span>{uitslag.thuis}</span>
        <b>{uitslag.stand}</b>
        <span>{uitslag.uit}</span>
      </p>
      {vooraf ? (
        <p className="tb-naam">{vooraf}</p>
      ) : (
        <input value={getypt} onChange={(e) => setGetypt(e.target.value)} placeholder={naamNodig ? 'Naam' : 'Naam (mag leeg)'} aria-label="Naam" autoComplete="off" enterKeyHint="done" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      )}
      <div className="tb-vak">
        <canvas
          ref={vak}
          aria-label={`Tekenvak ${wie}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            bezigMet.current = true
            zet(punt(e), true)
          }}
          onPointerMove={(e) => bezigMet.current && zet(punt(e), false)}
          onPointerUp={() => {
            bezigMet.current = false
            // Een stip of een veegje is geen handtekening.
            setKlaar(lengte(lijnen.current) > 60)
          }}
          onPointerCancel={() => {
            bezigMet.current = false
          }}
        />
        {!klaar && <span aria-hidden>Teken hier</span>}
      </div>
      {fout && (
        <p className="tb-fout" role="alert">
          {fout}
        </p>
      )}
      <footer>
        <button type="button" disabled={!klaar || bezig} onClick={wis}>
          <Eraser size={21} aria-hidden /> Wis
        </button>
        <button type="button" className="vol" disabled={!klaar || bezig} onClick={() => void akkoord()}>
          {bezig ? 'Bezig…' : 'Akkoord'} <ArrowRight size={22} aria-hidden />
        </button>
      </footer>
    </dialog>
  )
}
