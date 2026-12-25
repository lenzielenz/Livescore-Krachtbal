'use client'

import { ArrowLeft, Check, Plus, Trash2, Users, X } from 'lucide-react'
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { kanWeg, TEST_MAX, testId, testNaam, type TestData, vrijTestNummer } from '@/lib/testspelers'
import type { SimpleSide } from '@/lib/simple-score'
import './ploegbladen.css'

// De bladen die onderaan het aantekenscherm openschuiven: wie scoorde, wisselen, kapitein, spelers invullen. Alles binnen
// duimbereik, grote vlakken, zo weinig mogelijk tikken.

export type BladSpeler = { id: number; name: string; shirtNumber: number; /** Naam op de tegel (lib/korte-namen.ts). */ kort: string }
const tril = () => {
  try {
    navigator.vibrate?.(12)
  } catch {
    // Niet elk toestel laat dit toe.
  }
}

export function Blad({ titel, ploeg, kleur, onDicht, terug, children }: { titel: string; ploeg?: string; kleur?: string; onDicht?: () => void; terug?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="pb"
      style={{ '--pb': kleur ?? 'var(--accent)' } as CSSProperties}
      aria-label={ploeg ? `${titel} (${ploeg})` : titel}
      onCancel={(e) => {
        e.preventDefault()
        ;(terug ?? onDicht)?.()
      }}
      onClick={(e) => e.target === ref.current && onDicht?.()}
    >
      <div className="pb-in">
        <header>
          {terug && (
            <button type="button" className="pb-rond" aria-label="Terug" onClick={terug}>
              <ArrowLeft size={22} aria-hidden />
            </button>
          )}
          <h2>
            {titel}
            {ploeg && <small>{ploeg}</small>}
          </h2>
          {onDicht && (
            <button type="button" className="pb-rond" aria-label="Sluiten" onClick={onDicht}>
              <X size={22} aria-hidden />
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  )
}

function Tegel({ p, soort, kapitein, gekozen, onTik }: { p: BladSpeler; soort: 'veld' | 'bank'; kapitein: boolean; gekozen?: boolean; onTik: () => void }) {
  return (
    <button
      type="button"
      className={`pb-tegel ${soort}`}
      aria-pressed={gekozen}
      aria-label={`${p.shirtNumber} ${p.name}${kapitein ? ', kapitein' : ''}`}
      onClick={() => {
        tril()
        onTik()
      }}
    >
      <b>{p.shirtNumber}</b>
      {kapitein && <i aria-hidden>C</i>}
      <span>{p.kort}</span>
    </button>
  )
}

type Ploeg = { ploeg: string; kleur: string; veld: BladSpeler[]; bank: BladSpeler[]; kapitein: number | null }

/** Wie scoorde? Stond hij nog op de bank, dan volgt meteen voor wie hij erin kwam: wissel en doelpunt in één keer. */
export function DoelBlad({ punten, ploeg, kleur, veld, bank, kapitein, onKies, onVanBank, onZonder, onDicht }: Ploeg & { punten: 1 | 2; onKies: (p: BladSpeler) => void; onVanBank: (uit: BladSpeler, erin: BladSpeler) => void; onZonder?: () => void; onDicht: () => void }) {
  const [erin, setErin] = useState<BladSpeler | null>(null)
  return (
    <Blad titel={erin ? `${erin.kort} kwam erin voor…` : `+${punten} Wie scoorde?`} ploeg={ploeg} kleur={kleur} onDicht={onDicht} terug={erin ? () => setErin(null) : undefined}>
      <div className="pb-groot">
        {veld.map((p) => (
          <Tegel key={p.id} p={p} soort="veld" kapitein={p.id === kapitein} onTik={() => (erin ? onVanBank(p, erin) : onKies(p))} />
        ))}
      </div>
      {!erin && bank.length > 0 && (
        <>
          <p className="pb-kop">Bank</p>
          <div className="pb-rij">
            {bank.map((p) => (
              <Tegel key={p.id} p={p} soort="bank" kapitein={p.id === kapitein} onTik={() => setErin(p)} />
            ))}
          </div>
        </>
      )}
      {!erin && (onZonder || !veld.length) && (
        <button type="button" className="pb-knop" onClick={onZonder}>
          Zonder speler
        </button>
      )}
    </Blad>
  )
}

/** Wisselen: tik twee spelers aan, in welke volgorde ook. */
export function WisselBlad({ ploeg, kleur, veld, bank, kapitein, plaats, onWissel, onErbij, onSpelers, onKapitein, onDicht }: Ploeg & { plaats: boolean; onWissel: (uit: BladSpeler, erin: BladSpeler) => void; onErbij: (p: BladSpeler) => void; onSpelers?: () => void; onKapitein: () => void; onDicht: () => void }) {
  const [een, setEen] = useState<{ p: BladSpeler; veld: boolean } | null>(null)
  const tik = (p: BladSpeler, opVeld: boolean) => {
    // Met drie op het veld komt een vierde er gewoon bij.
    if (!opVeld && plaats && !een) return onErbij(p)
    if (!een || een.veld === opVeld) return setEen(een?.p.id === p.id ? null : { p, veld: opVeld })
    onWissel(...((opVeld ? [p, een.p] : [een.p, p]) as [BladSpeler, BladSpeler]))
  }
  return (
    <Blad titel={!een ? 'Tik er twee aan' : een.veld ? `${een.p.kort} eruit, wie erin?` : `${een.p.kort} erin, wie eruit?`} ploeg={ploeg} kleur={kleur} onDicht={onDicht}>
      <p className="pb-kop">Veld</p>
      <div className={`pb-rij gras${een && !een.veld ? ' wacht' : ''}`}>
        {veld.map((p) => (
          <Tegel key={p.id} p={p} soort="veld" kapitein={p.id === kapitein} gekozen={een?.p.id === p.id} onTik={() => tik(p, true)} />
        ))}
      </div>
      <p className="pb-kop">Bank</p>
      <div className={`pb-rij${een?.veld ? ' wacht' : ''}`}>
        {bank.map((p) => (
          <Tegel key={p.id} p={p} soort="bank" kapitein={p.id === kapitein} gekozen={een?.p.id === p.id} onTik={() => tik(p, false)} />
        ))}
        {onSpelers && veld.length + bank.length < TEST_MAX && (
          <button type="button" className="pb-tegel plus" aria-label="Speler toevoegen" onClick={onSpelers}>
            <b>
              <Plus size={24} aria-hidden />
            </b>
            <span>Speler</span>
          </button>
        )}
        {!bank.length && !onSpelers && <p className="pb-leeg">Niemand op de bank</p>}
      </div>
      <div className="pb-voet">
        <button type="button" className="pb-knop" onClick={onKapitein}>
          <i aria-hidden>C</i> Kapitein
        </button>
        {onSpelers && (
          <button type="button" className="pb-knop" onClick={onSpelers}>
            <Users size={19} aria-hidden /> Spelers
          </button>
        )}
      </div>
    </Blad>
  )
}

/** Kapitein aanduiden. Ging de vorige eruit, dan is dit verplicht en kan het blad niet dicht. */
export function KapiteinBlad({ ploeg, kleur, veld, kapitein, onKies, onDicht }: Omit<Ploeg, 'bank'> & { onKies: (p: BladSpeler) => void; onDicht?: () => void }) {
  return (
    <Blad titel={onDicht ? 'Wie is kapitein?' : 'Nieuwe kapitein?'} ploeg={ploeg} kleur={kleur} onDicht={onDicht}>
      <div className="pb-groot">
        {veld.map((p) => (
          <Tegel key={p.id} p={p} soort="veld" kapitein={p.id === kapitein} onTik={() => onKies(p)} />
        ))}
      </div>
    </Blad>
  )
}

/** Testspelers invullen: het nummer staat al klaar, dus enkel een naam en Enter, en meteen de volgende. */
export function SpelersBlad({ side, ploeg, kleur, data, onZet, onWeg, onDicht }: { side: SimpleSide; ploeg: string; kleur: string; data: TestData; onZet: (s: { id: number | null; nr: string; naam: string }) => boolean; onWeg: (id: number) => void; onDicht: () => void }) {
  const p = data.stand[side]
  const vrij = String(vrijTestNummer(p))
  const [nr, setNr] = useState<string | null>(null)
  const [naam, setNaam] = useState('')
  const naamVeld = useRef<HTMLInputElement>(null)
  const voegToe = (e: FormEvent) => {
    e.preventDefault()
    if (!onZet({ id: null, nr: nr ?? vrij, naam })) return
    tril()
    setNr(null)
    setNaam('')
    naamVeld.current?.focus()
  }
  return (
    <Blad titel="Spelers" ploeg={ploeg} kleur={kleur} onDicht={onDicht}>
      <ul className="pb-lijst">
        {p.spelers.map((s) => {
          const bewaar = (nieuw: { nr?: string; naam?: string }) => onZet({ id: testId(side, s.k), nr: nieuw.nr ?? String(s.nr), naam: nieuw.naam ?? s.naam })
          return (
            <li key={`${s.k}-${s.nr}-${s.naam}`}>
              <input
                className="nr"
                inputMode="numeric"
                maxLength={3}
                defaultValue={s.nr}
                aria-label={`Nummer van ${testNaam(s)}`}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  if (e.target.value !== String(s.nr) && !bewaar({ nr: e.target.value })) e.target.value = String(s.nr)
                }}
              />
              <input
                defaultValue={s.naam}
                placeholder={`Nr. ${s.nr}`}
                maxLength={40}
                autoComplete="off"
                aria-label={`Naam van nummer ${s.nr}`}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={(e) => {
                  if (e.target.value.trim() !== s.naam) bewaar({ naam: e.target.value })
                }}
              />
              {kanWeg(data, side, s.k) ? (
                <button type="button" className="pb-rond" aria-label={`${testNaam(s)} weghalen`} onClick={() => onWeg(testId(side, s.k))}>
                  <Trash2 size={19} aria-hidden />
                </button>
              ) : (
                <span className="pb-waar">{p.veld.includes(s.k) ? 'Veld' : 'Bank'}</span>
              )}
            </li>
          )
        })}
      </ul>
      {p.spelers.length < TEST_MAX && (
        <form className="pb-erbij" onSubmit={voegToe}>
          <input className="nr" inputMode="numeric" maxLength={3} value={nr ?? vrij} aria-label="Nummer" onFocus={(e) => e.target.select()} onChange={(e) => setNr(e.target.value.replace(/\D/g, ''))} />
          <input ref={naamVeld} value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Naam" maxLength={40} autoComplete="off" enterKeyHint="done" aria-label="Naam" />
          <button type="submit" className="pb-rond vol" aria-label="Speler toevoegen">
            <Plus size={24} aria-hidden />
          </button>
        </form>
      )}
      <button type="button" className="pb-knop vol" onClick={onDicht}>
        <Check size={21} aria-hidden /> Klaar
      </button>
    </Blad>
  )
}
