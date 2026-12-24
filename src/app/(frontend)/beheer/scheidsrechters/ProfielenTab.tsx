'use client'

import { ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'

import { toast } from '@/components/Toaster'
import { COMPETITIE_REEKSEN } from '@/lib/reeksen'
import { VERVOER, type SrProfiel } from '@/lib/scheidsrechter-planning'
import { afstandKm } from '@/lib/sr-beschikbaarheid'
import { Paneel } from './Paneel'
import type { SrClub, SrPersoon, SrWedstrijd } from './typen'
import { VERVOER_INFO, VervoerIcoon } from './Vervoer'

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
        <input className="srp-zoek" type="search" placeholder="Zoek op naam of plaats" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />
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
                    {[f.plaats || (f.vervoer ? VERVOER_INFO[f.vervoer].label : null), p.clubNaam && `lid van ${p.clubNaam}`, `${aantal.get(p.id) ?? 0} gepland`, !p.heeftLogin && 'geen login'].filter(Boolean).join(' · ')}
                  </span>
                  {f.beperkt && <span className="srp-merk">Enkel in: {namen(f.terreinen)}</span>}
                  {f.nietClubs.length > 0 && <span className="srp-merk nee">Niet bij: {namen(f.nietClubs)}</span>}
                  {f.reeksen.length > 0 && <span className="srp-merk">Reeksen: {f.reeksen.join(', ')}</span>}
                  {f.maxPerDag != null && <span className="srp-merk">Max. {f.maxPerDag} per dag</span>}
                  {f.notitie && <span className="srp-persoon-nota">{f.notitie}</span>}
                </button>
              </li>
            )
          })}
          {zichtbaar.length === 0 && <li className="empty">Niemand gevonden.</li>}
        </ul>
        {gekozen && (
          <Paneel key={gekozen.id} titel={gekozen.naam} sub={gekozen.clubNaam ? `Lid van ${gekozen.clubNaam}, fluit daar nooit` : undefined} onSluit={() => setOpen(null)}>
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
  const [straal, setStraal] = useState(persoon.profiel.vervoer === 'openbaar' ? 25 : 10)
  const [bezig, setBezig] = useState(false)
  const zet = (d: Partial<SrProfiel>) => setF((s) => ({ ...s, ...d }))

  const afstanden = useMemo(() => new Map(clubs.map((c) => [c.id, afstandKm({ lat: f.lat, lng: f.lng }, c)])), [clubs, f.lat, f.lng])
  const opAfstand = useMemo(
    () => [...clubs].sort((a, b) => (afstanden.get(a.id) ?? 9999) - (afstanden.get(b.id) ?? 9999) || a.naam.localeCompare(b.naam)),
    [clubs, afstanden],
  )
  const binnen = clubs.filter((c) => (afstanden.get(c.id) ?? Infinity) <= straal).map((c) => c.id)
  const plaatsen = useMemo(() => [...new Set(clubs.map((c) => c.plaats).filter(Boolean))].sort(), [clubs])

  // Plaats ingevuld: opzoeken waar dat ligt, zodat de terreinen op afstand staan.
  const zoekPlaats = async () => {
    const plaats = f.plaats.trim()
    if (!plaats || f.lat != null) return
    const club = clubs.find((c) => c.plaats.toLowerCase() === plaats.toLowerCase() && c.lat != null && c.lng != null)
    if (club) return zet({ lat: club.lat, lng: club.lng })
    try {
      const res = await fetch(`/api/federatie/sr-profiel?plaats=${encodeURIComponent(plaats)}`, { credentials: 'include' })
      const d = (await res.json()) as { lat?: number | null; lng?: number | null }
      if (d.lat == null || d.lng == null) return toast('info', `“${plaats}” niet gevonden: geen afstanden, je kan de terreinen wel zelf kiezen.`)
      setF((s) => (s.plaats.trim() === plaats ? { ...s, lat: d.lat!, lng: d.lng! } : s))
    } catch {
      toast('info', 'Afstanden konden niet berekend worden.')
    }
  }

  const bewaar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (f.beperkt && !f.terreinen.length) return toast('error', 'Kies minstens één terrein, of zet het op "Overal".')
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
      toast('success', `Afspraken met ${persoon.naam} bewaard.`)
      onBewaard(d.profiel)
    } catch {
      toast('error', 'Geen verbinding. Nog niet bewaard.')
    } finally {
      setBezig(false)
    }
  }

  const km = (id: number) => {
    const d = afstanden.get(id)
    return d == null ? null : <small>{Math.round(d)} km</small>
  }

  return (
    <form className="srp-form" onSubmit={bewaar}>
      <fieldset>
        <legend>Hoe komt {persoon.naam.split(' ')[0]}?</legend>
        <div className="srp-keuze vier">
          {VERVOER.map((v) => {
            const { Icoon, label } = VERVOER_INFO[v]
            return (
              <button key={v} type="button" aria-pressed={f.vervoer === v} className={f.vervoer === v ? 'aan' : ''} onClick={() => zet({ vervoer: f.vervoer === v ? null : v })}>
                <Icoon size={20} aria-hidden /> {label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <label className="srp-veld">
        Vertrekt vanuit
        <input
          list="srp-plaatsen"
          value={f.plaats}
          placeholder="Gemeente, bv. Snellegem"
          maxLength={80}
          onChange={(e) => zet({ plaats: e.target.value, lat: null, lng: null })}
          onBlur={zoekPlaats}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void zoekPlaats()
            }
          }}
        />
        <datalist id="srp-plaatsen">
          {plaatsen.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </label>

      <fieldset>
        <legend>Waar mag je hem of haar zetten?</legend>
        <div className="srp-keuze twee">
          <button type="button" aria-pressed={!f.beperkt} className={!f.beperkt ? 'aan' : ''} onClick={() => zet({ beperkt: false })}>
            Overal
          </button>
          <button type="button" aria-pressed={f.beperkt} className={f.beperkt ? 'aan' : ''} onClick={() => zet({ beperkt: true })}>
            Enkel bij bepaalde clubs
          </button>
        </div>
        {f.beperkt && (
          <>
            {f.lat != null && (
              <div className="srp-straal">
                <label>
                  Binnen <strong>{straal} km</strong>
                  <input type="range" min={2} max={60} step={1} value={straal} onChange={(e) => setStraal(Number(e.target.value))} />
                </label>
                <button type="button" className="srp-knop" onClick={() => zet({ terreinen: binnen })}>
                  Kies deze {binnen.length}
                </button>
              </div>
            )}
            <p className="srp-hint">
              {f.terreinen.length} gekozen. Het gaat om het terrein van de thuisclub.
              {f.lat != null ? ' Afstanden zijn in vogelvlucht, van centrum tot centrum.' : ' Vul een vertrekplaats in om de afstanden te zien.'}
            </p>
            <div className="srp-chips">
              {opAfstand.map((c) => (
                <button key={c.id} type="button" aria-pressed={f.terreinen.includes(c.id)} className={f.terreinen.includes(c.id) ? 'aan' : ''} onClick={() => zet({ terreinen: wissel(f.terreinen, c.id) })}>
                  {c.naam} {km(c.id)}
                </button>
              ))}
            </div>
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Hoeveel wedstrijden per dag?</legend>
        <div className="srp-keuze vier">
          {[1, 2, 3, null].map((n) => (
            <button key={String(n)} type="button" aria-pressed={f.maxPerDag === n} className={f.maxPerDag === n ? 'aan' : ''} onClick={() => zet({ maxPerDag: n })}>
              {n == null ? 'Geen limiet' : n === 1 ? '1' : `max. ${n}`}
            </button>
          ))}
        </div>
      </fieldset>

      <details className="srp-meer" open={f.nietClubs.length > 0 || undefined}>
        <summary>Fluit deze clubs niet {f.nietClubs.length > 0 && `(${f.nietClubs.length})`}</summary>
        <p className="srp-hint">Thuis en uit, bv. omdat zoon of dochter er speelt.</p>
        <div className="srp-chips nee">
          {clubs.map((c) => (
            <button key={c.id} type="button" aria-pressed={f.nietClubs.includes(c.id)} className={f.nietClubs.includes(c.id) ? 'aan' : ''} onClick={() => zet({ nietClubs: wissel(f.nietClubs, c.id) })}>
              {c.naam}
            </button>
          ))}
        </div>
      </details>

      <details className="srp-meer" open={f.reeksen.length > 0 || undefined}>
        <summary>Enkel bepaalde reeksen {f.reeksen.length > 0 && `(${f.reeksen.length})`}</summary>
        <p className="srp-hint">Niets gekozen = alle reeksen.</p>
        <div className="srp-chips">
          {COMPETITIE_REEKSEN.map((r) => (
            <button key={r.value} type="button" aria-pressed={f.reeksen.includes(r.value)} className={f.reeksen.includes(r.value) ? 'aan' : ''} onClick={() => zet({ reeksen: wissel(f.reeksen, r.value) })}>
              {r.label}
            </button>
          ))}
        </div>
      </details>

      <label className="srp-veld">
        Notitie, enkel voor jou en de federatie
        <textarea rows={3} maxLength={1000} value={f.notitie} onChange={(e) => zet({ notitie: e.target.value })} placeholder="Bv. liefst niet twee weekends na elkaar" />
      </label>

      <div className="srp-form-voet">
        <button type="submit" className="srp-knop primair" disabled={bezig}>
          {bezig ? 'Bewaren…' : 'Afspraken bewaren'}
        </button>
      </div>
    </form>
  )
}
