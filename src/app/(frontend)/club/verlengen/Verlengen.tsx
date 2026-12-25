'use client'

import { BellRing, Check, HandHelping, Phone, Send, X } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import { HELPT, type Helpt } from '@/lib/helpen'
import type { ClubBeeld } from '@/lib/verlengen'

type Filter = 'ja' | 'nee' | 'open'
const FILTERS: [Filter, string][] = [['ja', 'Blijven'], ['nee', 'Stoppen'], ['open', 'Nog niets']]

export function Verlengen({ beeld, seizoenen, ploegen }: { beeld: ClubBeeld; seizoenen: string[]; ploegen: Record<number, string> }) {
  const [bezig, doe] = useActie('/api/verlengen')
  const { vraag, leden } = beeld
  const tel = (f: Filter) => leden.filter((l) => (l.antwoord ?? 'open') === f).length
  const [filter, setFilter] = useState<Filter>('open')
  const [helpt, setHelpt] = useState<Helpt | null>(null)
  const [wijzig, setWijzig] = useState(false)
  const start = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (await doe({ actie: 'vraag', seizoen: f.get('seizoen'), tegen: f.get('tegen') }, 'De vraag staat open')) setWijzig(false)
  }
  const lijst = leden.filter((l) => (l.antwoord ?? 'open') === filter)
  const helpers = leden.filter((l) => l.helpt.length)
  const getoond = helpt ? helpers.filter((l) => l.helpt.includes(helpt)) : helpers

  return (
    <div className="lg">
      {(!vraag || wijzig) && (
        <form className="vl-start" onSubmit={start}>
          <label>Seizoen
            <select name="seizoen" defaultValue={vraag?.seizoen ?? seizoenen[1]}>
              {seizoenen.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label>Antwoord vóór<input name="tegen" type="date" required defaultValue={vraag?.tegen} /></label>
          <button className="lg-knop hoofd" disabled={bezig}><Send size={18} aria-hidden /> {vraag ? 'Bewaar' : 'Vraag alle leden'}</button>
          {vraag && <button type="button" className="lg-knop nee" disabled={bezig} onClick={() => void doe({ actie: 'stop' }, 'Gestopt').then((ok) => ok && setWijzig(false))}>Stop</button>}
        </form>
      )}
      {vraag && (
        <>
          <div className="vl-tel" role="group" aria-label="Antwoorden">
            {FILTERS.map(([f, naam]) => (
              <button key={f} type="button" className={f} aria-pressed={filter === f} onClick={() => setFilter(f)}><b>{tel(f)}</b>{naam}</button>
            ))}
          </div>
          <div className="lg-acties">
            <button type="button" className="lg-knop" disabled={bezig || !tel('open')} onClick={() => void doe({ actie: 'herinner' }, 'Herinnering verstuurd')}><BellRing size={18} aria-hidden /> Herinner</button>
            <button type="button" className="lg-knop" onClick={() => setWijzig((w) => !w)}>vóór {formatDateBE(`${vraag.tegen}T12:00:00Z`, { day: 'numeric', month: 'short' })}</button>
          </div>
          <ul className="vl-lijst">
            {lijst.map((l) => (
              <li key={l.id}>
                <span><strong>{l.naam}</strong><small>{l.ploeg != null ? ploegen[l.ploeg] : ''}</small></span>
                {/* Voor wie belt of het aan de bar zegt. */}
                <button type="button" className="ja" aria-label={`${l.naam} blijft`} aria-pressed={l.antwoord === 'ja'} disabled={bezig} onClick={() => void doe({ playerId: l.id, antwoord: 'ja' })}><Check size={20} strokeWidth={3} aria-hidden /></button>
                <button type="button" className="nee" aria-label={`${l.naam} stopt`} aria-pressed={l.antwoord === 'nee'} disabled={bezig} onClick={() => void doe({ playerId: l.id, antwoord: 'nee' })}><X size={20} strokeWidth={3} aria-hidden /></button>
              </li>
            ))}
            {!lijst.length && <li className="leeg">Niemand</li>}
          </ul>
        </>
      )}
      {helpers.length > 0 && (
        <section className="vl-help">
          <h2><HandHelping size={19} aria-hidden /> Wie wil helpen</h2>
          <div className="lg-filters">
            {(Object.keys(HELPT) as Helpt[]).map((h) => {
              const n = helpers.filter((l) => l.helpt.includes(h)).length
              return n ? <button key={h} type="button" aria-pressed={helpt === h} onClick={() => setHelpt(helpt === h ? null : h)}>{HELPT[h]} {n}</button> : null
            })}
          </div>
          <ul className="vl-lijst">
            {getoond.map((l) => (
              <li key={l.id}>
                <span><strong>{l.naam}</strong><small>{l.helpt.map((h) => HELPT[h]).join(', ')}{l.nota && ` · ${l.nota}`}</small></span>
                {l.telefoon && <a href={`tel:${l.telefoon.replace(/[^\d+]/g, '')}`} aria-label={`Bel ${l.naam}`}><Phone size={19} aria-hidden /></a>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
