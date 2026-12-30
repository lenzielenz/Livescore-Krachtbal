'use client'

import { Check, IdCard } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { bewaarNummer, Rugnummer } from '@/components/Rugnummer'
import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'

export type LijstSpeler = {
  id: number
  rugnummer: number | null
  naam: string
  /** Geboortedatum, om met het bewijs te vergelijken. Enkel voor de scheidsrechter. */
  geboren: string | null
  /** Toonde hij zijn paspoort of een ander bewijs van identiteit? */
  getoond: boolean
  /** Waarom deze speler intussen niet meer mag spelen, of null als alles in orde is. */
  blokkade: string | null
}

/**
 * Vóór de wedstrijd toont elke speler zijn identiteitsbewijs: één tik op zijn rij en het is bevestigd. Of hij volgens het
 * reglement mag spelen, keek het systeem al na; enkel wie intussen niet meer mag, staat hier in het rood.
 */
export function SpelersLijst({ matchId, side, titel, spelers, mag }: { matchId: string; side: 'home' | 'away'; titel: string; spelers: LijstSpeler[]; mag: boolean }) {
  const router = useRouter()
  const [nieuwNr, setNieuwNr] = useState<Record<number, number>>({})
  const [getoond, setGetoond] = useState(() => new Set(spelers.filter((s) => s.getoond).map((s) => s.id)))
  // De vink staat er meteen; bewaren gebeurt achter elkaar, zodat je zo snel mag tikken als je wil.
  const rij = useRef<Promise<unknown>>(Promise.resolve())
  const open = useRef(0)
  const zet = (ids: number[], ok: boolean, body: object) => {
    const vorige = getoond
    setGetoond((s) => new Set(ok ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))))
    navigator.vibrate?.(12)
    open.current++
    rij.current = rij.current.then(async () => {
      try {
        await post(`/api/matchsheet/${matchId}/referee`, { action: 'controle', side, ok, ...body })
      } catch (e) {
        setGetoond((s) => new Set([...s].filter((id) => !ids.includes(id)).concat(ids.filter((id) => vorige.has(id)))))
        toast('error', (e as Error).message)
      }
      // Pas na de laatste tik: "Nog te doen" en de vrijgave tellen mee.
      if (--open.current === 0) router.refresh()
    })
  }
  const klaar = spelers.length > 0 && spelers.every((s) => getoond.has(s.id))
  return (
    <section className="wb-card sl">
      <div className="sl-kop">
        <h2>{titel}</h2>
        {spelers.length > 0 && (
          <span className={klaar ? 'klaar' : ''} role="status">
            {spelers.filter((s) => getoond.has(s.id)).length} van {spelers.length}
          </span>
        )}
      </div>
      {!spelers.length ? (
        <p className="wb-sub">Nog geen opstelling.</p>
      ) : (
        <>
          <ul>
            {spelers.map((s) => {
              const ja = getoond.has(s.id)
              return (
                <li key={s.id} className={s.blokkade ? 'fout' : ja ? 'getoond' : ''}>
                  {mag ? (
                    <Rugnummer
                      nr={nieuwNr[s.id] ?? s.rugnummer}
                      naam={s.naam}
                      onZet={async (n) => {
                        const ok = await bewaarNummer(matchId, side, s.id, n)
                        if (ok) setNieuwNr((x) => ({ ...x, [s.id]: n }))
                        return ok
                      }}
                    />
                  ) : (
                    <b>{s.rugnummer ?? '–'}</b>
                  )}
                  <span className="sl-wie">
                    {s.naam}
                    {(s.blokkade || s.geboren) && <small>{s.blokkade ? `Mag niet spelen: ${s.blokkade}` : s.geboren}</small>}
                  </span>
                  {!s.blokkade && (
                    <button type="button" className="sl-id" aria-pressed={ja} aria-label={`Identiteit van ${s.naam} bevestigd`} disabled={!mag} onClick={() => zet([s.id], !ja, { playerId: s.id })}>
                      {ja ? <Check size={20} strokeWidth={3} aria-hidden /> : <IdCard size={18} aria-hidden />}
                      {ja ? 'Getoond' : 'Bevestig'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {mag && !klaar && !spelers.some((s) => s.blokkade) && (
            <button type="button" className="sl-alle" onClick={() => zet(spelers.map((s) => s.id), true, { alle: true })}>
              Iedereen toonde zijn bewijs
            </button>
          )}
        </>
      )}
    </section>
  )
}
