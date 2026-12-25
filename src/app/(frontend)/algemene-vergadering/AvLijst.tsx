'use client'

import { Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import type { AvRij, AvSoort, AvStatus, Mandaat } from '@/lib/algemene-vergadering-server'
import { dateStrBE, formatDateBE, formatTimeBE, shiftDateStr } from '@/lib/datetime'
import '@/components/vlak.css'
import './av.css'

export const SOORT: Record<AvSoort, string> = { gewoon: 'Algemene vergadering', buitengewoon: 'Buitengewone vergadering', tweede: 'Tweede vergadering' }
export const STATUS: Record<AvStatus, [string, string]> = { voorbereiding: ['Voorbereiden', 'oranje'], opgeroepen: ['Opgeroepen', 'blauw'], bezig: ['Nu bezig', 'groen'], gesloten: ['Besluiten', ''] }

export function AvLijst({ lijst, fed, nodigVoor, mandaten }: { lijst: AvRij[]; fed: boolean; nodigVoor: string | null; mandaten: Mandaat[] }) {
  const [nieuw, setNieuw] = useState(false)
  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Algemene vergadering</h1>
        {fed && (
          <button type="button" className="vk-knop" onClick={() => setNieuw(true)}>
            <Plus size={20} aria-hidden /> Nieuw
          </button>
        )}
      </header>
      {nodigVoor && <p className="vk-meld"><Ic>🗓️</Ic> Dit jaar nog te houden, uiterlijk {formatDateBE(`${nodigVoor}T12:00:00Z`, { day: 'numeric', month: 'long' })}</p>}
      {lijst.length ? (
        <ul className="vk-lijst">
          {lijst.map((v) => (
            <li key={v.id}>
              <Link className="vk-rij los" href={`/algemene-vergadering/${v.id}`}>
                <time className="av-dag" dateTime={v.datum}>
                  <small>{formatDateBE(v.datum, { month: 'short' })}</small>
                  <b>{formatDateBE(v.datum, { day: 'numeric' })}</b>
                  <small>{formatDateBE(v.datum, { year: 'numeric' })}</small>
                </time>
                <span className="wie">
                  {SOORT[v.soort]}
                  <small>{[formatTimeBE(v.datum), v.plaats].filter(Boolean).join(' · ')}</small>
                </span>
                <span className={`vk-pil ${STATUS[v.status][1]}`}>{STATUS[v.status][0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="vk-leeg">
          <span aria-hidden><Ic>🏛️</Ic></span>Nog geen vergadering
        </p>
      )}
      {mandaten.length > 0 && (
        <>
          <h2 className="vk-titel"><Ic>⏳</Ic> Mandaten lopen af</h2>
          <ul className="vk-lijst">
            {mandaten.map((m, i) => (
              <li key={i}>
                <div className="vk-rij">
                  <span className="wie">
                    {m.n}
                    <small>{[m.orgaan, m.f].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className="vk-pil oranje">{m.tot}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {nieuw && <Nieuw dicht={() => setNieuw(false)} />}
    </div>
  )
}

/** Een nieuwe vergadering, of (met `na`) de tweede over wat de eerste keer niet kon. */
export function Nieuw({ na, vroegst, dicht }: { na?: number; vroegst?: string; dicht: () => void }) {
  const router = useRouter()
  const [dag, setDag] = useState(vroegst ?? shiftDateStr(dateStrBE(), 21))
  const [uur, setUur] = useState('20:00')
  const [plaats, setPlaats] = useState('')
  const [soort, setSoort] = useState<'gewoon' | 'buitengewoon'>('gewoon')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const maak = async () => {
    setBezig(true)
    setFout('')
    const res = await fetch('/api/algemene-vergadering', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actie: 'maak', dag, uur, plaats, soort, na }) })
    const j = (await res.json().catch(() => ({}))) as { id?: number; error?: string }
    if (j.id) return router.push(`/algemene-vergadering/${j.id}`)
    setFout(j.error || 'Dat lukte niet.')
    setBezig(false)
  }
  return (
    <Blad titel={na ? 'Tweede vergadering' : 'Nieuwe vergadering'} onDicht={dicht}>
      {!na && (
        <div className="vk-chips wrap">
          {(['gewoon', 'buitengewoon'] as const).map((s) => (
            <button key={s} type="button" className="vk-chip" aria-pressed={soort === s} onClick={() => setSoort(s)}>
              {s === 'gewoon' ? 'Jaarlijks' : 'Buitengewoon'}
            </button>
          ))}
        </div>
      )}
      <div className="vk-twee">
        <label className="vk-veld">
          Dag
          <input type="date" value={dag} min={vroegst ?? dateStrBE()} onChange={(e) => setDag(e.target.value)} />
        </label>
        <label className="vk-veld">
          Uur
          <input type="time" value={uur} onChange={(e) => setUur(e.target.value)} />
        </label>
      </div>
      <label className="vk-veld">
        Plaats
        <input value={plaats} onChange={(e) => setPlaats(e.target.value)} maxLength={160} />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <button type="button" className="pb-knop vol" disabled={bezig || !dag || !uur} onClick={maak}>
        Voorbereiden
      </button>
    </Blad>
  )
}
