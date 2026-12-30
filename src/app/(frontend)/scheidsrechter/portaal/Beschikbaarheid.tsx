'use client'

import { Check, ChevronRight, CopyCheck, MessageSquareText, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { toast } from '@/components/Toaster'
import { VERVOER_INFO } from '@/components/Vervoer'
import { formatDateBE } from '@/lib/datetime'
import type { Vervoer } from '@/lib/scheidsrechter-planning'
import {
  BLOKKEN,
  blokUren,
  dagSleutel,
  weekendLabel,
  type Antwoord,
  type Blok,
  type DagAntwoord,
  type SpeelDag,
  type SpeelWeekend,
} from '@/lib/sr-beschikbaarheid'

export type BeschikbaarProps = {
  officialId: number
  weekends: SpeelWeekend[]
  /** Aantal wedstrijden per `dag|blok`. */
  aantal: Record<string, number>
  mijn: { matchId: number; dag: string; blok: Blok; tekst: string }[]
  begin: Record<string, DagAntwoord | undefined>
  opmerkingen: Record<string, string | undefined>
  afspraken: { vervoer: Vervoer | null; plaats: string; terreinen: string[] | null; maxKm: number | null; maxPerDag: number | null }
}

type Dagen = { dag: string; antwoord?: DagAntwoord; opmerking?: string }[]

const volgende = (a: Antwoord | null | undefined): Antwoord | null => (a == null ? 'ja' : a === 'ja' ? 'nee' : null)

// De scheidsrechter geeft door wanneer hij kan. Eén tik = kan, nog een tik = kan niet, nog een tik = leeg.
// Alles wordt meteen bewaard: geen "bevestigen" per weekend zoals vroeger.
export function Beschikbaarheid({ officialId, weekends, aantal, mijn, begin, opmerkingen, afspraken }: BeschikbaarProps) {
  const [stand, setStand] = useState(begin)
  const [nota, setNota] = useState(opmerkingen)
  const [enkelOpen, setEnkelOpen] = useState(false)
  const [notaOpen, setNotaOpen] = useState<string | null>(null)
  const [status, setStatus] = useState<'rust' | 'bezig' | 'bewaard' | 'fout'>('rust')
  // Wat nog naar de server moet, per dag samengevoegd; één aanvraag tegelijk, zodat snelle tikken
  // elkaar nooit inhalen.
  const wacht = useRef(new Map<string, Record<string, unknown>>())
  const loopt = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const antwoord = (dag: string, blok: Blok) => stand[dagSleutel(officialId, dag)]?.[blok] ?? null
  const isKlaar = (w: SpeelWeekend) => w.dagen.every((d) => d.blokken.every((b) => antwoord(d.dag, b) != null))
  const klaar = weekends.filter(isKlaar).length

  const verstuur = async () => {
    if (loopt.current || wacht.current.size === 0) return
    loopt.current = true
    const pakket = [...wacht.current.entries()].slice(0, 100)
    for (const [dag] of pakket) wacht.current.delete(dag)
    let gelukt = false
    try {
      const res = await fetch('/api/scheidsrechter/beschikbaarheid', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        keepalive: true,
        body: JSON.stringify({ officialId, dagen: pakket.map(([dag, v]) => ({ dag, ...v })) }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string; botsingen?: { tekst: string }[] }
      if (!res.ok) throw new Error(d.error ?? 'Bewaren mislukt.')
      gelukt = true
      if (d.botsingen?.length) toast('info', `Je was al aangeduid voor ${d.botsingen[0].tekst}. De verantwoordelijke is verwittigd.`)
    } catch (err) {
      // Terug in de wachtrij; wat intussen opnieuw getikt werd, gaat voor.
      for (const [dag, v] of pakket) wacht.current.set(dag, { ...v, ...wacht.current.get(dag) })
      toast('error', err instanceof TypeError ? 'Geen verbinding. Nog niet bewaard.' : (err as Error).message)
    } finally {
      loopt.current = false
    }
    if (!gelukt) setStatus('fout')
    else if (wacht.current.size) void verstuur()
    else setStatus('bewaard')
  }

  const inWacht = (dagen: Dagen) => {
    for (const d of dagen) {
      wacht.current.set(d.dag, { ...wacht.current.get(d.dag), ...d.antwoord, ...(d.opmerking !== undefined ? { opmerking: d.opmerking } : {}) })
    }
    setStatus('bezig')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void verstuur(), 500)
  }

  // Tabblad dicht of weggenavigeerd binnen de halve seconde: toch nog versturen.
  const nu = useRef(verstuur)
  useEffect(() => {
    nu.current = verstuur
  })
  useEffect(() => {
    const weg = () => void nu.current()
    window.addEventListener('pagehide', weg)
    return () => {
      window.removeEventListener('pagehide', weg)
      weg()
    }
  }, [])

  const zet = (dagen: { dag: string; antwoord: DagAntwoord }[]) => {
    if (!dagen.length) return
    setStand((s) => {
      const n = { ...s }
      for (const d of dagen) {
        const k = dagSleutel(officialId, d.dag)
        n[k] = { ...n[k], ...d.antwoord }
      }
      return n
    })
    inWacht(dagen)
  }

  const vul = (dagen: SpeelDag[], a: Antwoord, enkelLeeg: boolean) =>
    zet(
      dagen
        .map((d) => ({
          dag: d.dag,
          antwoord: Object.fromEntries(d.blokken.filter((b) => !enkelLeeg || antwoord(d.dag, b) == null).map((b) => [b, a])) as DagAntwoord,
        }))
        .filter((d) => Object.keys(d.antwoord).length > 0),
    )

  // Zelfde zaterdag en zondag in elk later weekend, enkel waar nog niets staat.
  const neemOver = (bron: SpeelWeekend) => {
    const [za, zo] = [bron.zaterdag, bron.dagen.find((d) => d.dag > bron.zaterdag)?.dag]
    const uit: { dag: string; antwoord: DagAntwoord }[] = []
    let hoeveel = 0
    for (const w of weekends) {
      if (w.zaterdag <= bron.zaterdag) continue
      let geraakt = false
      for (const d of w.dagen) {
        const van = d.dag === w.zaterdag ? za : d.dag > w.zaterdag ? zo : null
        if (!van) continue
        const leeg = d.blokken.filter((b) => antwoord(d.dag, b) == null && antwoord(van, b) != null)
        if (!leeg.length) continue
        geraakt = true
        uit.push({ dag: d.dag, antwoord: Object.fromEntries(leeg.map((b) => [b, antwoord(van, b)])) as DagAntwoord })
      }
      if (geraakt) hoeveel += 1
    }
    zet(uit)
    toast(hoeveel ? 'success' : 'info', hoeveel ? `Overgenomen in ${hoeveel} ${hoeveel === 1 ? 'weekend' : 'weekends'}.` : 'De volgende weekends zijn al ingevuld.')
  }

  const zichtbaar = enkelOpen ? weekends.filter((w) => !isKlaar(w)) : weekends
  const { Icoon, label: vervoerTekst } = afspraken.vervoer ? VERVOER_INFO[afspraken.vervoer] : { Icoon: null, label: '' }
  const afspraakDelen = [
    afspraken.plaats || vervoerTekst,
    afspraken.maxKm ? `tot ${afspraken.maxKm} km` : afspraken.terreinen && `${afspraken.terreinen.length} ${afspraken.terreinen.length === 1 ? 'club' : 'clubs'}`,
    afspraken.maxPerDag && `max. ${afspraken.maxPerDag} per dag`,
  ].filter(Boolean)

  return (
    <section className="bk" aria-label="Mijn beschikbaarheid">
      <header className="bk-kop">
        <h2>Wanneer kan je?</h2>
        <div className="bk-voortgang">
          <strong>
            {klaar}/{weekends.length}
          </strong>
          <progress max={weekends.length} value={klaar} aria-label="Weekends ingevuld" />
        </div>
      </header>

      {afspraakDelen.length > 0 && (
        <Link href="/scheidsrechter/portaal?tab=profiel" className="bk-afspraak" title={afspraken.terreinen?.join(', ')}>
          {Icoon && <Icoon size={18} aria-hidden />}
          <span>{afspraakDelen.join(' · ')}</span>
          <ChevronRight size={18} aria-hidden />
        </Link>
      )}

      <div className="bk-balk">
        <button type="button" className={`bk-filter${enkelOpen ? ' aan' : ''}`} aria-pressed={enkelOpen} onClick={() => setEnkelOpen((v) => !v)}>
          Open ({weekends.length - klaar})
        </button>
        <span className={`bk-status ${status}`} role="status">
          <Ic>{status === 'bezig' ? 'Bewaren…' : status === 'bewaard' ? '✓ Bewaard' : ''}</Ic>
          {status === 'fout' && (
            <button type="button" onClick={() => { setStatus('bezig'); void verstuur() }}>
              Niet bewaard, probeer opnieuw
            </button>
          )}
        </span>
      </div>

      {zichtbaar.length === 0 && <p className="bk-leeg"><Ic>✓</Ic> Alles ingevuld</p>}

      <div className="bk-lijst">
        {zichtbaar.map((w) => {
          const vol = isKlaar(w)
          const eigen = mijn.filter((m) => w.dagen.some((d) => d.dag === m.dag))
          const notaDag = w.dagen.find((d) => d.dag === w.zaterdag)?.dag ?? w.dagen[0].dag
          const iets = w.dagen.some((d) => d.blokken.some((b) => antwoord(d.dag, b) != null))
          return (
            <article key={w.zaterdag} className={`bk-kaart${vol ? ' vol' : ''}`}>
              <div className="bk-kaart-kop">
                <h3>{weekendLabel(w.zaterdag)}</h3>
                {vol ? <Check size={18} className="bk-klaar" aria-label="ingevuld" /> : null}
              </div>
              {w.dagen.map((d) => (
                <div key={d.dag} className="bk-dag">
                  <span className="bk-dagnaam">{formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'short' })}</span>
                  <div className="bk-tegels">
                    {BLOKKEN.filter((b) => d.blokken.includes(b)).map((b) => {
                      const a = antwoord(d.dag, b)
                      const n = aantal[`${d.dag}|${b}`] ?? 0
                      return (
                        <button
                          key={b}
                          type="button"
                          className={`bk-tegel ${a ?? 'open'}${n ? '' : ' stil'}`}
                          aria-label={`${formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}, ${b}: ${a === 'ja' ? 'kan' : a === 'nee' ? 'kan niet' : 'nog niet ingevuld'}`}
                          onClick={() => zet([{ dag: d.dag, antwoord: { [b]: volgende(a) } }])}
                        >
                          <span className="bk-teken" aria-hidden>
                            {a === 'ja' ? <Check size={16} strokeWidth={3} /> : a === 'nee' ? <X size={16} strokeWidth={3} /> : null}
                          </span>
                          <span className="bk-blok">{b}</span>
                          <small>{blokUren(d.dag, b)}</small>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
              {eigen.map((m) => (
                <p key={m.matchId} className={`bk-eigen${antwoord(m.dag, m.blok) === 'nee' ? ' botst' : ''}`}>
                  {formatDateBE(`${m.dag}T12:00:00Z`, { weekday: 'short' })} {m.tekst}
                </p>
              ))}
              <div className="bk-snel">
                <button type="button" onClick={() => vul(w.dagen, 'ja', false)}>
                  <Check size={15} aria-hidden /> Alles
                </button>
                <button type="button" onClick={() => vul(w.dagen, 'nee', true)} disabled={vol}>
                  <X size={15} aria-hidden /> {iets ? 'Rest niet' : 'Niet'}
                </button>
                <button type="button" onClick={() => neemOver(w)} disabled={!iets} title="Zet hetzelfde in de volgende weekends die nog leeg zijn">
                  <CopyCheck size={15} aria-hidden /> Herhaal
                </button>
                <button type="button" aria-label="Opmerking" title="Opmerking" onClick={() => setNotaOpen(w.zaterdag)}>
                  <MessageSquareText size={16} aria-hidden />
                </button>
              </div>
              {(nota[dagSleutel(officialId, notaDag)] || notaOpen === w.zaterdag) && <input
                autoFocus={notaOpen === w.zaterdag}
                className="bk-nota"
                aria-label={`Opmerking voor ${weekendLabel(w.zaterdag)}`}
                placeholder="Bv. pas vanaf 10 u"
                maxLength={200}
                value={nota[dagSleutel(officialId, notaDag)] ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  setNota((s) => ({ ...s, [dagSleutel(officialId, notaDag)]: v }))
                  inWacht([{ dag: notaDag, opmerking: v }])
                }}
              />}
            </article>
          )
        })}
      </div>
    </section>
  )
}
