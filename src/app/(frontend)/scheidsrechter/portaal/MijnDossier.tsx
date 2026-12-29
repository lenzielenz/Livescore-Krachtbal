'use client'

import { FileText, Star } from 'lucide-react'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { Evaluaties, EvalueerBlad, SrWeg } from '@/components/SrDossier'
import { formatDateBE } from '@/lib/datetime'
import type { mijnLoopbaan, TeBeoordelen } from '@/lib/sr-loopbaan-server'

type Mijn = Awaited<ReturnType<typeof mijnLoopbaan>>
const ANTWOORDEN = [
  { k: 'ja', i: '👍', t: 'Ja' },
  { k: 'soms', i: '🤏', t: 'Soms' },
  { k: 'nee', i: '✋', t: 'Neen' },
] as const

/** Het eigen dossier: waar sta ik, wat vonden ze, en fluit ik volgend seizoen? */
export function MijnDossier({ begin }: { begin: Mijn }) {
  const [m, setM] = useState(begin)
  const [open, setOpen] = useState<TeBeoordelen | null>(null)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const d = m.dossier
  const doe = async (v: Record<string, unknown>) => {
    setBezig(true)
    setFout('')
    try {
      const res = await fetch('/api/scheidsrechter/loopbaan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, scherm: 'portaal' }) })
      const j = (await res.json().catch(() => ({}))) as { mijn?: Mijn; error?: string }
      if (!res.ok || !j.mijn) throw new Error(j.error || 'Dat lukte niet.')
      setM(j.mijn)
      setOpen(null)
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(false)
    }
  }
  return (
    <div className="vk">
      {m.beoordelen.length > 0 && (
        <>
          <h2 className="vk-titel"><Ic>🧑</Ic>‍<Ic>🏫</Ic> Jij beoordeelt</h2>
          <ul className="vk-lijst">
            {m.beoordelen.map((b) => (
              <li key={b.match}>
                <button type="button" className="vk-rij los" onClick={() => setOpen(b)}>
                  <span className="wie">
                    {b.naam}
                    <small>
                      {b.wat} · {formatDateBE(b.datum)}
                    </small>
                  </span>
                  <Star size={22} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {d && (
        <>
          <SrWeg d={d} />
          {d.lid === false && <p className="vk-meld">Je vergunning voor dit seizoen is nog niet in orde. Vraag het aan je club.</p>}
          <section className="vk-kaart">
            <h2>Fluit je in {m.seizoen}?</h2>
            <div className="vk-knoppen">
              {ANTWOORDEN.map((a) => (
                <button key={a.k} type="button" className={`vk-knop${d.volgend === a.k ? ' vol' : ''}`} aria-pressed={d.volgend === a.k} disabled={bezig} onClick={() => doe({ actie: 'seizoen', antwoord: a.k })}>
                  <span aria-hidden><Ic>{a.i}</Ic></span> {a.t}
                </button>
              ))}
            </div>
          </section>
          {d.loopbaan?.brevetOp && (
            <a className="vk-knop" href={`/api/scheidsrechter/loopbaan/brevet?id=${d.id}`} target="_blank" rel="noreferrer">
              <FileText size={20} aria-hidden /> Mijn brevet
            </a>
          )}
          <Evaluaties lijst={d.evaluaties} />
        </>
      )}
      {fout && !open && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      {open && <EvalueerBlad key={open.match} naam={open.naam} stage wedstrijden={m.beoordelen.filter((b) => b.official === open.official).sort((a) => (a.match === open.match ? -1 : 0))} bezig={bezig} fout={fout} onDicht={() => setOpen(null)} onStuur={(v) => doe({ actie: 'evalueren', official: open.official, ...v })} />}
    </div>
  )
}
