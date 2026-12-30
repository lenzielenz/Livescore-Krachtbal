'use client'

import { ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'

import { SrWaar } from '@/components/SrWaar'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { COMPETITIE_REEKSEN } from '@/lib/reeksen'
import type { SrProfiel } from '@/lib/scheidsrechter-planning'
import { Paneel } from './Paneel'
import type { SrClub, SrPersoon, SrWedstrijd } from './typen'
import { VERVOER_INFO, VervoerIcoon } from '@/components/Vervoer'

const wissel = <T,>(lijst: T[], x: T): T[] => (lijst.includes(x) ? lijst.filter((y) => y !== x) : [...lijst, x])
const heeftAfspraak = (p: SrProfiel) => p.beperkt || p.nietClubs.length > 0 || p.reeksen.length > 0 || p.maxPerDag != null

export function ProfielenTab({
  personen,
  clubs,
  wedstrijden,
  onBewaard,
}: {
  personen: SrPersoon[]
  clubs: SrClub[]
  wedstrijden: SrWedstrijd[]
  onBewaard: (id: number, p: SrProfiel) => void
}) {
  const [zoek, setZoek] = useState('')
  const [enkelAfspraak, setEnkelAfspraak] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const clubNaam = useMemo(() => new Map(clubs.map((c) => [c.id, c.naam])), [clubs])
  const aantal = useMemo(() => {
    const m = new Map<number, number>()
    for (const w of wedstrijden) if (w.scheidsrechter != null) m.set(w.scheidsrechter, (m.get(w.scheidsrechter) ?? 0) + 1)
    return m
  }, [wedstrijden])
  const q = zoek.trim().toLowerCase()
  const zichtbaar = personen.filter((p) => (!enkelAfspraak || heeftAfspraak(p.profiel)) && (!q || `${p.naam} ${p.profiel.plaats}`.toLowerCase().includes(q)))
  const gekozen = personen.find((p) => p.id === open) ?? null

  const namen = (ids: number[]) => {
    const n = ids.map((id) => clubNaam.get(id)).filter((x): x is string => x != null)
    return n.length > 3 ? `${n.slice(0, 3).join(', ')} +${n.length - 3}` : n.join(', ')
  }

  return (
    <>
      <div className="srp-balk">
        <input className="srp-zoek" type="search" placeholder="Zoek" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />
        <button type="button" className={`srp-knop filter${enkelAfspraak ? ' aan' : ''}`} aria-pressed={enkelAfspraak} onClick={() => setEnkelAfspraak((v) => !v)}>
          Met afspraken ({personen.filter((p) => heeftAfspraak(p.profiel)).length})
        </button>
      </div>
      <div className={`srp-werkvlak${gekozen ? ' open' : ''}`}>
        <ul className="srp-personen">
          {zichtbaar.map((p) => {
            const f = p.profiel
            return (
              <li key={p.id}>
                <button type="button" className={`srp-persoon${open === p.id ? ' aan' : ''}`} aria-expanded={open === p.id} onClick={() => setOpen((o) => (o === p.id ? null : p.id))}>
                  <span className="srp-persoon-kop">
                    <strong>{p.naam}</strong>
                    <ChevronRight size={18} aria-hidden />
                  </span>
                  <span className="srp-persoon-sub">
                    <VervoerIcoon vervoer={f.vervoer} />
                    {[f.plaats || (f.vervoer ? VERVOER_INFO[f.vervoer].label : null), p.clubNaam, aantal.get(p.id) ? `${aantal.get(p.id)}×` : null, !p.heeftLogin && 'geen login'].filter(Boolean).join(' · ')}
                  </span>
                  {f.beperkt && <span className="srp-merk">{f.maxKm != null ? `Tot ${f.maxKm} km` : namen(f.terreinen)}</span>}
                  {f.nietClubs.length > 0 && <span className="srp-merk nee">Niet: {namen(f.nietClubs)}</span>}
                  {f.reeksen.length > 0 && <span className="srp-merk">{f.reeksen.join(', ')}</span>}
                  {f.maxPerDag != null && <span className="srp-merk">Max. {f.maxPerDag} per dag</span>}
                  {f.notitie && <span className="srp-persoon-nota">{f.notitie}</span>}
                </button>
              </li>
            )
          })}
          {zichtbaar.length === 0 && <li className="empty">Niemand gevonden.</li>}
        </ul>
        {gekozen && (
          <Paneel key={gekozen.id} titel={gekozen.naam} sub={gekozen.clubNaam ? gekozen.clubNaam : undefined} onSluit={() => setOpen(null)}>
            <ProfielFormulier
              persoon={gekozen}
              clubs={clubs}
              onBewaard={(p) => {
                onBewaard(gekozen.id, p)
                setOpen(null)
              }}
            />
          </Paneel>
        )}
      </div>
    </>
  )
}

function ProfielFormulier({ persoon, clubs, onBewaard }: { persoon: SrPersoon; clubs: SrClub[]; onBewaard: (p: SrProfiel) => void }) {
  const [f, setF] = useState<SrProfiel>(persoon.profiel)
  const [bezig, setBezig] = useState(false)
  const zet = (d: Partial<SrProfiel>) => setF((s) => ({ ...s, ...d }))

  const bewaar = async (e: React.FormEvent) => {
    e.preventDefault()
    setBezig(true)
    try {
      const res = await fetch('/api/federatie/sr-profiel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ officialId: persoon.id, profiel: f }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string; profiel?: SrProfiel }
      if (!res.ok || !d.profiel) return toast('error', d.error ?? 'Bewaren mislukt.')
      toast('success', 'Bewaard')
      onBewaard(d.profiel)
    } catch {
      toast('error', 'Geen verbinding. Nog niet bewaard.')
    } finally {
      setBezig(false)
    }
  }

  return (
    <form className="srp-form" onSubmit={bewaar}>
      {f.zelfOp && <p className="srp-zelf">Zelf ingevuld op {formatDateBE(f.zelfOp, { day: 'numeric', month: 'long' })}</p>}
      <SrWaar f={f} zet={zet} clubs={clubs} zoekUrl="/api/federatie/sr-profiel" />

      <details className="srp-meer" open={f.nietClubs.length > 0 || undefined}>
        <summary>Niet bij deze clubs {f.nietClubs.length > 0 && `(${f.nietClubs.length})`}</summary>
        <div className="srp-chips nee">
          {clubs.map((c) => (
            <button key={c.id} type="button" aria-pressed={f.nietClubs.includes(c.id)} className={f.nietClubs.includes(c.id) ? 'aan' : ''} onClick={() => zet({ nietClubs: wissel(f.nietClubs, c.id) })}>
              {c.naam}
            </button>
          ))}
        </div>
      </details>

      <details className="srp-meer" open={f.reeksen.length > 0 || undefined}>
        <summary>Enkel deze reeksen {f.reeksen.length > 0 && `(${f.reeksen.length})`}</summary>
        <div className="srp-chips">
          {COMPETITIE_REEKSEN.map((r) => (
            <button key={r.value} type="button" aria-pressed={f.reeksen.includes(r.value)} className={f.reeksen.includes(r.value) ? 'aan' : ''} onClick={() => zet({ reeksen: wissel(f.reeksen, r.value) })}>
              {r.label}
            </button>
          ))}
        </div>
      </details>

      <label className="srp-veld">
        Interne notitie
        <textarea rows={2} maxLength={1000} value={f.notitie} onChange={(e) => zet({ notitie: e.target.value })} />
      </label>

      <div className="srp-form-voet">
        <button type="submit" className="srp-knop primair" disabled={bezig}>
          {bezig ? 'Bewaren…' : 'Bewaren'}
        </button>
      </div>
    </form>
  )
}
