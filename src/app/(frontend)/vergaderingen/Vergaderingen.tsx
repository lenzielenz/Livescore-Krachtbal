'use client'

import { Check, FileText, MapPin, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import type { MijnTaak, VergRij } from '@/lib/vergaderingen-server'
import { Keuze } from '../documenten/Documenten'

export function DatumTegel({ datum }: { datum: string }) {
  return (
    <time className="vg-dag" dateTime={datum}>
      <small>{formatDateBE(datum, { weekday: 'short' })}</small>
      <b>{formatDateBE(datum, { day: 'numeric' })}</b>
      <small>{formatDateBE(datum, { month: 'short' })}</small>
    </time>
  )
}

export const tegenNl = (d: string) => formatDateBE(`${d}T12:00:00Z`, { day: 'numeric', month: 'short' })

export function Vergaderingen({ lijst, taken, wie, nu }: { lijst: VergRij[]; taken: MijnTaak[]; wie: [string, string][]; nu: string }) {
  const [nieuw, setNieuw] = useState(false)
  const [van, setVan] = useState('')
  const [klaar, setKlaar] = useState<string[]>([])
  const sluit = useCallback(() => setNieuw(false), [])
  const zien = lijst.filter((v) => !van || v.van === van)
  const komend = zien.filter((v) => v.status === 'open' && v.datum >= nu).reverse()
  const schrijven = zien.filter((v) => v.status === 'open' && v.datum < nu)
  const voorbij = zien.filter((v) => v.status === 'klaar')
  const filters = wie.filter(([k]) => lijst.some((v) => v.van === k))

  const vink = async (t: MijnTaak) => {
    const was = klaar.includes(t.id)
    setKlaar((l) => (was ? l.filter((x) => x !== t.id) : [...l, t.id]))
    await post('/api/vergaderingen', { id: t.van, actie: 'taak', taak: t.id, klaar: !was }).catch((e: Error) => {
      toast('error', e.message)
      setKlaar((l) => (was ? [...l, t.id] : l.filter((x) => x !== t.id)))
    })
  }

  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Vergaderingen</h1>
        {wie.length > 0 && (
          <div>
            <button type="button" className="db-knop aan" onClick={() => setNieuw(true)}>
              <Plus size={18} aria-hidden />
              Nieuw
            </button>
          </div>
        )}
      </div>
      {filters.length > 1 && (
        <div className="doc-chips" role="group" aria-label="Van wie">
          {filters.map(([k, t]) => (
            <button key={k} type="button" aria-pressed={van === k} onClick={() => setVan(van === k ? '' : k)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {taken.length > 0 && (
        <section className="vg-blok">
          <h2>Voor jou</h2>
          <ul className="vg-taken">
            {taken.map((t) => (
              <li key={t.id} className={klaar.includes(t.id) ? 'klaar' : ''}>
                <button type="button" role="checkbox" aria-checked={klaar.includes(t.id)} onClick={() => void vink(t)}>
                  <i aria-hidden>{klaar.includes(t.id) && <Check size={16} />}</i>
                  <span>
                    {t.t}
                    <small>{t.wat}</small>
                  </span>
                  {t.tegen && <b className={t.tegen < nu.slice(0, 10) ? 'laat' : ''}>{tegenNl(t.tegen)}</b>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Blok titel="Komend" rijen={komend} />
      <Blok titel="Verslag schrijven" rijen={schrijven} />
      <Blok titel="Verslagen" rijen={voorbij} pdf />
      {!lijst.length && <p className="empty">Nog geen vergaderingen.</p>}
      {nieuw && <Nieuw wie={wie} sluit={sluit} />}
    </>
  )
}

function Blok({ titel, rijen, pdf }: { titel: string; rijen: VergRij[]; pdf?: boolean }) {
  if (!rijen.length) return null
  return (
    <section className="vg-blok">
      <h2>{titel}</h2>
      <ul className="vg-lijst">
        {rijen.map((v) => (
          <li key={v.id}>
            <Link href={`/vergaderingen/${v.id}`}>
              <DatumTegel datum={v.datum} />
              <span>
                {v.wie}
                <small>
                  {formatTimeBE(v.datum)}
                  {v.titel !== 'Verslag' && ` · ${v.titel}`}
                </small>
                {v.plaats && (
                  <small>
                    <MapPin size={13} aria-hidden /> {v.plaats}
                  </small>
                )}
              </span>
            </Link>
            {pdf && (
              <a href={`/api/vergaderingen/pdf?id=${v.id}`} target="_blank" rel="noopener" aria-label={`Verslag ${v.wie} als PDF`}>
                <FileText size={20} aria-hidden />
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Nieuw({ wie, sluit }: { wie: [string, string][]; sluit: () => void }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [v, setV] = useState({ van: wie[0]![0], dag: '', uur: '20:00', plaats: '' })
  return (
    <FedDialoog titel="Nieuwe vergadering" onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          setBezig(true)
          try {
            const r = await post<{ verg: { id: number } }>('/api/vergaderingen', { actie: 'maak', ...v })
            router.push(`/vergaderingen/${r.verg.id}`)
          } catch (err) {
            toast('error', (err as Error).message)
            setBezig(false)
          }
        }}
      >
        {wie.length > 1 && <Keuze label="Wie" waarde={v.van} zet={(van) => setV({ ...v, van })} opties={wie} />}
        <div className="vg-twee">
          <label>
            Dag
            <input type="date" required value={v.dag} onChange={(e) => setV({ ...v, dag: e.target.value })} />
          </label>
          <label>
            Uur
            <input type="time" required value={v.uur} onChange={(e) => setV({ ...v, uur: e.target.value })} />
          </label>
        </div>
        <label>
          Plaats
          <input value={v.plaats} maxLength={120} onChange={(e) => setV({ ...v, plaats: e.target.value })} />
        </label>
        <div className="inf-voet">
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig}>
            {bezig ? 'Bezig…' : 'Maak'}
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
