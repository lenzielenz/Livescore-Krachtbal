'use client'

import { Lock, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import type { Feedback, FeedbackSpeler } from '@/lib/feedback'

export function FeedbackGeven({ spelers, feedback, staf }: { spelers: FeedbackSpeler[]; feedback: Feedback[]; staf: boolean }) {
  const [bezig, doe] = useActie('/api/feedback')
  const ploegen = [...new Map(spelers.map((s) => [s.teamId, s.ploeg])).entries()]
  const [ploeg, setPloeg] = useState(ploegen[0]![0])
  const [wie, setWie] = useState<number | null>(null)
  const [soort, setSoort] = useState<'top' | 'werkpunt'>('top')
  const [tekst, setTekst] = useState('')
  const speler = spelers.find((s) => s.id === wie)
  const aantal = (id: number) => feedback.filter((f) => f.playerId === id).length
  const lijst = feedback.filter((f) => (speler ? f.playerId === speler.id : spelers.some((s) => s.teamId === ploeg && s.id === f.playerId)))

  return (
    <div className="fb">
      {ploegen.length > 1 && (
        <div className="fb-chips rij" role="group" aria-label="Ploeg">
          {ploegen.map(([id, n]) => <button key={id} type="button" aria-pressed={ploeg === id} onClick={() => { setPloeg(id); setWie(null) }}>{n}</button>)}
        </div>
      )}
      <div className="fb-chips" role="group" aria-label="Speler">
        {spelers.filter((s) => s.teamId === ploeg).map((s) => (
          <button key={s.id} type="button" aria-pressed={wie === s.id} onClick={() => setWie(wie === s.id ? null : s.id)}>{s.naam}{aantal(s.id) > 0 && <small>{aantal(s.id)}</small>}</button>
        ))}
      </div>
      {speler && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void doe({ actie: 'geef', playerId: speler.id, soort, tekst }, 'Verstuurd').then((ok) => ok && setTekst(''))
          }}
        >
          <div className="fb-soort" role="group" aria-label="Soort">
            <button type="button" className="top" aria-pressed={soort === 'top'} onClick={() => setSoort('top')}><Ic>👍</Ic> Top</button>
            <button type="button" className="werkpunt" aria-pressed={soort === 'werkpunt'} onClick={() => setSoort('werkpunt')}><Ic>🎯</Ic> Tip</button>
          </div>
          <textarea aria-label={`Feedback voor ${speler.naam}`} placeholder={`Voor ${speler.naam}`} rows={3} maxLength={500} required value={tekst} onChange={(e) => setTekst(e.target.value)} />
          <div className="fb-onder">
            <small><Lock size={14} aria-hidden /> Speler, ouders en staf zien dit</small>
            <button className="fb-stuur" disabled={bezig || !tekst.trim()}><Send size={18} aria-hidden /> Stuur</button>
          </div>
        </form>
      )}
      <ul>
        {lijst.map((f) => (
          <li key={f.id} className={f.soort}>
            <span aria-hidden><Ic>{f.soort === 'top' ? '👍' : '🎯'}</Ic></span>
            <div><p>{f.tekst}</p><small>{f.speler} · {f.door} · {formatDateBE(f.op, { day: 'numeric', month: 'short' })}</small></div>
            {(f.mijn || staf) && <button type="button" aria-label="Wis" disabled={bezig} onClick={() => doe({ actie: 'wis', id: f.id }, 'Gewist')}><Trash2 size={17} aria-hidden /></button>}
          </li>
        ))}
      </ul>
    </div>
  )
}
