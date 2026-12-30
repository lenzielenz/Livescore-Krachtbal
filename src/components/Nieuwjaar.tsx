'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { dateStrBE } from '@/lib/datetime'
import { isNieuwjaar, vuurwerkOpPad, VUURWERK } from '@/lib/nieuwjaar'
import { usePlatformOpen } from '@/lib/platform-open'
import { sneeuwOpPad } from '@/lib/sneeuw'

import './nieuwjaar.css'

// Nieuwjaarseditie: een slinger met lampjes onder de sitekop (klasse `nieuwjaar-aan` op <html>, zie
// nieuwjaar.css) en vuurwerk bovenaan het scherm. Wanneer: lib/nieuwjaar.ts.
//
// Licht gehouden: drie pijlen bij het openen, daarna om de tien à zestien seconden één. Is er niets te
// tekenen, dan staat de tekenlus stil. Een verborgen tabblad pauzeert, en wie "minder beweging" heeft
// ingesteld krijgt enkel de slinger. In Mijn Krachtbal (club, scheidsrechter, federatie) is er niets.

type Vonk = { x: number; y: number; vx: number; vy: number; leven: number; duur: number; kleur: string; dik: number; val: number }
type Pijl = { x: number; y: number; vx: number; vy: number; doel: number; kleur: string }

// Op een licht scherm zijn lichte vonken onzichtbaar: daar diepere tinten van dezelfde kleuren.
const DONKER = ['#ffd166', '#ffe9a8', '#ff6b78', '#6fb2ff', '#3fe3b4']
const LICHT = ['#b57a00', '#d29a1c', '#c21e35', '#1951a0', '#0a7254']

export function Nieuwjaar() {
  const pad = usePathname() ?? '/'
  const [aan, setAan] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => setAan(isNieuwjaar(dateStrBE())), [])

  const werkt = usePlatformOpen()
  const slinger = aan && !werkt && sneeuwOpPad(pad)
  const vuurwerk = slinger && vuurwerkOpPad(pad)

  useEffect(() => {
    document.documentElement.classList.toggle('nieuwjaar-aan', slinger)
    return () => document.documentElement.classList.remove('nieuwjaar-aan')
  }, [slinger])

  useEffect(() => {
    if (!vuurwerk) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    let w = 0
    let h = 0
    let pijlen: Pijl[] = []
    let vonken: Vonk[] = []
    let frame = 0
    let vorige = 0
    const wekkers = new Set<number>()
    const straks = (ms: number, doe: () => void) => {
      const id = window.setTimeout(() => {
        wekkers.delete(id)
        doe()
      }, ms)
      wekkers.add(id)
    }
    const maat = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.lineCap = 'round'
    }
    maat()
    window.addEventListener('resize', maat)

    const licht = () => getComputedStyle(canvas).color === 'rgb(0, 0, 0)'
    const kies = <T,>(l: T[]): T => l[Math.floor(Math.random() * l.length)]

    const lanceer = () => {
      const doel = h * (0.12 + Math.random() * 0.26)
      const start = Math.min(h, doel + h * 0.5)
      const x = w * (0.14 + Math.random() * 0.72)
      pijlen.push({ x, y: start, vx: (Math.random() - 0.5) * 40, vy: -(start - doel) / 0.75, doel, kleur: kies(licht() ? LICHT : DONKER) })
      loop()
    }

    // Drie soorten: een bol, een ring en een gouden wilg die traag uitwaaiert.
    const ontplof = (p: Pijl) => {
      const kleuren = licht() ? LICHT : DONKER
      const soort = Math.random()
      const kracht = Math.min(1, 0.62 + w / 1800)
      const wilg = soort > 0.72
      const ring = soort < 0.24
      const n = wilg ? 54 : ring ? 34 : 60
      const tweede = kies(kleuren)
      for (let i = 0; i < n; i++) {
        const hoek = (i / n) * Math.PI * 2 + Math.random() * (ring ? 0.02 : 0.2)
        const snel = (ring ? 175 : wilg ? 40 + Math.random() * 135 : 35 + Math.sqrt(Math.random()) * 185) * kracht
        vonken.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(hoek) * snel,
          vy: Math.sin(hoek) * snel,
          leven: 0,
          duur: wilg ? 1.7 + Math.random() * 0.8 : 0.95 + Math.random() * 0.6,
          kleur: wilg ? kleuren[Math.random() < 0.5 ? 0 : 1] : i % 3 ? p.kleur : tweede,
          dik: wilg ? 1.2 : 1.7,
          val: wilg ? 62 : 48,
        })
      }
    }

    const teken = (nu: number) => {
      const dt = Math.min(0.04, (nu - vorige) / 1000 || 0.016)
      vorige = nu
      ctx.clearRect(0, 0, w, h)
      const staart = (x: number, y: number, vx: number, vy: number, s: number) => {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - vx * s, y - vy * s)
        ctx.stroke()
      }
      pijlen = pijlen.filter((p) => {
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (p.y <= p.doel) {
          ontplof(p)
          return false
        }
        ctx.globalAlpha = 0.75
        ctx.strokeStyle = p.kleur
        ctx.lineWidth = 1.8
        staart(p.x, p.y, p.vx, p.vy, 0.05)
        return true
      })
      const rem = Math.exp(-1.9 * dt)
      vonken = vonken.filter((v) => {
        v.leven += dt
        if (v.leven >= v.duur) return false
        v.vx *= rem
        v.vy = v.vy * rem + v.val * dt
        v.x += v.vx * dt
        v.y += v.vy * dt
        ctx.globalAlpha = 0.9 * (1 - v.leven / v.duur) ** 1.3
        ctx.strokeStyle = v.kleur
        ctx.lineWidth = v.dik
        staart(v.x, v.y, v.vx, v.vy, 0.055)
        return true
      })
      ctx.globalAlpha = 1
      frame = pijlen.length || vonken.length ? requestAnimationFrame(teken) : 0
    }
    const loop = () => {
      if (frame || document.hidden) return
      vorige = performance.now()
      frame = requestAnimationFrame(teken)
    }

    const salvo = (n: number, tussen = 420) => {
      for (let i = 0; i < n; i++) straks(i * tussen + Math.random() * 160, lanceer)
    }
    const volgende = () =>
      straks(10_000 + Math.random() * 6_000, () => {
        if (!document.hidden) lanceer()
        volgende()
      })
    const gevraagd = (e: Event) => salvo((e as CustomEvent<number>).detail || 5, 260)
    const zichtbaarheid = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame)
        frame = 0
      } else if (pijlen.length || vonken.length) loop()
    }

    salvo(3)
    volgende()
    window.addEventListener(VUURWERK, gevraagd)
    document.addEventListener('visibilitychange', zichtbaarheid)
    return () => {
      cancelAnimationFrame(frame)
      wekkers.forEach((id) => window.clearTimeout(id))
      window.removeEventListener('resize', maat)
      window.removeEventListener(VUURWERK, gevraagd)
      document.removeEventListener('visibilitychange', zichtbaarheid)
    }
  }, [vuurwerk])

  if (!vuurwerk) return null
  return <canvas ref={canvasRef} className="nj-canvas" aria-hidden />
}
