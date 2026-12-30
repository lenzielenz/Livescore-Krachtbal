'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { dateStrBE } from '@/lib/datetime'
import { isNieuwjaar } from '@/lib/nieuwjaar'
import { usePlatformOpen } from '@/lib/platform-open'
import { sneeuwActief, sneeuwOpPad, isFeestdagen } from '@/lib/sneeuw'

import './sneeuw.css'

// Sneeuw op de site, zoals de kersteditie van de Loxone-app: zachte vlokjes die over de achtergrond
// dwarrelen, en sneeuwkapjes op de sitekop en een paar knoppen (via de klasse `sneeuw-aan` op <html>,
// zie sneeuw.css). Wanneer: lib/sneeuw.ts — tot Kerstmis, en na de nieuwjaarseditie enkel bij vorst.
//
// Licht gehouden: één canvas, hooguit ~80 vlokjes, pauzeert in een verborgen tabblad, en wie
// "minder beweging" heeft ingesteld krijgt enkel de kapjes, geen vallende sneeuw. In Mijn Krachtbal is er niets.

const BRUGGE = { lat: 51.2093, lon: 3.2247 }
const CACHE = 'sneeuw-temp'

async function huidigeTemperatuur(): Promise<number | null> {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE) ?? 'null') as { t: number; at: number } | null
    if (c && Date.now() - c.at < 30 * 60_000) return c.t
  } catch {
    // geen sessionStorage: gewoon opnieuw ophalen
  }
  let loc = BRUGGE
  try {
    const r = await fetch('/api/my-weather-place', { credentials: 'include' })
    const d = r.ok ? ((await r.json()) as { lat?: number; lon?: number } | null) : null
    if (d && Number.isFinite(d.lat) && Number.isFinite(d.lon)) loc = { lat: d.lat!, lon: d.lon! }
  } catch {
    // standaard Brugge
  }
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m&timezone=Europe%2FBrussels`)
    const d = (await r.json()) as { current?: { temperature_2m?: number } }
    const t = d.current?.temperature_2m
    if (typeof t !== 'number') return null
    try {
      sessionStorage.setItem(CACHE, JSON.stringify({ t, at: Date.now() }))
    } catch {
      // niet erg
    }
    return t
  } catch {
    return null
  }
}

export function Sneeuw() {
  const pad = usePathname() ?? '/'
  const [aan, setAan] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Aan of uit: kersttijd meteen, nieuwjaar niet, anders pas na het weer.
  useEffect(() => {
    let weg = false
    const vandaag = dateStrBE()
    if (isFeestdagen(vandaag)) setAan(true)
    else if (!isNieuwjaar(vandaag))
      void huidigeTemperatuur().then((t) => {
        if (!weg) setAan(sneeuwActief(vandaag, t))
      })
    return () => {
      weg = true
    }
  }, [])

  const werkt = usePlatformOpen()
  const tonen = aan && !werkt && sneeuwOpPad(pad)

  useEffect(() => {
    document.documentElement.classList.toggle('sneeuw-aan', tonen)
    return () => document.documentElement.classList.remove('sneeuw-aan')
  }, [tonen])

  // Vallende sneeuw.
  useEffect(() => {
    if (!tonen) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    type Vlok = { x: number; y: number; r: number; vy: number; vx: number; fase: number; ster: boolean; a: number }
    let vlokken: Vlok[] = []
    let w = 0
    let h = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const nieuw = (bovenaan: boolean): Vlok => {
      const ster = Math.random() < 0.28
      return {
        x: Math.random() * w,
        y: bovenaan ? -10 - Math.random() * 40 : Math.random() * h,
        r: ster ? 3.5 + Math.random() * 3.5 : 0.8 + Math.random() * 1.8,
        vy: 0.25 + Math.random() * 0.55,
        vx: -0.15 + Math.random() * 0.3,
        fase: Math.random() * Math.PI * 2,
        ster,
        a: 0.25 + Math.random() * 0.45,
      }
    }
    const maat = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const aantal = Math.min(80, Math.round((w * h) / 16000))
      vlokken = Array.from({ length: aantal }, () => nieuw(false))
    }
    maat()
    window.addEventListener('resize', maat)

    // Een "sterretje": zes armen, zoals de vlokjes in de Loxone-app.
    const ster = (v: Vlok) => {
      ctx.save()
      ctx.translate(v.x, v.y)
      ctx.rotate(v.fase)
      ctx.strokeStyle = `rgba(230,240,255,${v.a})`
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const hoek = (i * Math.PI) / 3
        ctx.moveTo(0, 0)
        ctx.lineTo(Math.cos(hoek) * v.r, Math.sin(hoek) * v.r)
      }
      ctx.stroke()
      ctx.restore()
    }

    let frame = 0
    let t = 0
    const tik = () => {
      t += 1
      ctx.clearRect(0, 0, w, h)
      for (const v of vlokken) {
        v.y += v.vy
        v.x += v.vx + Math.sin(t / 90 + v.fase) * 0.25
        v.fase += v.ster ? 0.004 : 0
        if (v.y > h + 10 || v.x < -20 || v.x > w + 20) Object.assign(v, nieuw(true))
        if (v.ster) ster(v)
        else {
          ctx.fillStyle = `rgba(255,255,255,${v.a})`
          ctx.beginPath()
          ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      frame = requestAnimationFrame(tik)
    }
    const zichtbaarheid = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden) frame = requestAnimationFrame(tik)
    }
    frame = requestAnimationFrame(tik)
    document.addEventListener('visibilitychange', zichtbaarheid)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', maat)
      document.removeEventListener('visibilitychange', zichtbaarheid)
    }
  }, [tonen])

  if (!tonen) return null
  return <canvas ref={canvasRef} className="sneeuw-canvas" aria-hidden />
}
