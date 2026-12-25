'use client'

import { ArrowDown, ArrowUp, CalendarDays, CalendarHeart, Eye, Globe, Link2, MailCheck, Newspaper, PenLine, Send, Trash2, Trophy, Type } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { BriefKader } from '@/components/BriefKader'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { Tekstvak } from '@/components/Tekstvak'
import { toast } from '@/components/Toaster'
import { type Blok, BLOK_NAAM, type BlokSoort, MAX_BLOKKEN } from '@/lib/nieuwsbrief'
import type { BriefBewerk } from '@/lib/nieuwsbrief-server'
import { post } from '@/lib/post'
import { nieuwId } from '@/lib/vergadering'
import { GeenMail } from '../Brieven'

const ICOON: Record<BlokSoort, typeof Type> = { tekst: Type, nieuws: Newspaper, uitslagen: Trophy, wedstrijden: CalendarDays, agenda: CalendarHeart, knop: Link2 }
type Antwoord = { brief: BriefBewerk | null }

export function BriefMaken({ begin, nieuws, mail }: { begin: BriefBewerk; nieuws: { id: number; titel: string }[]; mail: boolean }) {
  const router = useRouter()
  const [onderwerp, setOnderwerp] = useState(begin.onderwerp)
  const [blokken, setBlokken] = useState<Blok[]>(begin.blokken)
  const [versie, setVersie] = useState(0)
  const [vuil, setVuil] = useState(false)
  const [tab, setTab] = useState<'maak' | 'kijk'>('maak')
  const [stuur, setStuur] = useState(begin.status === 'bezig')
  const [zeker, setZeker] = useState(false)
  const sluit = useCallback(() => setStuur(false), [])
  const klok = useRef<ReturnType<typeof setTimeout>>(undefined)
  const concept = begin.status === 'concept'

  const bewaar = useCallback(async (o: string, b: Blok[]) => {
    clearTimeout(klok.current)
    if (!o.trim()) return false
    try {
      await post('/api/redactie/nieuwsbrief', { id: begin.id, actie: 'bewaar', onderwerp: o, blokken: b })
      setVuil(false)
      setVersie((v) => v + 1)
      return true
    } catch (err) {
      toast('error', (err as Error).message)
      return false
    }
  }, [begin.id])

  const pas = (o: string, b: Blok[]) => {
    setOnderwerp(o)
    setBlokken(b)
    setVuil(true)
    clearTimeout(klok.current)
    klok.current = setTimeout(() => void bewaar(o, b), 900)
  }
  useEffect(() => {
    if (!vuil) return
    const wacht = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', wacht)
    return () => window.removeEventListener('beforeunload', wacht)
  }, [vuil])

  const zet = (id: string, d: Partial<Blok>) => pas(onderwerp, blokken.map((b) => (b.id === id ? ({ ...b, ...d } as Blok) : b)))
  const schuif = (i: number, stap: -1 | 1) => {
    const n = [...blokken]
    ;[n[i], n[i + stap]] = [n[i + stap]!, n[i]!]
    pas(onderwerp, n)
  }
  const erbij = (k: BlokSoort) => {
    const id = nieuwId()
    const vrij = nieuws.find((n) => !blokken.some((b) => b.k === 'nieuws' && b.nieuws === n.id)) ?? nieuws[0]
    const nieuw: Blok | null = k === 'tekst' ? { id, k, t: '' } : k === 'knop' ? { id, k, t: '', url: 'https://' } : k === 'nieuws' ? (vrij ? { id, k, nieuws: vrij.id } : null) : { id, k, dagen: k === 'agenda' ? 60 : 7 }
    if (!nieuw) return toast('error', 'Er is nog geen nieuws.')
    pas(onderwerp, [...blokken, nieuw])
  }

  return (
    <>
      {!mail && <GeenMail />}
      <div className="doc-chips rd-tabs" role="group" aria-label="Weergave">
        <button type="button" aria-pressed={tab === 'maak'} onClick={() => setTab('maak')}>
          <PenLine size={16} aria-hidden /> Maken
        </button>
        <button type="button" aria-pressed={tab === 'kijk'} onClick={() => setTab('kijk')}>
          <Eye size={16} aria-hidden /> Voorbeeld
        </button>
      </div>
      <div className={`rd-werk ${tab}`}>
        <div className="rd-maak inf-bewerk">
          <label>
            Onderwerp
            <input value={onderwerp} maxLength={140} disabled={!concept} onChange={(e) => pas(e.target.value, blokken)} />
          </label>
          {blokken.map((b, i) => {
            const I = ICOON[b.k]
            return (
              <section key={b.id} className="rd-blok">
                <header>
                  <I size={18} aria-hidden />
                  <b>{BLOK_NAAM[b.k]}</b>
                  <button type="button" aria-label="Hoger" disabled={!i || !concept} onClick={() => schuif(i, -1)}>
                    <ArrowUp size={17} aria-hidden />
                  </button>
                  <button type="button" aria-label="Lager" disabled={i === blokken.length - 1 || !concept} onClick={() => schuif(i, 1)}>
                    <ArrowDown size={17} aria-hidden />
                  </button>
                  <button type="button" aria-label="Weg" disabled={!concept} onClick={() => pas(onderwerp, blokken.filter((x) => x.id !== b.id))}>
                    <Trash2 size={17} aria-hidden />
                  </button>
                </header>
                {b.k === 'tekst' && <Tekstvak label="Tekst" rijen={5} waarde={b.t} zet={(t) => zet(b.id, { t })} />}
                {b.k === 'nieuws' && (
                  <select aria-label="Welk bericht" value={b.nieuws} onChange={(e) => zet(b.id, { nieuws: Number(e.target.value) })}>
                    {!nieuws.some((n) => n.id === b.nieuws) && <option value={b.nieuws}>(niet meer online)</option>}
                    {nieuws.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.titel}
                      </option>
                    ))}
                  </select>
                )}
                {(b.k === 'uitslagen' || b.k === 'wedstrijden' || b.k === 'agenda') && (
                  <div className="doc-chips" role="group" aria-label="Hoeveel dagen">
                    {(b.k === 'agenda' ? [30, 60, 90] : [3, 7, 14]).map((n) => (
                      <button key={n} type="button" aria-pressed={b.dagen === n} onClick={() => zet(b.id, { dagen: n })}>
                        {n} dagen
                      </button>
                    ))}
                  </div>
                )}
                {b.k === 'knop' && (
                  <div className="rd-knop">
                    <input aria-label="Wat staat erop" placeholder="Wat staat erop" maxLength={60} value={b.t} onChange={(e) => zet(b.id, { t: e.target.value })} />
                    <input aria-label="Adres" placeholder="https://" inputMode="url" value={b.url} onChange={(e) => zet(b.id, { url: e.target.value })} />
                  </div>
                )}
              </section>
            )
          })}
          {concept && blokken.length < MAX_BLOKKEN && (
            <div className="rd-erbij" role="group" aria-label="Blok toevoegen">
              {(Object.keys(ICOON) as BlokSoort[]).map((k) => {
                const I = ICOON[k]
                return (
                  <button key={k} type="button" onClick={() => erbij(k)}>
                    <I size={19} aria-hidden />
                    {BLOK_NAAM[k]}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <div className="rd-kijk">
          {/* De sleutel laadt het kader opnieuw als het tabblad opengaat: verborgen heeft het geen hoogte. */}
          <BriefKader key={tab} src={`/api/redactie/nieuwsbrief/voorbeeld?id=${begin.id}&v=${versie}`} titel="Voorbeeld van de nieuwsbrief" />
        </div>
      </div>
      <div className="rd-balk">
        <button
          type="button"
          className="db-knop"
          aria-label="Verwijderen"
          disabled={!concept}
          onClick={async () => {
            if (!zeker) return setZeker(true)
            const ok = await post<Antwoord>('/api/redactie/nieuwsbrief', { id: begin.id, actie: 'weg' }).catch((e: Error) => void toast('error', e.message))
            if (ok) router.push('/redactie/nieuwsbrief')
          }}
        >
          <Trash2 size={17} aria-hidden />
          {zeker && 'Zeker?'}
        </button>
        <span aria-live="polite">{vuil ? 'Bewaren…' : 'Bewaard'}</span>
        <button
          type="button"
          className="db-knop aan"
          onClick={async () => {
            if (!concept || !vuil || (await bewaar(onderwerp, blokken))) setStuur(true)
          }}
        >
          <Send size={17} aria-hidden />
          Versturen
        </button>
      </div>
      {stuur && <Versturen brief={begin} mail={mail} sluit={sluit} />}
    </>
  )
}

function Versturen({ brief, mail, sluit }: { brief: BriefBewerk; mail: boolean; sluit: () => void }) {
  const router = useRouter()
  const [n, setN] = useState(brief.aantal)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const doe = (actie: string) => post<Antwoord>('/api/redactie/nieuwsbrief', { id: brief.id, actie })
  const verstuur = async () => {
    setBezig(true)
    setFout('')
    try {
      for (;;) {
        const { brief: b } = await doe('verstuur')
        if (!b) break
        setN(b.aantal)
        if (b.status !== 'bezig') break
      }
      toast('success', 'Verstuurd')
      router.push(`/nieuwsbrief/${brief.id}`)
    } catch (err) {
      setFout((err as Error).message)
      setBezig(false)
      router.refresh()
    }
  }
  const een = async (actie: string, klaar: string, na?: () => void) => {
    setBezig(true)
    try {
      await doe(actie)
      toast('success', klaar)
      na?.()
    } catch (err) {
      setFout((err as Error).message)
    }
    setBezig(false)
  }
  return (
    <FedDialoog titel="Versturen" onClose={sluit}>
      <div className="inf-bewerk rd-stuur">
        <b className="rd-groot">{bezig && n ? n : brief.ontvangers}</b>
        <p>{bezig && n ? `van ${brief.ontvangers} verstuurd` : brief.ontvangers === 1 ? 'lezer' : 'lezers'}</p>
        {bezig && <progress max={brief.ontvangers || 1} value={n} aria-label="Verstuurd" />}
        {fout && <p className="rd-let">{fout}</p>}
        {mail && brief.status === 'concept' && (
          <button type="button" className="db-knop" disabled={bezig} onClick={() => void een('proef', 'Proefmail verstuurd')}>
            <MailCheck size={17} aria-hidden />
            Eerst een proef naar mij
          </button>
        )}
        {brief.status === 'concept' && (
          <button type="button" className="db-knop" disabled={bezig} onClick={() => void een('online', 'Staat online', () => router.push(`/nieuwsbrief/${brief.id}`))}>
            <Globe size={17} aria-hidden />
            Enkel online zetten
          </button>
        )}
        {mail && (
          <button type="button" className="db-knop aan" disabled={bezig || !brief.ontvangers} onClick={() => void verstuur()}>
            <Send size={17} aria-hidden />
            {brief.status === 'bezig' ? 'Verder' : 'Verstuur nu'}
          </button>
        )}
      </div>
    </FedDialoog>
  )
}
