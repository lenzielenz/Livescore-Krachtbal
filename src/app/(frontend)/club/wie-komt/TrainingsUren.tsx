'use client'

import { Dumbbell, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import type { Uren } from '@/lib/training-komt'

const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag']
const VOLGORDE = [1, 2, 3, 4, 5, 6, 0]

export function TrainingsUren({ ploegen, uren }: { ploegen: { id: number; naam: string }[]; uren: Uren[] }) {
  const [bezig, doe] = useActie('/api/trainingsuren')
  const [dag, setDag] = useState('3')
  const [weg, setWeg] = useState<number | null>(null)
  const naam = new Map(ploegen.map((p) => [p.id, p.naam]))
  return (
    <details className="wk-uren">
      <summary><Dumbbell size={18} aria-hidden /> Trainingsuren <span>{uren.length || ''}</span></summary>
      <ul>
        {[...uren].sort((a, b) => VOLGORDE.indexOf(a.weekdag ?? 0) - VOLGORDE.indexOf(b.weekdag ?? 0) || a.uur.localeCompare(b.uur)).map((u) => (
          <li key={u.id}>
            <span><b>{u.datum ? formatDateBE(`${u.datum}T12:00:00Z`) : DAGEN[u.weekdag!]} {u.uur}</b><small>{[naam.get(u.teamId), u.plaats].filter(Boolean).join(' · ')}</small></span>
            <button type="button" className={weg === u.id ? 'zeker' : ''} aria-label={`Schrap ${u.datum ?? DAGEN[u.weekdag!]} ${u.uur}`} disabled={bezig} onClick={() => (weg === u.id ? void doe({ actie: 'weg', id: u.id }) : setWeg(u.id))}>
              {weg === u.id ? 'Schrap' : <Trash2 size={18} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void doe({ actie: 'nieuw', teamId: f.get('teamId'), ...(dag === 'los' ? { datum: f.get('datum') } : { weekdag: Number(dag) }), uur: f.get('uur'), plaats: f.get('plaats') }, 'Toegevoegd')
        }}
      >
        <select name="teamId" aria-label="Ploeg">{ploegen.map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}</select>
        <select aria-label="Dag" value={dag} onChange={(e) => setDag(e.target.value)}>
          {VOLGORDE.map((d) => <option key={d} value={d}>elke {DAGEN[d]}</option>)}
          <option value="los">één keer</option>
        </select>
        {dag === 'los' && <input type="date" name="datum" aria-label="Datum" required />}
        <input type="time" name="uur" aria-label="Uur" defaultValue="18:00" required />
        <input name="plaats" aria-label="Plaats" placeholder="Plaats" maxLength={80} />
        <button disabled={bezig}><Plus size={18} aria-hidden /> Voeg toe</button>
      </form>
    </details>
  )
}
