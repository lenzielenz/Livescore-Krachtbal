'use client'

import { Plus, Search } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { formatDateBE, formatDateTimeBE } from '@/lib/datetime'
import { INSTANTIE_LABEL } from '@/lib/tucht'
import type { ZaakRij } from '@/lib/tucht-server'
import '@/components/vlak.css'
import '@/components/tucht.css'

type Groep = 'doen' | 'zitting' | 'beslist' | 'gesloten'
const GROEPEN: { k: Groep; t: string }[] = [
  { k: 'doen', t: 'Te doen' },
  { k: 'zitting', t: 'Zitting' },
  { k: 'beslist', t: 'Beslist' },
  { k: 'gesloten', t: 'Gesloten' },
]
const groepVan = (z: ZaakRij): Groep => {
  if (z.status === 'gesloten') return 'gesloten'
  if (z.fase === 'termijn' || z.fase === 'klaar') return 'beslist'
  return z.fase === 'zitting' && z.zitting && new Date(z.zitting).getTime() > Date.now() ? 'zitting' : 'doen'
}

/** De tuchtzaken: alle voor de federatie, enkel de eigen voor een speler, ouder of club. */
export function Zaken({ rijen, fed }: { rijen: ZaakRij[]; fed: boolean }) {
  const tel = useMemo(() => Object.fromEntries(GROEPEN.map((g) => [g.k, rijen.filter((r) => groepVan(r) === g.k).length])) as Record<Groep, number>, [rijen])
  const [groep, setGroep] = useState<Groep>(() => GROEPEN.find((g) => tel[g.k] > 0)?.k ?? 'doen')
  const [nieuw, setNieuw] = useState(false)
  const toon = fed ? rijen.filter((r) => groepVan(r) === groep) : rijen
  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Tucht</h1>
        {fed && (
          <button type="button" className="vk-knop" onClick={() => setNieuw(true)}>
            <Plus size={20} aria-hidden /> Nieuwe zaak
          </button>
        )}
      </header>
      {fed && (
        <div className="vk-chips">
          {GROEPEN.map((g) => (
            <button key={g.k} type="button" className="vk-chip" aria-pressed={g.k === groep} onClick={() => setGroep(g.k)}>
              {g.t} {tel[g.k] > 0 && <i>{tel[g.k]}</i>}
            </button>
          ))}
        </div>
      )}
      {toon.length ? (
        <ul className="vk-lijst">
          {toon.map((z) => {
            const g = groepVan(z)
            const laat = new Date(z.tegen).getTime() - Date.now() < 7 * 86_400_000
            return (
              <li key={z.id}>
                <Link className="vk-rij los" href={`${fed ? '/beheer' : ''}/tucht/${z.id}`}>
                  <span className="vk-rond" aria-hidden>
                    <Ic>{g === 'zitting' ? '📅' : g === 'doen' ? (z.instantie === 'comite' ? '🟥' : '📣') : '⚖️'}</Ic>
                  </span>
                  <span className="wie">
                    {z.naam}
                    <small>{[z.club, z.instantie !== 'comite' ? INSTANTIE_LABEL[z.instantie] : ''].filter(Boolean).join(' · ')}</small>
                  </span>
                  {z.zitting && g !== 'beslist' ? (
                    <span className="vk-pil blauw">{formatDateTimeBE(z.zitting)}</span>
                  ) : z.besluit && (g === 'beslist' || g === 'gesloten') ? (
                    <span className="vk-pil tz-pil">{z.besluit}</span>
                  ) : (
                    fed && <span className={`vk-pil ${laat ? 'rood' : 'oranje'}`}>voor {formatDateBE(z.tegen, { day: 'numeric', month: 'short' })}</span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="vk-leeg">
          <span aria-hidden>🕊️</span>Niets
        </p>
      )}
      {nieuw && <Nieuw dicht={() => setNieuw(false)} />}
    </div>
  )
}

type Lid = { id: number; naam: string; club: string }
function Nieuw({ dicht }: { dicht: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [leden, setLeden] = useState<Lid[]>([])
  const [lid, setLid] = useState<Lid | null>(null)
  const [feiten, setFeiten] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  useEffect(() => {
    if (q.trim().length < 2 || lid) return
    const c = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/tucht?q=${encodeURIComponent(q)}`, { signal: c.signal })
        .then((r) => r.json())
        .then((j: { leden?: Lid[] }) => setLeden(j.leden ?? []))
        .catch(() => {})
    }, 200)
    return () => (clearTimeout(t), c.abort())
  }, [q, lid])
  const maak = async () => {
    setBezig(true)
    setFout('')
    const res = await fetch('/api/tucht', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actie: 'openen', ...(lid ? { speler: lid.id } : { naam: q }), feiten }) })
    const j = (await res.json().catch(() => ({}))) as { id?: number; error?: string }
    if (j.id) return router.push(`/beheer/tucht/${j.id}`)
    setFout(j.error || 'Dat lukte niet.')
    setBezig(false)
  }
  return (
    <Blad titel="Nieuwe zaak" onDicht={dicht}>
      {lid ? (
        <button type="button" className="vk-rij" onClick={() => setLid(null)}>
          <span className="wie">
            {lid.naam}
            <small>{lid.club}</small>
          </span>
          <span className="vk-pil">Wijzig</span>
        </button>
      ) : (
        <>
          <label className="vk-veld">
            Over wie?
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Naam" maxLength={80} autoFocus />
          </label>
          {q.trim().length >= 2 && leden.length > 0 && (
            <ul className="vk-lijst">
              {leden.map((l) => (
                <li key={l.id}>
                  <button type="button" className="vk-rij" onClick={() => setLid(l)}>
                    <Search size={18} aria-hidden />
                    <span className="wie">
                      {l.naam}
                      <small>{l.club}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <label className="vk-veld">
        Wat is er gebeurd?
        <textarea rows={5} value={feiten} onChange={(e) => setFeiten(e.target.value)} maxLength={6000} />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <button type="button" className="pb-knop vol" disabled={bezig || feiten.trim().length < 10 || (!lid && q.trim().length < 2)} onClick={maak}>
        Zaak openen
      </button>
    </Blad>
  )
}
