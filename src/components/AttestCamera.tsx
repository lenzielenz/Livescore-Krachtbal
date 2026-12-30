'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { type Code, scherpte, type Zicht, zichtUit } from '@/lib/attest-zicht'
import { MERKEN, PAGINA, QR, QR_ONDER } from '@/lib/medische-kaart-layout'
import Ic from '@/components/Ic'

// De camera voor het medisch attest: een kader in de vorm van het blad, één zin die zegt wat te doen, en de foto gaat
// vanzelf zodra het hele blad met zijn QR-code in beeld staat (lib/attest-zicht.ts). De grote knop werkt altijd ook.
// Geeft de browser geen camera (geweigerd, bezet, te oud), dan opent één knop de gewone camera van het toestel.

const pct = (mm: number, van: number) => `${(mm / van) * 100}%`

type Punt = { x: number; y: number }
type Detector = { detect: (bron: CanvasImageSource) => Promise<{ rawValue: string; cornerPoints: Punt[] }[]> }

type Lezer = (v: HTMLVideoElement, doek: HTMLCanvasElement) => Promise<{ codes: Code[]; b: number; h: number }>

/** De codelezer van het toestel zelf (Android). Null als dit toestel er geen heeft. */
async function vanToestel(): Promise<Lezer | null> {
  const B = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
  try {
    if (!B || !(await B.getSupportedFormats?.())?.includes('qr_code')) return null
    const d = new B({ formats: ['qr_code'] })
    return async (v) => ({
      b: v.videoWidth,
      h: v.videoHeight,
      codes: (await d.detect(v)).filter((x) => x.cornerPoints.length === 4).map((x) => ({ tekst: x.rawValue, linksboven: x.cornerPoints[0]!, rechtsboven: x.cornerPoints[1]!, rechtsonder: x.cornerPoints[2]!, linksonder: x.cornerPoints[3]! })),
    })
  } catch {
    return null
  }
}

/** ZXing, dezelfde lezer als op de server (iPhone, en Android als de eigen lezer hapert). Leest beide codes tegelijk. */
async function metZxing(): Promise<Lezer> {
  const { prepareZXingModule, readBarcodes, ZXING_WASM_VERSION } = await import('zxing-wasm/reader')
  await prepareZXingModule({ overrides: { locateFile: () => `/api/attest/lezer?v=${ZXING_WASM_VERSION}` }, fireImmediately: true })
  return async (v, doek) => {
    const s = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight))
    const b = Math.round(v.videoWidth * s)
    const h = Math.round(v.videoHeight * s)
    doek.width = b
    doek.height = h
    const ctx = doek.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(v, 0, 0, b, h)
    const r = await readBarcodes(ctx.getImageData(0, 0, b, h), { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 4 })
    return { b, h, codes: r.filter((x) => x.isValid).map((x) => ({ tekst: x.text, linksboven: x.position.topLeft, rechtsboven: x.position.topRight, linksonder: x.position.bottomLeft, rechtsonder: x.position.bottomRight })) }
  }
}

async function maakLezer(): Promise<Lezer> {
  const eigen = await vanToestel()
  if (!eigen) return metZxing()
  let ander: Lezer | null = null
  return async (v, doek) => {
    if (ander) return ander(v, doek)
    try {
      return await eigen(v, doek)
    } catch {
      ander = await metZxing()
      return ander(v, doek)
    }
  }
}

const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Het scherpste van een paar beelden na elkaar: een hand trilt, maar niet de hele tijd. */
async function scherpsteBeeld(v: HTMLVideoElement): Promise<HTMLCanvasElement> {
  let best: { c: HTMLCanvasElement; s: number } | null = null
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(v, 0, 0)
    const m = Math.min(420, c.width, c.height)
    const d = ctx.getImageData((c.width - m) >> 1, (c.height - m) >> 1, m, m).data
    const g = new Uint8ClampedArray(m * m)
    for (let k = 0; k < g.length; k++) g[k] = (d[4 * k]! * 3 + d[4 * k + 1]! * 6 + d[4 * k + 2]!) / 10
    const s = scherpte(g, m, m)
    if (!best || s > best.s) best = { c, s }
    if (i < 3) await wacht(90)
  }
  return best!.c
}

export function AttestCamera({ code, naam, onFoto, onStop, onToestel }: { code?: string; naam?: string; onFoto: (f: File) => void; onStop: () => void; /** De gewone camera van het toestel openen. */ onToestel: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const stroom = useRef<MediaStream | null>(null)
  const [zicht, setZicht] = useState<Zicht>({ toon: 'zoek', tekst: 'De camera start…' })
  const [fout, setFout] = useState<string | null>(null)
  const [lamp, setLamp] = useState<boolean | null>(null)
  const [neemt, setNeemt] = useState(false)
  const goedReeks = useRef(0)
  const genomen = useRef(false)

  const stop = useCallback(() => {
    stroom.current?.getTracks().forEach((t) => t.stop())
    stroom.current = null
  }, [])

  const neem = useCallback(async () => {
    const v = video.current
    if (!v || !v.videoWidth || genomen.current) return
    genomen.current = true
    setNeemt(true)
    const c = await scherpsteBeeld(v)
    c.toBlob(
      (blob) => {
        stop()
        if (blob) onFoto(new File([blob], `attest-${Date.now()}.jpg`, { type: 'image/jpeg' }))
        else onStop()
      },
      'image/jpeg',
      0.92,
    )
  }, [onFoto, onStop, stop])

  // De achtercamera, zo scherp als het toestel toelaat, met automatische scherpstelling.
  useEffect(() => {
    let weg = false
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setFout('Hier werkt deze camera niet.')
      const video4k = { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: video4k }).catch((e: { name?: string }) => {
          // Sommige toestellen weigeren het grote formaat: dan gewoon wat ze hebben.
          if (e.name === 'NotAllowedError') throw e
          return navigator.mediaDevices.getUserMedia({ audio: false, video: true })
        })
        if (weg) return s.getTracks().forEach((t) => t.stop())
        stroom.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => null)
        }
        const spoor = s.getVideoTracks()[0]
        const kan = (spoor?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] }
        if (kan.focusMode?.includes('continuous')) await spoor!.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => null)
        if (kan.torch) setLamp(false)
      } catch (e) {
        setFout((e as { name?: string }).name === 'NotAllowedError' ? 'Je browser mag de camera niet gebruiken.' : 'De camera start niet.')
      }
    })()
    return () => {
      weg = true
      stop()
    }
  }, [stop])

  // Drie keer na elkaar goed (±0,8 s stil) → de foto gaat vanzelf.
  useEffect(() => {
    let actief = true
    const doek = document.createElement('canvas')
    void (async () => {
      // Laadt de lezer niet (geen netwerk), dan blijft de knop werken: de server leest de foto.
      const lees = await maakLezer().catch(() => null)
      if (!lees) return setZicht({ toon: 'zoek', tekst: 'Het hele blad in beeld, en druk op de knop' })
      while (actief) {
        const v = video.current
        if (v && v.videoWidth && !genomen.current) {
          const { codes, b, h } = await lees(v, doek).catch(() => ({ codes: [] as Code[], b: 1, h: 1 }))
          if (!actief || genomen.current) return
          const z = zichtUit(codes, b, h, code, naam)
          setZicht(z)
          goedReeks.current = z.toon === 'goed' ? goedReeks.current + 1 : 0
          if (goedReeks.current >= 3) return void neem()
        }
        await wacht(260)
      }
    })()
    return () => {
      actief = false
    }
  }, [code, naam, neem])

  const wisselLamp = async () => {
    const spoor = stroom.current?.getVideoTracks()[0]
    if (!spoor || lamp == null) return
    try {
      await spoor.applyConstraints({ advanced: [{ torch: !lamp } as MediaTrackConstraintSet] })
      setLamp(!lamp)
    } catch {
      setLamp(null)
    }
  }
  const sluit = () => {
    stop()
    onStop()
  }

  if (fout) {
    return (
      <div className="ab-camera ab-camera-uit" role="dialog" aria-label="Foto van het attest nemen">
        <p>{fout}</p>
        <button
          type="button"
          className="ab-hoofd"
          onClick={() => {
            stop()
            onToestel()
          }}
        >
          Open de camera van je gsm
        </button>
        <button type="button" className="ab-cam-knop" onClick={sluit}>
          Terug
        </button>
      </div>
    )
  }
  return (
    <div className="ab-camera" role="dialog" aria-label="Foto van het attest nemen">
      <video ref={video} playsInline muted className="ab-video" />
      <div className="ab-masker">
        <div className={`ab-kader ab-kader-${zicht.toon}`}>
          {MERKEN.map((m, i) => (
            <span key={i} className="ab-merk" style={{ left: pct(m.x, PAGINA.b), top: pct(m.y, PAGINA.h), width: pct(m.b, PAGINA.b), height: pct(m.h, PAGINA.h) }} />
          ))}
          {[QR, QR_ONDER].map((q) => (
            <span key={q.y} className="ab-qrvak" style={{ left: pct(q.x, PAGINA.b), top: pct(q.y, PAGINA.h), width: pct(q.b, PAGINA.b), height: pct(q.h, PAGINA.h) }}>
              QR
            </span>
          ))}
          {neemt && <span className="ab-aftel"><Ic>📸</Ic></span>}
        </div>
      </div>
      <div className={`ab-camtekst ab-camtekst-${zicht.toon}`} role="status">
        {neemt ? 'Foto genomen' : zicht.tekst}
      </div>
      <div className="ab-cambalk">
        <button type="button" className="ab-cam-knop" onClick={sluit}>
          Terug
        </button>
        <button type="button" className="ab-sluiter" aria-label="Foto nemen" onClick={() => void neem()} disabled={neemt} />
        {lamp != null && (
          <button type="button" className="ab-cam-knop" onClick={() => void wisselLamp()} aria-pressed={lamp}>
            <Ic>💡</Ic> {lamp ? 'Uit' : 'Lamp'}
          </button>
        )}
      </div>
    </div>
  )
}
