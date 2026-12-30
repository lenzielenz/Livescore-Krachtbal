'use client'

import { useMemo } from 'react'

import { toast } from '@/components/Toaster'
import { VERVOER_INFO } from '@/components/Vervoer'
import { type SrProfiel, VERVOER } from '@/lib/scheidsrechter-planning'
import { afstandKm } from '@/lib/sr-beschikbaarheid'
import './sr-waar.css'

export type WaarClub = { id: number; naam: string; plaats: string; lat: number | null; lng: number | null }
type Waar = Pick<SrProfiel, 'vervoer' | 'plaats' | 'lat' | 'lng' | 'beperkt' | 'terreinen' | 'maxKm' | 'maxPerDag'>

/** Hoe ver je redelijk geraakt, als vertrekpunt van de schuif. */
const GEWOON: Record<string, number> = { auto: 25, fiets: 10, tevoet: 3, openbaar: 20, meerijden: 25 }
const wissel = <T,>(l: T[], x: T): T[] => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x])

/**
 * Hoe komt een scheidsrechter, van waar, en tot waar? Hetzelfde voor hemzelf (portaal) en voor wie verdeelt, zodat beiden
 * precies hetzelfde zien. `zoekUrl` zoekt een gemeente op; ieder heeft daar zijn eigen toegang voor.
 */
export function SrWaar<T extends Waar>({ f, zet, clubs, zoekUrl }: { f: T; zet: (d: Partial<Waar>) => void; clubs: WaarClub[]; zoekUrl: string }) {
  const afstand = useMemo(() => new Map(clubs.map((c) => [c.id, afstandKm({ lat: f.lat, lng: f.lng }, c)])), [clubs, f.lat, f.lng])
  const opAfstand = useMemo(() => [...clubs].sort((a, b) => (afstand.get(a.id) ?? 9999) - (afstand.get(b.id) ?? 9999) || a.naam.localeCompare(b.naam)), [clubs, afstand])
  const plaatsen = useMemo(() => [...new Set(clubs.map((c) => c.plaats).filter(Boolean))].sort(), [clubs])
  const stand = !f.beperkt ? 'overal' : f.maxKm != null ? 'km' : 'clubs'
  const binnen = f.maxKm == null ? [] : opAfstand.filter((c) => (afstand.get(c.id) ?? Infinity) <= f.maxKm!)

  const zoekPlaats = async () => {
    const plaats = f.plaats.trim()
    if (!plaats || f.lat != null) return
    const club = clubs.find((c) => c.plaats.toLowerCase() === plaats.toLowerCase() && c.lat != null && c.lng != null)
    if (club) return zet({ lat: club.lat, lng: club.lng })
    try {
      const d = (await (await fetch(`${zoekUrl}?plaats=${encodeURIComponent(plaats)}`, { credentials: 'include' })).json()) as { lat?: number | null; lng?: number | null }
      if (d.lat == null || d.lng == null) return toast('info', `“${plaats}” niet gevonden. Kijk de gemeente na.`)
      zet({ lat: d.lat, lng: d.lng })
    } catch {
      toast('info', 'De afstanden konden niet berekend worden.')
    }
  }

  return (
    <div className="srw">
      <section>
        <h3>Vervoer</h3>
        <div className="srw-tegels">
          {VERVOER.map((v) => {
            const { Icoon, label } = VERVOER_INFO[v]
            return (
              <button key={v} type="button" aria-pressed={f.vervoer === v} onClick={() => zet({ vervoer: f.vervoer === v ? null : v })}>
                <Icoon size={20} aria-hidden /> {label}
              </button>
            )
          })}
        </div>
      </section>

      <section>
        <h3>
          <label htmlFor="srw-plaats">Vertrekt in</label>
        </h3>
        <input
          id="srw-plaats"
          list="srw-plaatsen"
          value={f.plaats}
          placeholder="Gemeente"
          maxLength={80}
          autoComplete="off"
          onChange={(e) => zet({ plaats: e.target.value, lat: null, lng: null })}
          onBlur={() => void zoekPlaats()}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            void zoekPlaats()
          }}
        />
        <datalist id="srw-plaatsen">
          {plaatsen.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </section>

      <section>
        <h3>Waar</h3>
        <div className="srw-tegels drie">
          <button type="button" aria-pressed={stand === 'overal'} onClick={() => zet({ beperkt: false, maxKm: null })}>
            Overal
          </button>
          <button type="button" aria-pressed={stand === 'km'} onClick={() => zet({ beperkt: true, maxKm: f.maxKm ?? GEWOON[f.vervoer ?? 'auto']! })}>
            In de buurt
          </button>
          <button type="button" aria-pressed={stand === 'clubs'} onClick={() => zet({ beperkt: true, maxKm: null })}>
            Bij deze clubs
          </button>
        </div>
        {stand === 'km' && (
          <label className="srw-km">
            <span>
              Tot <b>{f.maxKm} km</b>
              {f.lat != null && <small>{binnen.length === 1 ? '1 club' : `${binnen.length} clubs`}</small>}
            </span>
            <input type="range" min={1} max={80} value={f.maxKm ?? 25} onChange={(e) => zet({ maxKm: Number(e.target.value) })} />
            {f.lat == null ? <em>Vul eerst je gemeente in.</em> : <small>{binnen.map((c) => c.naam).join(', ')}</small>}
          </label>
        )}
        {stand === 'clubs' && (
          <div className="srw-tegels clubs">
            {opAfstand.map((c) => {
              const km = afstand.get(c.id)
              return (
                <button key={c.id} type="button" aria-pressed={f.terreinen.includes(c.id)} onClick={() => zet({ terreinen: wissel(f.terreinen, c.id) })}>
                  <span>{c.naam}</span>
                  {km != null && <small>{Math.round(km)} km</small>}
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <h3>Wedstrijden per dag</h3>
        <div className="srw-tegels vier">
          {[1, 2, 3, null].map((n) => (
            <button key={String(n)} type="button" aria-pressed={f.maxPerDag === n} onClick={() => zet({ maxPerDag: n })}>
              {n == null ? 'Meer' : n === 1 ? '1' : `Tot ${n}`}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
