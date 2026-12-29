'use client'

import { Award, Check, FileText, Plus, Search, Star, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { Evaluaties, EvalueerBlad, SrWeg } from '@/components/SrDossier'
import { formatDateBE } from '@/lib/datetime'
import type { SrFase } from '@/lib/sr-loopbaan'
import type { OpleidingBeeld, SrClubStand, SrDossier, TeBeoordelen } from '@/lib/sr-loopbaan-server'

type Luik = SrFase | 'clubs'
const LUIKEN: { k: Luik; i: string; t: string }[] = [
  { k: 'theorie', i: '📖', t: 'Theorie' },
  { k: 'praktijk', i: '🤾', t: 'Praktijk' },
  { k: 'stage', i: '⭐', t: 'Stage' },
  { k: 'toekennen', i: '🏅', t: 'Brevet geven' },
  { k: 'brevet', i: '🧑‍⚖️', t: 'Scheidsrechters' },
  { k: 'clubs', i: '🏠', t: 'Clubs' },
]
type Doe = (v: Record<string, unknown>) => Promise<boolean>

/** Opleiding en brevet: een rij per persoon, met de volgende stap meteen als knop. */
export function Opleiding({ begin, open }: { begin: OpleidingBeeld; open: number | null }) {
  const [b, setB] = useState(begin)
  const [luik, setLuik] = useState<Luik>(() => (open != null ? (begin.dossiers.find((d) => d.id === open)?.fase ?? 'brevet') : (LUIKEN.find((l) => l.k !== 'clubs' && l.k !== 'brevet' && begin.dossiers.some((d) => d.fase === l.k))?.k ?? 'brevet')))
  const [wie, setWie] = useState<number | null>(open)
  const [nieuw, setNieuw] = useState(false)
  const [club, setClub] = useState<SrClubStand | null>(null)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const tel = useMemo(() => new Map(LUIKEN.map((l) => [l.k, l.k === 'clubs' ? b.clubs.filter((c) => c.actief === 0).length : b.dossiers.filter((d) => d.fase === l.k).length])), [b])
  const doe: Doe = async (v) => {
    setBezig(true)
    setFout('')
    try {
      const res = await fetch('/api/scheidsrechter/loopbaan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) })
      const j = (await res.json().catch(() => ({}))) as { beeld?: OpleidingBeeld; error?: string; id?: number }
      if (!res.ok || !j.beeld) throw new Error(j.error || 'Dat lukte niet.')
      setB(j.beeld)
      return true
    } catch (e) {
      setFout((e as Error).message)
      return false
    } finally {
      setBezig(false)
    }
  }
  const d = wie != null ? b.dossiers.find((x) => x.id === wie) : null
  const lijst = b.dossiers.filter((x) => x.fase === luik)
  const zonderClub = b.dossiers.filter((x) => x.fase === 'brevet' && x.club == null).length
  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Opleiding & brevet</h1>
        <button type="button" className="vk-knop" onClick={() => (setNieuw(true), setFout(''))}>
          <Plus size={20} aria-hidden /> Kandidaat
        </button>
      </header>
      <div className="vk-chips">
        {LUIKEN.map((l) => (
          <button key={l.k} type="button" className="vk-chip" aria-pressed={l.k === luik} onClick={() => setLuik(l.k)}>
            <span aria-hidden><Ic>{l.i}</Ic></span> {l.t} {tel.get(l.k)! > 0 && <i>{tel.get(l.k)}</i>}
          </button>
        ))}
      </div>
      {fout && !d && !nieuw && !club && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}

      {luik === 'clubs' && zonderClub > 0 && (
        <button type="button" className="vk-meld" style={{ border: 0, font: 'inherit', fontWeight: 700, textAlign: 'left', cursor: 'pointer' }} onClick={() => setLuik('brevet')}>
          <Ic>⚠️</Ic> {zonderClub} {zonderClub === 1 ? 'scheidsrechter heeft' : 'scheidsrechters hebben'} nog geen club. Vul die eerst aan.
        </button>
      )}
      {luik === 'clubs' ? (
        <ul className="vk-lijst">
          {b.clubs.map((c) => (
            <li key={c.id}>
              <div className="vk-rij los">
                <span className="vk-rond" aria-hidden>
                  {c.actief || '!'}
                </span>
                <span className="wie">
                  {c.naam}
                  <small>{[c.opleiding ? `${c.opleiding} in opleiding` : '', c.weigert ? `${c.weigert} zegt vaker neen dan ja` : ''].filter(Boolean).join(' · ')}</small>
                </span>
                {c.actief > 0 ? (
                  <span className="vk-pil groen">In orde</span>
                ) : c.boete ? (
                  <span className="vk-pil oranje">Boete gegeven</span>
                ) : b.magBoete ? (
                  <button type="button" className="vk-knop klein rood" onClick={() => (setClub(c), setFout(''))}>
                    <Ic>💶</Ic> Boete
                  </button>
                ) : (
                  <span className="vk-pil rood">Geen</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : lijst.length ? (
        <ul className="vk-lijst">
          {lijst.map((x) => (
            <li key={x.id} className="sd-kandidaat">
              <button type="button" className="vk-rij los" onClick={() => (setWie(x.id), setFout(''))}>
                <span className="wie">
                  {x.naam}
                  <small><Ic>{[x.clubNaam, x.begeleider ? `🧑‍🏫 ${x.begeleider}` : ''].filter(Boolean).join(' · ')}</Ic></small>
                </span>
                {luik === 'stage' && (
                  <span className="vk-pil goud">
                    <Ic>⭐</Ic> {x.gunstig}/{x.loopbaan!.stageDoel}
                  </span>
                )}
                {luik === 'brevet' && <Stand d={x} />}
              </button>
              {(luik === 'theorie' || luik === 'praktijk') && (
                <span className="sd-snel">
                  <button type="button" className="nee" aria-label={`${x.naam} niet geslaagd`} disabled={bezig} onClick={() => doe({ actie: 'examen', official: x.id, soort: luik, geslaagd: false })}>
                    <X size={20} aria-hidden />
                  </button>
                  <button type="button" className="ja" aria-label={`${x.naam} geslaagd`} disabled={bezig} onClick={() => doe({ actie: 'examen', official: x.id, soort: luik, geslaagd: true })}>
                    <Check size={22} aria-hidden />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="vk-leeg">
          <span aria-hidden>{LUIKEN.find((l) => l.k === luik)!.i}</span>Niemand
        </p>
      )}

      {d && <Dossier key={d.id} d={d} alle={b.dossiers} clubs={b.clubs} bezig={bezig} fout={fout} doe={doe} dicht={() => (setWie(null), setFout(''))} />}
      {nieuw && <Nieuw bezig={bezig} fout={fout} dicht={() => setNieuw(false)} doe={async (v) => ((await doe(v)) ? (setNieuw(false), setLuik('theorie'), true) : false)} />}
      {club && <Boete c={club} bedrag={b.bedrag} seizoen={b.seizoen} bezig={bezig} fout={fout} dicht={() => setClub(null)} doe={async (v) => ((await doe(v)) ? (setClub(null), true) : false)} />}
    </div>
  )
}

function Stand({ d }: { d: SrDossier }) {
  if (d.loopbaan?.inactief) return <span className="vk-pil">Fluit nu niet</span>
  if (d.club == null) return <span className="vk-pil oranje">Club?</span>
  if (d.lid === false) return <span className="vk-pil rood">Geen vergunning</span>
  if (d.oproepen.teVeel) return <span className="vk-pil oranje">{Math.round((100 * d.oproepen.nee) / (d.oproepen.ja + d.oproepen.nee))}% neen</span>
  if (d.evaluaties[0]) return <span className="vk-pil goud"><Ic>⭐</Ic> {String(d.evaluaties[0].cijfer).replace('.', ',')}</span>
  return null
}

function Dossier({ d, alle, clubs, bezig, fout, doe, dicht }: { d: SrDossier; alle: SrDossier[]; clubs: SrClubStand[]; bezig: boolean; fout: string; doe: Doe; dicht: () => void }) {
  const [evalueer, setEvalueer] = useState<TeBeoordelen[] | null>(null)
  const [score, setScore] = useState('')
  const [nr, setNr] = useState('')
  const l = d.loopbaan
  const stage = d.fase === 'stage' || d.fase === 'toekennen'
  const begin = async () => {
    const j = (await fetch(`/api/scheidsrechter/loopbaan?wedstrijden=${d.id}`).then((r) => r.json()).catch(() => ({}))) as { wedstrijden?: TeBeoordelen[] }
    setEvalueer(j.wedstrijden ?? [])
  }
  if (evalueer) return <EvalueerBlad naam={d.naam} stage={stage} wedstrijden={evalueer} bezig={bezig} fout={fout} onDicht={() => setEvalueer(null)} onStuur={async (v) => (await doe({ actie: 'evalueren', official: d.id, ...v })) && setEvalueer(null)} />
  const examen = d.fase === 'theorie' || d.fase === 'praktijk'
  const vorig = d.fase === 'theorie' ? l?.theorie : d.fase === 'praktijk' ? l?.praktijk : null
  return (
    <Blad titel={d.naam} ploeg={d.clubNaam} onDicht={dicht}>
      <SrWeg d={d} />
      {examen && (
        <>
          {vorig && !vorig.geslaagd && <p className="vk-meld">Niet geslaagd op {formatDateBE(vorig.op)}{vorig.score != null ? ` (${vorig.score}%)` : ''}</p>}
          <label className="vk-veld">
            Score in % (mag leeg)
            <input inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} />
          </label>
          <div className="vk-knoppen">
            <button type="button" className="vk-knop rood groot" disabled={bezig} onClick={() => doe({ actie: 'examen', official: d.id, soort: d.fase, geslaagd: false, score })}>
              <X size={20} aria-hidden /> Niet
            </button>
            <button type="button" className="vk-knop vol groot" disabled={bezig} onClick={async () => (await doe({ actie: 'examen', official: d.id, soort: d.fase, geslaagd: true, score })) && setScore('')}>
              <Check size={20} aria-hidden /> Geslaagd
            </button>
          </div>
        </>
      )}
      {stage && (
        <div className="vk-twee">
          <label className="vk-veld">
            Begeleider
            <select value={l?.begeleider ?? ''} disabled={bezig} onChange={(e) => doe({ actie: 'instellen', official: d.id, begeleider: Number(e.target.value) || null })}>
              <option value="">Kies</option>
              {alle
                .filter((x) => x.fase === 'brevet' && x.id !== d.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.naam}
                  </option>
                ))}
            </select>
          </label>
          <label className="vk-veld">
            Wedstrijden
            <select value={l?.stageDoel ?? 3} disabled={bezig} onChange={(e) => doe({ actie: 'instellen', official: d.id, stageDoel: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {d.fase === 'toekennen' && (
        <>
          <label className="vk-veld">
            Brevetnummer (mag leeg)
            <input value={nr} onChange={(e) => setNr(e.target.value)} maxLength={40} />
          </label>
          <button type="button" className="vk-knop vol groot" disabled={bezig} onClick={() => doe({ actie: 'brevet', official: d.id, nr })}>
            <Award size={22} aria-hidden /> Brevet geven
          </button>
        </>
      )}
      {!examen && (
        <button type="button" className={`vk-knop${d.fase === 'stage' ? ' vol groot' : ''}`} disabled={bezig} onClick={begin}>
          <Star size={20} aria-hidden /> Wedstrijd beoordelen
        </button>
      )}
      {!d.club && (
        <label className="vk-veld">
          Club
          <select value="" disabled={bezig} onChange={(e) => doe({ actie: 'instellen', official: d.id, club: Number(e.target.value) })}>
            <option value="">Kies de club</option>
            {[...clubs].sort((a, b) => a.naam.localeCompare(b.naam)).map((c) => (
              <option key={c.id} value={c.id}>
                {c.naam}
              </option>
            ))}
          </select>
        </label>
      )}
      <Evaluaties lijst={d.evaluaties} />
      {d.fase === 'brevet' && (
        <div className="vk-knoppen">
          {l?.brevetOp && (
            <a className="vk-knop klein" href={`/api/scheidsrechter/loopbaan/brevet?id=${d.id}`} target="_blank" rel="noreferrer">
              <FileText size={17} aria-hidden /> Brevet
            </a>
          )}
          <Link className="vk-knop klein" href="/beheer/scheidsrechters">
            Afspraken
          </Link>
        </div>
      )}
      <label className="vk-rij sd-schakel">
        <span className="wie">Fluit nu niet</span>
        <input type="checkbox" checked={Boolean(l?.inactief)} disabled={bezig} onChange={(e) => doe({ actie: 'instellen', official: d.id, inactief: e.target.checked })} />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
    </Blad>
  )
}

type Lid = { id: number; naam: string; club: string }
function Nieuw({ bezig, fout, dicht, doe }: { bezig: boolean; fout: string; dicht: () => void; doe: Doe }) {
  const [q, setQ] = useState('')
  const [leden, setLeden] = useState<Lid[]>([])
  useEffect(() => {
    if (q.trim().length < 2) return
    const c = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/scheidsrechter/loopbaan?q=${encodeURIComponent(q)}`, { signal: c.signal })
        .then((r) => r.json())
        .then((j: { leden?: Lid[] }) => setLeden(j.leden ?? []))
        .catch(() => {})
    }, 200)
    return () => (clearTimeout(t), c.abort())
  }, [q])
  return (
    <Blad titel="Wie start de opleiding?" onDicht={dicht}>
      <label className="vk-veld">
        Naam
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} autoFocus />
      </label>
      {q.trim().length >= 2 && (
        <ul className="vk-lijst">
          {leden.map((l) => (
            <li key={l.id}>
              <button type="button" className="vk-rij" disabled={bezig} onClick={() => doe({ actie: 'kandidaat', speler: l.id })}>
                <Search size={18} aria-hidden />
                <span className="wie">
                  {l.naam}
                  <small>{l.club}</small>
                </span>
                <Plus size={20} aria-hidden />
              </button>
            </li>
          ))}
          {q.trim().length >= 5 && q.trim().includes(' ') && (
            <li>
              <button type="button" className="vk-rij" disabled={bezig} onClick={() => doe({ actie: 'kandidaat', naam: q.trim() })}>
                <span className="wie">
                  {q.trim()}
                  <small>Nog geen lid</small>
                </span>
                <Plus size={20} aria-hidden />
              </button>
            </li>
          )}
        </ul>
      )}
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
    </Blad>
  )
}

function Boete({ c, bedrag, seizoen, bezig, fout, dicht, doe }: { c: SrClubStand; bedrag: number | null; seizoen: string; bezig: boolean; fout: string; dicht: () => void; doe: Doe }) {
  const [v, setV] = useState(bedrag != null ? String(bedrag).replace('.', ',') : '')
  return (
    <Blad titel={c.naam} ploeg={`Geen actieve scheidsrechter ${seizoen}`} onDicht={dicht}>
      <label className="vk-veld">
        Bedrag in euro
        <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <button type="button" className="pb-knop vol" disabled={bezig || !(Number(v.replace(',', '.')) > 0)} onClick={() => doe({ actie: 'boete', club: c.id, bedrag: v })}>
        Boete opleggen
      </button>
    </Blad>
  )
}
