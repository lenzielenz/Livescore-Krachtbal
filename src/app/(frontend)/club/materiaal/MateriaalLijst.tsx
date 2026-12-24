'use client'

import { Plus, Trash2, Undo2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import type { Materiaal } from '@/lib/materiaal'

type Speler = { id: number; naam: string }

export function MateriaalLijst({ lijst, spelers }: { lijst: Materiaal[]; spelers: Speler[] }) {
  const [bezig, doe] = useActie('/api/materiaal')
  const nieuw = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    void doe({ actie: 'bewaar', naam: f.get('naam'), aantal: Number(f.get('aantal')) }, 'Toegevoegd').then((ok) => ok && form.reset())
  }
  return (
    <div className="mt">
      <form className="mt-nieuw" onSubmit={nieuw}>
        <input name="naam" aria-label="Naam" placeholder="Ballen, truitjes…" required maxLength={80} />
        <input name="aantal" aria-label="Aantal" type="number" inputMode="numeric" min={1} max={9999} defaultValue={1} required />
        <button disabled={bezig} aria-label="Voeg toe"><Plus size={20} strokeWidth={3} aria-hidden /></button>
      </form>
      {!lijst.length && <p className="empty">Nog niets.</p>}
      <div className="mt-lijst">{lijst.map((m) => <Kaart key={m.id} m={m} spelers={spelers} bezig={bezig} doe={doe} />)}</div>
    </div>
  )
}

function Kaart({ m, spelers, bezig, doe }: { m: Materiaal; spelers: Speler[]; bezig: boolean; doe: (b: object, klaar?: string) => Promise<boolean> }) {
  const [wie, setWie] = useState('')
  const [weg, setWeg] = useState(false)
  const vrij = m.aantal - m.uit.reduce((t, u) => t + u.aantal, 0)
  return (
    <details className="mt-kaart">
      <summary><strong>{m.naam}</strong><span><b className={vrij ? '' : 'op'}>{vrij}</b>/{m.aantal}</span></summary>
      <ul>
        {m.uit.map((u) => (
          <li key={u.playerId}>
            <span>{u.naam}{u.aantal > 1 && ` ×${u.aantal}`}<small>{formatDateBE(`${u.sinds}T12:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>
            <button type="button" className="mt-knop" disabled={bezig} aria-label={`${u.naam} bracht ${m.naam} terug`} onClick={() => doe({ actie: 'terug', id: m.id, playerId: u.playerId, aantal: u.aantal }, 'Terug')}><Undo2 size={16} aria-hidden /> Terug</button>
          </li>
        ))}
      </ul>
      <div className="mt-onder">
        {vrij > 0 && (
          <>
            <select aria-label={`${m.naam} meegeven aan`} value={wie} onChange={(e) => setWie(e.target.value)}>
              <option value="">Geef mee aan…</option>
              {spelers.map((s) => <option key={s.id} value={s.id}>{s.naam}</option>)}
            </select>
            <button type="button" className="mt-knop hoofd" disabled={bezig || !wie} onClick={() => doe({ actie: 'leen', id: m.id, playerId: Number(wie), aantal: 1 }, 'Meegegeven').then((ok) => ok && setWie(''))}>Geef</button>
          </>
        )}
      </div>
      <form
        className="mt-onder"
        key={`${m.naam}|${m.aantal}`}
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void doe({ actie: 'bewaar', id: m.id, naam: f.get('naam'), aantal: Number(f.get('aantal')) }, 'Bewaard')
        }}
      >
        <input name="naam" aria-label="Naam" defaultValue={m.naam} required maxLength={80} />
        <input name="aantal" aria-label="Aantal" type="number" min={1} max={9999} defaultValue={m.aantal} required />
        <button className="mt-knop" disabled={bezig}>Bewaar</button>
        {!m.uit.length && <button type="button" className={`mt-knop${weg ? ' nee' : ''}`} aria-label={`${m.naam} wissen`} disabled={bezig} onClick={() => (weg ? void doe({ actie: 'weg', id: m.id }, 'Gewist') : setWeg(true))}>{weg ? 'Wis' : <Trash2 size={17} aria-hidden />}</button>}
      </form>
    </details>
  )
}
