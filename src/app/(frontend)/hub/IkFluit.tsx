'use client'

import { Check } from 'lucide-react'
import Link from 'next/link'

import { bevestigTekst, useSrAntwoord } from '@/components/sr-antwoord'
import { dateStrBE, formatDateBE, formatTimeBE } from '@/lib/datetime'

type W = { id: number; wat: string; datum: string; akkoord: boolean }

/** Mijn wedstrijden als scheidsrechter, per dag: bevestigen kan hier meteen. De rest (kan niet, doorgeven, route) staat in het portaal. */
export function IkFluit({ lijst }: { lijst: W[] }) {
  const dagen = new Map<string, W[]>()
  for (const w of lijst) {
    const d = dateStrBE(new Date(w.datum))
    dagen.set(d, [...(dagen.get(d) ?? []), w])
  }
  // Drie dagen, en elke dag die nog op een antwoord wacht: die mag je hier niet missen.
  const toon = [...dagen].filter(([, ws], i) => i < 3 || ws.some((w) => !w.akkoord)).slice(0, 6)
  return (
    <>
      {toon.map(([dag, ws]) => (
        <Dag key={dag} ws={ws} />
      ))}
      {toon.length < dagen.size && (
        <Link href="/scheidsrechter/portaal" className="db-rij">
          Alle {lijst.length} wedstrijden
        </Link>
      )}
    </>
  )
}

function Dag({ ws }: { ws: W[] }) {
  const [bezig, antwoord] = useSrAntwoord()
  const open = ws.filter((w) => !w.akkoord)
  return (
    <div className="db-fluit" aria-busy={bezig}>
      <div>
        <h3>{formatDateBE(ws[0]!.datum, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {open.length > 0 ? (
          <button type="button" disabled={bezig} onClick={() => void antwoord(open.map((w) => w.id), 'akkoord')}>
            <Check size={17} strokeWidth={2.5} aria-hidden /> {bevestigTekst(open.length, ws.length, formatTimeBE(open[0]!.datum))}
          </button>
        ) : (
          <em>
            <Check size={15} strokeWidth={3} aria-hidden /> Bevestigd
          </em>
        )}
      </div>
      {ws.map((w) => (
        <Link key={w.id} href="/scheidsrechter/portaal">
          <time>{formatTimeBE(w.datum)}</time>
          <span>{w.wat}</span>
          {w.akkoord && open.length > 0 && <Check size={16} strokeWidth={3} aria-label="bevestigd" />}
        </Link>
      ))}
    </div>
  )
}
