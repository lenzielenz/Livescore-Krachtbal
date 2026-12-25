'use client'

import { CarFront, Check, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'

import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import type { Samen as SamenData } from '@/lib/samen'
import { useActie } from './use-actie'
import './samen.css'

const VOORSTEL = ['Kantine', 'Tafel', 'Truitjes', 'Fruit']

/** Vervoer en taken van één wedstrijd. `kop`: met datum en ploegen erboven (op de startpagina). */
export function Samen({ s, kop = false }: { s: SamenData; kop?: boolean }) {
  const [bezig, stuur] = useActie('/api/samen')
  const [open, setOpen] = useState<'rit' | 'taak' | null>(null)
  const [plaatsen, setPlaatsen] = useState(3)
  const [vertrek, setVertrek] = useState('')
  const [wat, setWat] = useState('')
  const [aantal, setAantal] = useState(1)
  const doe = async (b: object) => {
    if (await stuur({ matchId: s.matchId, teamId: s.teamId, ...b })) setOpen(null)
  }
  const mijn = s.ritten.find((r) => r.mijn)
  const vorm = (
    <button type="button" className="sm-dicht" aria-label="Sluiten" onClick={() => setOpen(null)}><X size={18} aria-hidden /></button>
  )

  return (
    <div className="sm" aria-busy={bezig}>
      {kop && (
        <p className="sm-kop">
          {formatDateBE(s.aftrap, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTimeBE(s.aftrap)}
          <strong>{s.wat}</strong>
        </p>
      )}
      {s.isUit && (
        <ul>
          {s.ritten.map((r) => {
            const vol = r.spelers.length >= r.plaatsen
            return (
              <li key={r.id}>
                <CarFront size={20} aria-hidden className={vol ? 'vol' : ''} />
                <span className="sm-wat">
                  <b>{r.mijn ? 'Jij' : r.wie}</b> <em>{r.spelers.length}/{r.plaatsen}</em>
                  {(r.vertrek || r.spelers.length > 0) && <small>{[r.vertrek, r.spelers.map((x) => x.naam).join(', ')].filter(Boolean).join(' · ')}</small>}
                </span>
                {s.eigen.map((e) => {
                  const mee = r.spelers.some((x) => x.id === e.id)
                  if (!mee && vol) return null
                  const naam = s.eigen.length > 1 ? e.naam : 'Mee'
                  return (
                    <button key={e.id} type="button" className="sm-chip" aria-pressed={mee} disabled={bezig} aria-label={`${e.naam} rijdt mee met ${r.wie}`} onClick={() => doe(mee ? { actie: 'uitstappen', playerId: e.id } : { actie: 'mee', ritId: r.id, playerId: e.id })}>
                      {mee ? <Check size={15} strokeWidth={3} aria-hidden /> : <Plus size={15} strokeWidth={3} aria-hidden />} {naam}
                    </button>
                  )
                })}
                {r.mijn && <button type="button" className="sm-weg" aria-label="Mijn rit schrappen" disabled={bezig} onClick={() => doe({ actie: 'ritweg' })}><Trash2 size={18} aria-hidden /></button>}
              </li>
            )
          })}
        </ul>
      )}
      {s.taken.length > 0 && (
        <ul>
          {s.taken.map((t) => (
            <li key={t.id}>
              <span className="sm-wat">
                <b>{t.wat}</b> <em className={t.wie.length >= t.aantal ? 'klaar' : ''}>{t.wie.length}/{t.aantal}</em>
                {t.wie.length > 0 && <small>{t.wie.join(', ')}</small>}
              </span>
              {(t.mijn || t.wie.length < t.aantal) && (
                <button type="button" className="sm-chip" aria-pressed={t.mijn} aria-label={`Ik doe: ${t.wat}`} disabled={bezig} onClick={() => doe({ actie: t.mijn ? 'laat' : 'neem', taakId: t.id })}>
                  {t.mijn ? <Check size={15} strokeWidth={3} aria-hidden /> : <Plus size={15} strokeWidth={3} aria-hidden />} Ik
                </button>
              )}
              {s.leidt && !kop && <button type="button" className="sm-weg" aria-label={`Taak ${t.wat} schrappen`} disabled={bezig} onClick={() => doe({ actie: 'taakweg', taakId: t.id })}><Trash2 size={18} aria-hidden /></button>}
            </li>
          ))}
        </ul>
      )}
      {open === 'rit' ? (
        <form className="sm-form" onSubmit={(e) => { e.preventDefault(); void doe({ actie: 'rit', plaatsen, vertrek }) }}>
          <select aria-label="Vrije plaatsen" value={plaatsen} onChange={(e) => setPlaatsen(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'plaats' : 'plaatsen'}</option>)}
          </select>
          <input aria-label="Vertrek" placeholder="13u aan de kerk" maxLength={80} value={vertrek} onChange={(e) => setVertrek(e.target.value)} />
          <button className="sm-chip vol" disabled={bezig}>Ik rijd</button>
          {vorm}
        </form>
      ) : open === 'taak' ? (
        <form className="sm-form" onSubmit={(e) => { e.preventDefault(); void doe({ actie: 'taak', wat, aantal }).then(() => setWat('')) }}>
          <input aria-label="Taak" placeholder="Taak" list="sm-taken" required maxLength={60} value={wat} onChange={(e) => setWat(e.target.value)} />
          <datalist id="sm-taken">{VOORSTEL.map((v) => <option key={v} value={v} />)}</datalist>
          <select aria-label="Hoeveel mensen" value={aantal} onChange={(e) => setAantal(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}×</option>)}
          </select>
          <button className="sm-chip vol" disabled={bezig}>Zet klaar</button>
          {vorm}
        </form>
      ) : (
        <div className="sm-knoppen">
          {s.isUit && !mijn && <button type="button" className="sm-chip" onClick={() => setOpen('rit')}><CarFront size={16} aria-hidden /> Ik rijd</button>}
          {s.leidt && !kop && <button type="button" className="sm-chip" onClick={() => setOpen('taak')}><Plus size={16} aria-hidden /> Taak</button>}
        </div>
      )}
    </div>
  )
}
