'use client'

import { Download as Pijl } from 'lucide-react'
import { useState } from 'react'
import Ic from '@/components/Ic'

import '@/components/vlak.css'

export function Download({ wat }: { wat: { naam: string; aantal: number }[] }) {
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const haal = async () => {
    setBezig(true)
    setFout('')
    try {
      const r = await fetch('/api/federatie/export', { method: 'POST' })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || 'Dat lukte niet.')
      const url = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'krachtbal.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(false)
    }
  }
  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Alles downloaden</h1>
      </header>
      <button type="button" className="vk-knop vol groot" disabled={bezig} onClick={haal}>
        <Pijl size={22} aria-hidden /> {bezig ? 'Bezig…' : 'Zip met Excel-bestanden'}
      </button>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <p className="vk-meld"><Ic>🔒</Ic> Bevat persoonsgegevens. Medische stukken zitten er niet in.</p>
      <div className="vk-chips wrap">
        {wat
          .filter((w) => w.aantal > 0)
          .map((w) => (
            <span key={w.naam} className="vk-pil">
              {w.naam.replace(/-/g, ' ')} {w.aantal.toLocaleString('nl-BE')}
            </span>
          ))}
      </div>
    </div>
  )
}
