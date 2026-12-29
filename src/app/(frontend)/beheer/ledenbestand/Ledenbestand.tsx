'use client'

import { ArrowRightLeft, Building2, CircleCheck, CopyX, FileSpreadsheet, Ghost, TriangleAlert, Undo2, Upload, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Blad } from '@/components/Blad'
import { LB_LABEL, LB_VELDEN, type LbKolommen, type LbSoort, type LbVeld } from '@/lib/ledenbestand'
import type { ClubKeuzes, LbPlan } from '@/lib/ledenbestand-server'

type Bestand = { naam: string; rijen: string[][]; titelrij: number }
type Tegel = LbSoort | 'weg'
const STUK = 100
const TEGELS: { k: Tegel; t: string; kleur: string; I: typeof UserPlus }[] = [
  { k: 'nieuw', t: 'nieuw', kleur: '#2fd18b', I: UserPlus },
  { k: 'bestaat', t: 'staan er al', kleur: '#8fbcff', I: CircleCheck },
  { k: 'andereClub', t: 'andere club', kleur: '#ffc163', I: ArrowRightLeft },
  { k: 'club', t: 'club kiezen', kleur: '#ffc163', I: Building2 },
  { k: 'dubbel', t: 'dubbel', kleur: '#ffc163', I: CopyX },
  { k: 'fout', t: 'niet leesbaar', kleur: '#ff8d85', I: TriangleAlert },
  { k: 'weg', t: 'niet in bestand', kleur: '#b9a8ff', I: Ghost },
]
const nl = (n: number) => n.toLocaleString('nl-BE')

async function stuur<T>(body: FormData | Record<string, unknown>): Promise<T> {
  const f = body instanceof FormData
  const res = await fetch('/api/federatie/ledenbestand', { method: 'POST', headers: f ? undefined : { 'Content-Type': 'application/json' }, body: f ? body : JSON.stringify(body) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(j.error || 'Dat lukte niet.')
  return j
}

export function Ledenbestand() {
  const [bestand, setBestand] = useState<Bestand | null>(null)
  const [kolommen, setKolommen] = useState<LbKolommen>({})
  const [clubs, setClubs] = useState<ClubKeuzes>({})
  const [inOrde, setInOrde] = useState(true)
  const [plan, setPlan] = useState<LbPlan | null>(null)
  const [bezig, setBezig] = useState<'lezen' | 'plan' | 'in' | 'terug' | null>(null)
  const [voortgang, setVoortgang] = useState(0)
  const [klaar, setKlaar] = useState<{ ref: string; nieuw: number; aangevuld: number } | null>(null)
  const [fout, setFout] = useState('')
  const [lijst, setLijst] = useState<Tegel | null>(null)
  const [boven, setBoven] = useState(false)
  const kies = useRef<HTMLInputElement>(null)
  const beurt = useRef(0)

  const lees = async (file: File | undefined) => {
    if (!file) return
    setBezig('lezen')
    setFout('')
    setKlaar(null)
    setPlan(null)
    setClubs({})
    try {
      const f = new FormData()
      f.append('file', file)
      const r = await stuur<{ rijen: string[][]; titelrij: number; kolommen: LbKolommen }>(f)
      setBestand({ naam: file.name, rijen: r.rijen, titelrij: r.titelrij })
      setKolommen(r.kolommen)
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(null)
    }
  }

  // Elke keuze rekent opnieuw uit wat er zou gebeuren; enkel het laatste antwoord telt.
  const naam = kolommen.naam != null || (kolommen.voornaam != null && kolommen.achternaam != null)
  const genoeg = naam && kolommen.club != null
  const reken = useCallback(async () => {
    if (!bestand || !genoeg) return
    const n = ++beurt.current
    setBezig('plan')
    try {
      const p = await stuur<LbPlan>({ actie: 'plan', rijen: bestand.rijen, titelrij: bestand.titelrij, kolommen, clubs })
      if (n === beurt.current) setPlan(p)
    } catch (e) {
      if (n === beurt.current) setFout((e as Error).message)
    } finally {
      if (n === beurt.current) setBezig(null)
    }
  }, [bestand, genoeg, kolommen, clubs])
  useEffect(() => {
    const t = setTimeout(() => void reken(), 250)
    return () => clearTimeout(t)
  }, [reken])

  const inlezen = async () => {
    if (!bestand) return
    const data = bestand.rijen.slice(bestand.titelrij + 1)
    const ref = `leden-${Date.now().toString(36)}`
    let nieuw = 0
    let aangevuld = 0
    setBezig('in')
    setVoortgang(0)
    setFout('')
    try {
      for (let i = 0; i < data.length; i += STUK) {
        const r = await stuur<{ nieuw: number; aangevuld: number }>({ actie: 'inlezen', rijen: data.slice(i, i + STUK), titelrij: -1, kolommen, clubs, ref, inOrde })
        nieuw += r.nieuw
        aangevuld += r.aangevuld
        setVoortgang(Math.min(1, (i + STUK) / data.length))
        setKlaar({ ref, nieuw, aangevuld })
      }
    } catch (e) {
      setFout(`${(e as Error).message} Wat al binnen is, blijft staan. Lees het bestand gewoon opnieuw in: niemand komt dubbel.`)
    } finally {
      setBezig(null)
      setPlan(null)
    }
  }

  const terug = async () => {
    if (!klaar) return
    setBezig('terug')
    setFout('')
    try {
      for (let i = 0; i < 200; i++) if ((await stuur<{ klaar: boolean }>({ actie: 'terug', ref: klaar.ref })).klaar) break
      setKlaar(null)
      void reken()
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(null)
    }
  }

  const zet = (kolom: number, veld: LbVeld | '') =>
    setKolommen((k) => {
      const uit = Object.fromEntries(Object.entries(k).filter(([v, c]) => c !== kolom && v !== veld)) as LbKolommen
      if (veld) uit[veld] = kolom
      return uit
    })

  if (!bestand) {
    return (
      <div className="vk">
        <header className="vk-kop">
          <h1>Ledenbestand</h1>
        </header>
        <button
          type="button"
          className={`lb-neer${boven ? ' boven' : ''}`}
          disabled={bezig === 'lezen'}
          onClick={() => kies.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setBoven(true)
          }}
          onDragLeave={() => setBoven(false)}
          onDrop={(e) => {
            e.preventDefault()
            setBoven(false)
            void lees(e.dataTransfer.files[0])
          }}
        >
          <Upload size={44} aria-hidden />
          <strong>{bezig === 'lezen' ? 'Lezen…' : 'Kies het ledenbestand'}</strong>
          <span>Excel of csv</span>
        </button>
        <input ref={kies} type="file" accept=".xlsx,.xlsm,.csv,.txt,.tsv" hidden onChange={(e) => void lees(e.target.files?.[0])} />
        {fout && (
          <p className="vk-meld fout" role="alert">
            {fout}
          </p>
        )}
      </div>
    )
  }

  const breedte = Math.max(...bestand.rijen.slice(0, 50).map((r) => r.length))
  const veldVan = (c: number) => (Object.entries(kolommen).find(([, k]) => k === c)?.[0] ?? '') as LbVeld | ''
  const titels = bestand.titelrij >= 0 ? bestand.rijen[bestand.titelrij]! : []
  const voorbeeld = (c: number) => bestand.rijen.slice(bestand.titelrij + 1, bestand.titelrij + 60).map((r) => r[c]?.trim()).filter(Boolean).slice(0, 2).join(' · ')
  const aantal = (t: Tegel) => (t === 'weg' ? (plan?.ontbreekt.aantal ?? 0) : (plan?.telling[t] ?? 0))
  const teDoen = plan ? plan.telling.nieuw + plan.telling.bestaat : 0
  const open = plan?.onbekendeClubs.filter((c) => !c.keuze) ?? []

  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Ledenbestand</h1>
        <button type="button" className="vk-chip" disabled={bezig === 'in'} onClick={() => (setBestand(null), setKlaar(null), setPlan(null), setFout(''))}>
          <FileSpreadsheet size={18} aria-hidden /> {bestand.naam}
        </button>
      </header>

      {klaar && bezig !== 'in' ? (
        <section className="lb-klaar">
          <CircleCheck size={56} aria-hidden />
          <strong>{nl(klaar.nieuw)} leden erbij</strong>
          <span>{nl(klaar.aangevuld)} aangevuld</span>
          <div className="vk-knoppen">
            <Link className="vk-knop vol" href="/beheer/leden">
              Naar de leden
            </Link>
            <button type="button" className="vk-knop" disabled={bezig != null} onClick={terug}>
              <Undo2 size={19} aria-hidden /> {bezig === 'terug' ? 'Bezig…' : 'Ongedaan maken'}
            </button>
          </div>
        </section>
      ) : bezig === 'in' ? (
        <section className="lb-klaar">
          <strong>{Math.round(voortgang * 100)}%</strong>
          <div className="vk-balk">
            <i style={{ width: `${voortgang * 100}%` }} />
          </div>
          <span>Laat dit scherm open</span>
        </section>
      ) : (
        <>
          <div className="lb-tegels" aria-busy={bezig === 'plan'}>
            {TEGELS.filter(({ k }) => k !== 'club' || aantal(k) > 0).map(({ k, t, kleur, I }) => (
              <button key={k} type="button" disabled={!aantal(k)} onClick={() => setLijst(k)} style={{ color: kleur }}>
                <I size={22} aria-hidden />
                <b>{plan ? nl(aantal(k)) : '…'}</b>
                <span>{t}</span>
              </button>
            ))}
          </div>

          {!genoeg && <p className="vk-meld">Duid minstens naam en club aan.</p>}

          {(plan?.onbekendeClubs.length ?? 0) > 0 && (
            <section className="vk-kaart">
              <header>
                <h2>Welke club is dit?</h2>
                {open.length > 0 && <span className="vk-pil oranje">{open.length}</span>}
              </header>
              <ul className="vk-lijst">
                {plan!.onbekendeClubs.map((c) => (
                  <li key={c.naam} className="vk-rij lb-club">
                    <span className="wie">
                      {c.naam}
                      <small>{c.aantal} leden</small>
                    </span>
                    <select aria-label={`Club voor ${c.naam}`} value={c.keuze ?? ''} onChange={(e) => setClubs((k) => ({ ...k, [c.naam]: /^\d+$/.test(e.target.value) ? Number(e.target.value) : (e.target.value as 'nieuw' | 'overslaan') }))}>
                      <option value="" disabled>
                        Kies…
                      </option>
                      <option value="nieuw">➕ Nieuwe club</option>
                      <option value="overslaan">Niet inlezen</option>
                      {[...plan!.clubs].sort((a, b) => Number(b.id === c.voorstel) - Number(a.id === c.voorstel)).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.id === c.voorstel ? '★ ' : ''}
                          {x.naam}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <h2 className="vk-titel">Kolommen</h2>
          <div className="lb-kolommen">
            {Array.from({ length: breedte }, (_, c) => {
              const veld = veldVan(c)
              if (!veld && !voorbeeld(c)) return null
              return (
                <label key={c} className={veld ? 'aan' : ''}>
                  <b>{titels[c]?.trim() || `Kolom ${c + 1}`}</b>
                  <span>{voorbeeld(c) || '—'}</span>
                  <select value={veld} onChange={(e) => zet(c, e.target.value as LbVeld | '')}>
                    <option value="">Niet gebruiken</option>
                    {LB_VELDEN.map((v) => (
                      <option key={v} value={v}>
                        {LB_LABEL[v]}
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
          </div>

          <label className="vk-rij los lb-orde">
            <input type="checkbox" checked={inOrde} onChange={(e) => setInOrde(e.target.checked)} />
            <span className="wie">
              Vergunning en medische kaart zijn in orde
              <small>De nieuwe spelers mogen meteen spelen</small>
            </span>
          </label>
        </>
      )}

      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      {!klaar && bezig !== 'in' && (
        <div className="vk-knoppen lb-voet">
          <button type="button" className="vk-knop vol groot" disabled={!plan || !teDoen || bezig != null} onClick={inlezen}>
            <UserPlus size={21} aria-hidden />
            {plan ? `${nl(teDoen)} leden inlezen` : 'Rekenen…'}
          </button>
        </div>
      )}

      {lijst && plan && (
        <Blad titel={`${nl(aantal(lijst))} ${TEGELS.find((t) => t.k === lijst)!.t}`} kleur={TEGELS.find((t) => t.k === lijst)!.kleur} onDicht={() => setLijst(null)}>
          <ul className="vk-lijst">
            {lijst === 'weg'
              ? plan.ontbreekt.namen.map((x) => (
                  <li key={x.id}>
                    <Link className="vk-rij" href={`/beheer/leden/${x.id}`}>
                      <span className="wie">
                        {x.naam}
                        <small>{x.club}</small>
                      </span>
                    </Link>
                  </li>
                ))
              : plan.voorbeelden[lijst].map((x) => (
                  <li key={x.nr} className="vk-rij">
                    <span className="nr">{x.nr}</span>
                    <span className="wie">
                      {x.naam}
                      <small>{[x.club, x.let].filter(Boolean).join(' · ')}</small>
                    </span>
                  </li>
                ))}
          </ul>
          {aantal(lijst) > 60 && <p className="pb-kop">De eerste 60</p>}
        </Blad>
      )}
    </div>
  )
}
