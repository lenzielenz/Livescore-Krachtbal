'use client'

import { Check } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import type { KantNamen } from '@/lib/officials-namen'
import { OFFICIAL_LABELS, OFFICIAL_TAAK, type OfficialFunctie, officialFieldStatus, officialKant, zoekNamen } from '@/lib/officials-rules'
import type { Reeks } from '@/lib/reeksen'
import './officials-velden.css'

type Namen = Record<string, string>
type Kant = 'home' | 'away'

/**
 * De officials, per ploeg. Tik een veld aan en de namen van die club staan er: eerst wie de taak al deed, en één letter
 * zoekt verder. Kiezen vult de volledige naam in, bewaart, en springt naar het volgende lege veld. Zelf typen kan ook.
 */
export function OfficialsVelden({ matchId, reeks, ploegen, velden, verplicht, namen, onWijzig, onBewaar }: {
  matchId: number | string
  reeks: Reeks | null
  ploegen: Record<Kant, string>
  velden: readonly OfficialFunctie[]
  verplicht: ReadonlySet<OfficialFunctie>
  namen: Namen
  onWijzig: (n: Namen) => void
  onBewaar?: (n: Namen) => void
}) {
  const [keuze, setKeuze] = useState<Record<Kant, KantNamen> | null>(null)
  const [open, setOpen] = useState<OfficialFunctie | null>(null)
  const vak = useRef<HTMLDivElement>(null)
  const basis = useId()
  const nu = useRef({ namen, onWijzig })
  useEffect(() => {
    nu.current = { namen, onWijzig }
  })
  useEffect(() => {
    let weg = false
    void fetch(`/api/matchsheet/${matchId}/officials`, { credentials: 'include' })
      .then((r) => (r.ok ? (r.json() as Promise<Record<Kant, KantNamen>>) : null))
      .catch(() => null)
      .then((k) => {
        if (weg || !k) return
        setKeuze(k)
        // De coach van de ploeg is gekend: zet hem klaar waar nog niets staat.
        const o = nu.current.namen
        const erbij = { ...(!o.coachThuis?.trim() && k.home.coach ? { coachThuis: k.home.coach } : {}), ...(!o.coachUit?.trim() && k.away.coach ? { coachUit: k.away.coach } : {}) }
        if (Object.keys(erbij).length) nu.current.onWijzig({ ...o, ...erbij })
      })
    return () => {
      weg = true
    }
  }, [matchId])

  const perKant = (['home', 'away'] as const).map((kant) => ({ kant, keys: velden.filter((k) => officialKant(k, reeks) === kant) })).filter((g) => g.keys.length)
  const volgorde = perKant.flatMap((g) => g.keys)
  const zoek = (k: OfficialFunctie) => {
    const bron = keuze?.[officialKant(k, reeks)]
    if (!bron) return []
    const elders = velden.filter((x) => x !== k).map((x) => namen[x] ?? '').filter(Boolean)
    return zoekNamen(namen[k] ?? '', bron.vaak[OFFICIAL_TAAK[k]] ?? [], bron.namen, elders)
  }
  const kies = (k: OfficialFunctie, naam: string) => {
    const nieuw = { ...namen, [k]: naam }
    onWijzig(nieuw)
    onBewaar?.(nieuw)
    const i = volgorde.indexOf(k)
    const volgende = [...volgorde.slice(i + 1), ...volgorde.slice(0, i)].find((x) => verplicht.has(x) && !nieuw[x]?.trim())
    const veld = vak.current?.querySelector<HTMLInputElement>(`[data-official="${volgende ?? k}"]`)
    if (volgende) veld?.focus()
    else {
      setOpen(null)
      veld?.blur()
    }
  }

  return (
    <div className="ov" ref={vak}>
      {perKant.map((g) => (
        <fieldset key={g.kant}>
          <legend>{ploegen[g.kant]}</legend>
          {g.keys.map((k) => {
            const st = officialFieldStatus(k, namen)
            const lijst = open === k ? zoek(k) : []
            const id = `${basis}${k}`
            return (
              <div key={k} className="ov-veld">
                <label htmlFor={id}>
                  {OFFICIAL_TAAK[k]}
                  {st === 'conflict' ? <em>Een coach kan geen grensrechter zijn</em> : st === 'onvolledig' && open !== k ? <em>Voornaam en naam</em> : st === 'leeg' && !verplicht.has(k) ? <span>mag leeg</span> : null}
                </label>
                <div className={`ov-in${st === 'ok' ? ' ok' : ''}`}>
                  <input
                    id={id}
                    data-official={k}
                    role="combobox"
                    aria-label={OFFICIAL_LABELS[k]}
                    aria-expanded={lijst.length > 0}
                    aria-controls={`${id}-lijst`}
                    aria-autocomplete="list"
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    maxLength={80}
                    placeholder="Kies of typ een letter"
                    value={namen[k] ?? ''}
                    onFocus={(e) => {
                      setOpen(k)
                      e.target.select()
                    }}
                    onChange={(e) => {
                      setOpen(k)
                      onWijzig({ ...namen, [k]: e.target.value })
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setOpen(null)
                      if (e.key !== 'Enter') return
                      e.preventDefault()
                      // Al volledig getypt (iemand die nergens in staat)? Dan blijft dat staan.
                      kies(k, st !== 'ok' && lijst[0] ? lijst[0] : (namen[k] ?? '').trim())
                    }}
                    onBlur={() => {
                      setOpen((o) => (o === k ? null : o))
                      onBewaar?.(namen)
                    }}
                  />
                  {st === 'ok' && <Check size={19} strokeWidth={3} aria-hidden />}
                </div>
                {lijst.length > 0 && !(lijst.length === 1 && lijst[0] === namen[k]) && (
                  <ul id={`${id}-lijst`} role="listbox" aria-label={`Namen voor ${OFFICIAL_LABELS[k]}`}>
                    {lijst.map((n) => (
                      <li key={n} role="option" aria-selected={n === namen[k]}>
                        {/* pointerdown laat het veld niet los, anders verdwijnt de lijst vóór de tik telt */}
                        <button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => kies(k, n)}>
                          {n}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </fieldset>
      ))}
    </div>
  )
}
