'use client'

import { Camera, Check, FileQuestion, RotateCcw, Send, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { dateStrBE } from '@/lib/datetime'
import { ATTEST_ACCEPT, fotoKlaar } from '@/lib/foto-klaar'
import './kaarten-opladen.css'

type Antwoord =
  | { bestand: string; ok: true; playerId: number | null; naam: string; status: 'goedgekeurd' | 'nakijken' | 'afgekeurd' | 'club'; reden: string | null; meldingen: string[] }
  | { bestand: string; ok: false; fout: string }
type Rij = Antwoord & { sleutel: number; opnieuw?: File }

// Ingevulde attesten opladen, één of een hele stapel (club of federatie): foto's, of één PDF van de scanner. De QR op elk
// blad zegt bij welk lid het hoort; niemand hoeft te kiezen. Ze gaan één voor één: je ziet elk blad binnenkomen, en
// hapert het netwerk, dan is enkel dat ene te herhalen.
export function KaartenOpladen({ metDatum }: { /** De federatie keurt goed met een datum; leeg = vandaag. */ metDatum?: boolean }) {
  const router = useRouter()
  const veld = useId()
  const [datum, setDatum] = useState('')
  const [stand, setStand] = useState<{ af: number; van: number } | null>(null)
  const [rijen, setRijen] = useState<Rij[]>([])
  const [boven, setBoven] = useState(false)

  const een = async (rauw: File): Promise<Rij[]> => {
    const fd = new FormData()
    fd.set('bestanden', await fotoKlaar(rauw))
    if (datum) fd.set('datum', datum)
    const mislukt = (fout: string): Rij[] => [{ sleutel: Math.random(), bestand: rauw.name, ok: false, fout, opnieuw: rauw }]
    for (let poging = 0; ; poging++) {
      try {
        const res = await fetch('/api/medische-kaart/opladen', { method: 'POST', body: fd, credentials: 'include' })
        const d = (await res.json().catch(() => ({}))) as { error?: string; resultaten?: Antwoord[] }
        if (!res.ok) return mislukt(d.error ?? 'Niet gelukt')
        return (d.resultaten ?? []).map((r) => ({ ...r, sleutel: Math.random() }))
      } catch {
        if (poging) return mislukt('Geen internet')
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
  }
  const stuur = async (bestanden: File[], houd: Rij[] = []) => {
    if (!bestanden.length || stand) return
    setRijen(houd)
    for (const [i, f] of bestanden.entries()) {
      setStand({ af: i, van: bestanden.length })
      const r = await een(f)
      setRijen((al) => [...r, ...al])
    }
    setStand(null)
    router.refresh()
  }

  // Een blanco attest van de eigen club staat meteen hieronder in de lijst "Van wie is dit?".
  const toon = rijen.filter((r) => !(r.ok && r.status === 'club' && !r.reden))
  return (
    <div className="ko">
      {metDatum && (
        <label className="ko-datum">
          Keuring op
          <input type="date" value={datum} max={dateStrBE()} onChange={(e) => setDatum(e.target.value)} />
          <small>leeg = vandaag</small>
        </label>
      )}
      <label
        htmlFor={veld}
        className={`ko-knop${boven ? ' boven' : ''}`}
        aria-busy={stand != null}
        onDragOver={(e) => {
          e.preventDefault()
          setBoven(true)
        }}
        onDragLeave={() => setBoven(false)}
        onDrop={(e) => {
          e.preventDefault()
          setBoven(false)
          void stuur([...e.dataTransfer.files])
        }}
      >
        {stand ? (
          <span role="status">{stand.van > 1 ? `${stand.af + 1} van ${stand.van} lezen…` : 'Even lezen…'}</span>
        ) : (
          <>
            <Camera size={24} aria-hidden /> Scan attesten
          </>
        )}
        <input
          id={veld}
          type="file"
          multiple
          accept={ATTEST_ACCEPT}
          disabled={stand != null}
          onChange={(e) => {
            const f = [...(e.target.files ?? [])]
            e.target.value = ''
            void stuur(f)
          }}
        />
      </label>
      {stand && stand.van > 1 && <progress className="ko-balk" value={stand.af} max={stand.van} />}
      {toon.length > 0 && (
        <ul className="ko-lijst">
          {toon.map((r) => (
            <li key={r.sleutel} className={!r.ok ? 'fout' : r.status === 'goedgekeurd' ? 'goed' : r.status === 'club' ? 'let' : 'weg'}>
              {!r.ok ? <X size={20} aria-hidden /> : r.status === 'goedgekeurd' ? <Check size={20} strokeWidth={3} aria-hidden /> : r.status === 'club' ? <FileQuestion size={20} aria-hidden /> : <Send size={18} aria-hidden />}
              <div>
                <strong>{r.ok ? r.naam || 'Blanco attest' : r.bestand}</strong>
                <span>{!r.ok ? r.fout : r.status === 'goedgekeurd' ? 'Goedgekeurd' : r.status === 'club' ? r.reden : metDatum ? r.reden : `Naar de federatie. ${r.reden ?? ''}`}</span>
                {r.ok && r.meldingen.map((m) => <span key={m}>{m}</span>)}
              </div>
              {!r.ok && r.opnieuw && (
                <button type="button" className="vk-knop klein" onClick={() => void stuur([r.opnieuw!], rijen.filter((x) => x !== r))}>
                  <RotateCcw size={16} aria-hidden /> Opnieuw
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
