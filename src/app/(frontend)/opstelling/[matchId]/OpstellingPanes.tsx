'use client'

import { Check, Circle, Play } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useState } from 'react'

import type { Stand } from '@/lib/opstelling'
import { OpstellingEditor } from './OpstellingEditor'

export type KantInfo = { kant: 'home' | 'away'; naam: string }

/** De opstelling van je ploeg (of van beide, voor wie dat mag), en wat er nog ontbreekt om te starten. */
export function OpstellingPanes({ matchId, kanten, thuis, uit }: { matchId: number; kanten: KantInfo[]; thuis: string; uit: string }) {
  const [kant, setKant] = useState(kanten[0]!.kant)
  const [stand, setStand] = useState<Stand | null>(null)
  const onStand = useCallback((s: Stand) => setStand(s), [])
  const stap = (goed: boolean, label: string) => (
    <span className={goed ? 'ja' : ''}>
      {goed ? <Check size={16} aria-hidden /> : <Circle size={13} aria-hidden />}
      {label}
      <span className="op-sr">{goed ? ' is klaar' : ' nog niet klaar'}</span>
    </span>
  )
  return (
    <>
      {kanten.length > 1 && (
        <div className="doc-chips op-kanten" role="group" aria-label="Ploeg">
          {kanten.map((k) => (
            <button key={k.kant} type="button" aria-pressed={kant === k.kant} onClick={() => setKant(k.kant)}>
              {k.naam}
            </button>
          ))}
        </div>
      )}
      <OpstellingEditor key={kant} matchId={matchId} kant={kant} onStand={onStand} />
      {stand && stand.status !== 'finished' && (
        <div className="op-start">
          {!stand.supporters && (
            <div>
              {stap(stand.home, thuis)}
              {stap(stand.away, uit)}
              {stap(stand.scheidsrechter, 'Scheidsrechter')}
            </div>
          )}
          {stand.klaar && stand.magStarten && (
            <Link href={`/scorekeeper/${matchId}`} className="op-groot">
              <Play size={21} aria-hidden />
              {stand.status === 'live' ? 'Naar de wedstrijd' : 'Start de wedstrijd'}
            </Link>
          )}
        </div>
      )}
    </>
  )
}
