'use client'

import { Check, Lock, Pencil, Star, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { toast } from '@/components/Toaster'
import { LINEUP_MIN, SELECTIE_MAX, SELECTIE_MIN } from '@/lib/match-readiness'
import type { Stand } from '@/lib/opstelling'
import { kortNaam } from '@/lib/ploegen-verdelen'

type Speler = {
  id: number
  name: string
  shirtNumber: number
  selectability: { level: 'ok' | 'warn' | 'block'; reasons: string[] }
  suggested: boolean
  geleendVan?: string
  uitgeleendVan?: string
  knipjes?: { keer: number; max: number; vastIn: string | null }
  komt: 'ja' | 'nee' | null
}
type Antwoord = {
  teamName: string
  players: Speler[]
  current: { player?: number; rugnummer?: number }[]
  favorites?: number[]
  confirmed?: boolean
  kapitein?: number | null
  vergrendeld?: string | null
  stand: Stand
  error?: string
}
/** Volgorde telt: de eerste vier staan op het veld, de rest zit op de bank. Zo start de wedstrijd ook. */
type Ploeg = { rij: number[]; nummers: Record<number, number>; kapitein: number | null }
const LEEG: Ploeg = { rij: [], nummers: {}, kapitein: null }

const redenen = (p: Speler) => p.selectability.reasons.filter((r) => r !== 'Selecteerbaar.').join(' ')

export function OpstellingEditor({ matchId, kant, onStand }: { matchId: number; kant: 'home' | 'away'; onStand: (s: Stand) => void }) {
  const url = `/api/matchsheet/${matchId}/lineup`
  const [data, setData] = useState<Antwoord | null>(null)
  const [ploeg, setPloeg] = useState<Ploeg>(LEEG)
  const [vast, setVast] = useState<number[]>([])
  const [klaar, setKlaar] = useState(false)
  // Terwijl er gespeeld wordt: wie er al in stond, blijft staan; er komt enkel iemand bij.
  const [blijft, setBlijft] = useState<number[]>([])
  const [actief, setActief] = useState<number | null>(null)
  const [staat, setStaat] = useState<'voorstel' | 'bewaard' | 'bezig' | 'fout' | ''>('')
  const [bezig, setBezig] = useState(false)
  const rij = useRef<Promise<unknown>>(Promise.resolve())
  const wacht = useRef<ReturnType<typeof setTimeout> | null>(null)
  const teBewaren = useRef<Ploeg | null>(null)

  useEffect(() => {
    let weg = false
    void (async () => {
      const d = (await fetch(`${url}?side=${kant}`, { credentials: 'include' }).then((r) => r.json()).catch(() => ({ error: 'Geen verbinding.' }))) as Antwoord
      if (weg) return
      setData(d)
      if (d.error) return
      const kan = new Set(d.players.filter((p) => p.selectability.level !== 'block').map((p) => p.id))
      // Wie intussen naar een andere ploeg verhuisde, valt eruit.
      const bewaard = d.current.map((c) => c.player).filter((x): x is number => d.players.some((p) => p.id === x))
      // Nog niets op het blad: stel de vaste ploeg voor, of die van de vorige keer. Wie niet komt of niet mag, valt weg.
      const voorstel = (d.favorites?.length ? d.favorites : d.players.filter((p) => p.suggested).map((p) => p.id)).filter((id) => kan.has(id) && d.players.find((p) => p.id === id)?.komt !== 'nee').slice(0, SELECTIE_MAX)
      setPloeg({ rij: bewaard.length ? bewaard : voorstel, nummers: Object.fromEntries(d.current.filter((c) => c.player != null && c.rugnummer != null).map((c) => [c.player!, c.rugnummer!])), kapitein: d.kapitein ?? null })
      setStaat(bewaard.length ? 'bewaard' : voorstel.length ? 'voorstel' : '')
      setBlijft(d.stand.status === 'live' ? bewaard : [])
      setVast(d.favorites ?? [])
      setKlaar(Boolean(d.confirmed))
      onStand(d.stand)
    })()
    return () => {
      weg = true
    }
  }, [url, kant, onStand])

  const post = useCallback(
    (p: Ploeg, extra: object = {}, keepalive = false) => {
      const nr = (id: number) => (p.nummers[id] ?? data?.players.find((x) => x.id === id)?.shirtNumber) || undefined
      return fetch(url, { method: 'POST', credentials: 'include', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side: kant, players: p.rij.map((id) => ({ player: id, rugnummer: nr(id) })), kapitein: p.kapitein, ...extra }) }).catch(() => null)
    },
    [data, kant, url],
  )
  const stuur = useCallback(
    (p: Ploeg, extra: object = {}) => {
      const taak = rij.current.then(async () => {
        const r = await post(p, extra)
        const j = ((await r?.json().catch(() => null)) ?? {}) as { error?: string; stand?: Stand; bericht?: number }
        if (!r?.ok) throw new Error(j.error ?? 'Geen verbinding. Probeer opnieuw.')
        if (j.stand) onStand(j.stand)
        return j
      })
      rij.current = taak.catch(() => null)
      return taak
    },
    [post, onStand],
  )

  /** Elke wijziging wordt vanzelf bewaard, kort na de laatste tik. */
  const wijzig = (p: Ploeg) => {
    setPloeg(p)
    setStaat('bezig')
    teBewaren.current = p
    if (wacht.current) clearTimeout(wacht.current)
    wacht.current = setTimeout(() => {
      teBewaren.current = null
      stuur(p).then(
        () => setStaat((s) => (teBewaren.current ? s : 'bewaard')),
        (e: Error) => {
          setStaat('fout')
          toast('error', e.message)
        },
      )
    }, 700)
  }
  // Meteen weg na een tik: toch nog bewaren.
  const laatste = useRef(post)
  useEffect(() => {
    laatste.current = post
  }, [post])
  useEffect(() => {
    const nu = () => {
      if (wacht.current) clearTimeout(wacht.current)
      if (teBewaren.current) void laatste.current(teBewaren.current, {}, true)
      teBewaren.current = null
    }
    addEventListener('pagehide', nu)
    return () => {
      removeEventListener('pagehide', nu)
      nu()
    }
  }, [])

  if (!data) return <div className="op-laadt" aria-busy="true" />
  if (data.error) return <p className="empty">{data.error}</p>

  const per = new Map(data.players.map((p) => [p.id, p]))
  const nummer = (id: number) => ploeg.nummers[id] ?? per.get(id)?.shirtNumber ?? 0
  const slot = data.vergrendeld ?? null
  const dicht = klaar || Boolean(slot)
  const bezigNu = data.stand.status === 'live'
  const nummers = ploeg.rij.map(nummer).filter(Boolean)
  const dubbel = nummers.find((n, i) => nummers.indexOf(n) !== i)
  const genoeg = ploeg.rij.length >= SELECTIE_MIN && ploeg.rij.length <= SELECTIE_MAX

  const tik = (id: number) => {
    if (dicht || blijft.includes(id)) return
    if (ploeg.rij.includes(id)) return haalWeg(id)
    if (ploeg.rij.length >= SELECTIE_MAX) return toast('error', `Er kunnen er hoogstens ${SELECTIE_MAX} op het blad`)
    wijzig({ ...ploeg, rij: [...ploeg.rij, id] })
  }
  const haalWeg = (id: number) => {
    setActief(null)
    wijzig({ ...ploeg, rij: ploeg.rij.filter((x) => x !== id), kapitein: ploeg.kapitein === id ? null : ploeg.kapitein })
  }
  /** Eerst iemand aantikken, dan een tweede: ze wisselen van plaats. */
  const tikPlek = (id: number) => {
    if (dicht || bezigNu) return
    if (actief == null || actief === id) return setActief(actief === id ? null : id)
    const r = [...ploeg.rij]
    const [a, b] = [r.indexOf(actief), r.indexOf(id)]
    ;[r[a], r[b]] = [r[b]!, r[a]!]
    setActief(null)
    wijzig({ ...ploeg, rij: r })
  }
  const vul = (ids: number[]) => {
    const kan = ids.filter((id) => per.has(id) && per.get(id)!.selectability.level !== 'block').slice(0, SELECTIE_MAX)
    setActief(null)
    wijzig({ ...ploeg, rij: kan, kapitein: ploeg.kapitein != null && kan.includes(ploeg.kapitein) ? ploeg.kapitein : null })
  }
  const zetKlaar = async (aan: boolean) => {
    if (wacht.current) clearTimeout(wacht.current)
    teBewaren.current = null
    setBezig(true)
    try {
      const j = await stuur(ploeg, { confirmed: aan })
      setKlaar(aan)
      setActief(null)
      setStaat('bewaard')
      if (aan) toast('success', j.bericht ? 'Klaar. Je spelers kregen bericht.' : 'Opstelling klaar')
    } catch (e) {
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }
  const onthoud = async () => {
    setBezig(true)
    try {
      await stuur(ploeg, { saveFavorites: true })
      setVast(ploeg.rij)
      setStaat('bewaard')
      toast('success', 'Onthouden als vaste ploeg')
    } catch (e) {
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }

  const plek = (i: number) => {
    const p = per.get(ploeg.rij[i] ?? -1)
    if (!p) return <span key={`leeg${i}`} className="op-plek leeg" aria-hidden />
    return (
      <button key={p.id} type="button" className={`op-plek${actief === p.id ? ' actief' : ''}`} disabled={dicht || bezigNu} aria-pressed={actief === p.id} aria-label={`${p.name}, nummer ${nummer(p.id)}${ploeg.kapitein === p.id ? ', kapitein' : ''}`} onClick={() => tikPlek(p.id)}>
        <b>{nummer(p.id) || '–'}</b>
        {ploeg.kapitein === p.id && <i aria-hidden>C</i>}
        <span>{kortNaam(p.name)}</span>
      </button>
    )
  }
  const gekozen = actief != null ? per.get(actief) : null
  const kan = data.players.filter((p) => p.selectability.level !== 'block')
  const kanNiet = data.players.filter((p) => p.selectability.level === 'block')
  const letOp = ploeg.rij.map((id) => per.get(id)).filter((p): p is Speler => p != null && p.selectability.level !== 'ok')
  const komen = kan.filter((p) => p.komt === 'ja').map((p) => p.id)
  const zelfde = vast.length === ploeg.rij.length && vast.every((id) => ploeg.rij.includes(id))

  return (
    <section className={`op${dicht ? ' dicht' : ''}`} aria-label={data.teamName}>
      <div className="op-links">
        <div className="op-veld">
          {Array.from({ length: LINEUP_MIN }, (_, i) => plek(i))}
        </div>
        <div className="op-bank">
          <small>Bank</small>
          {Array.from({ length: SELECTIE_MAX - LINEUP_MIN }, (_, i) => plek(i + LINEUP_MIN))}
        </div>
        {gekozen && !dicht && (
          <div className="op-doe">
            <b>{gekozen.name}</b>
            <label>
              Nr.
              <input
                inputMode="numeric"
                aria-label={`Rugnummer van ${gekozen.name}`}
                value={nummer(gekozen.id) || ''}
                onChange={(e) => wijzig({ ...ploeg, nummers: { ...ploeg.nummers, [gekozen.id]: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) } })}
              />
            </label>
            <button type="button" aria-pressed={ploeg.kapitein === gekozen.id} onClick={() => wijzig({ ...ploeg, kapitein: ploeg.kapitein === gekozen.id ? null : gekozen.id })}>
              <i aria-hidden>C</i> Kapitein
            </button>
            <button type="button" aria-label={`${gekozen.name} weghalen`} onClick={() => haalWeg(gekozen.id)}>
              <Trash2 size={18} aria-hidden />
            </button>
            <small>Tik op een ander om te wisselen</small>
          </div>
        )}
        {letOp.length > 0 && !slot && (
          <ul className="op-letop">
            {letOp.map((p) => (
              <li key={p.id}>
                <b>{kortNaam(p.name)}</b> {redenen(p)}
              </li>
            ))}
          </ul>
        )}
        <div className="op-klaar">
          {slot ? (
            <p>
              <Lock size={18} aria-hidden /> {slot}
            </p>
          ) : klaar ? (
            <>
              <strong>
                <Check size={22} aria-hidden /> Opstelling klaar
              </strong>
              <button type="button" className="db-knop" disabled={bezig} onClick={() => void zetKlaar(false)}>
                <Pencil size={17} aria-hidden />
                Wijzig
              </button>
            </>
          ) : (
            <>
              <button type="button" className="op-groot" disabled={bezig || !genoeg || dubbel != null} onClick={() => void zetKlaar(true)}>
                <Check size={22} aria-hidden />
                {!genoeg ? `Nog ${SELECTIE_MIN - ploeg.rij.length} te kiezen` : dubbel != null ? `Twee keer nummer ${dubbel}` : ploeg.kapitein == null ? 'Klaar, zonder kapitein' : 'Klaar'}
              </button>
              <small role="status">{staat === 'voorstel' ? 'Voorstel' : staat === 'bezig' ? 'Bewaren…' : staat === 'bewaard' ? 'Bewaard' : staat === 'fout' ? 'Niet bewaard' : ''}</small>
            </>
          )}
        </div>
      </div>
      {!dicht && (
        <div className="op-rechts">
          <div className="doc-chips" role="group" aria-label="Vul in">
            {vast.length > 0 && !zelfde && !bezigNu && (
              <button type="button" onClick={() => vul(vast)}>
                <Star size={16} aria-hidden /> Vaste ploeg
              </button>
            )}
            {komen.length > 0 && !bezigNu && (
              <button type="button" onClick={() => vul(komen)}>
                <Check size={16} aria-hidden /> Wie komt ({komen.length})
              </button>
            )}
            {genoeg && !zelfde && !bezigNu && (
              <button type="button" disabled={bezig || dubbel != null} onClick={() => void onthoud()}>
                <Star size={16} aria-hidden /> Onthoud deze
              </button>
            )}
            {ploeg.rij.length > 0 && !bezigNu && (
              <button type="button" onClick={() => vul([])}>
                Leeg
              </button>
            )}
          </div>
          <ul className="op-spelers">
            {kan.map((p) => {
              const i = ploeg.rij.indexOf(p.id)
              return (
                <li key={p.id}>
                  <button type="button" aria-pressed={i >= 0} title={redenen(p) || undefined} className={p.komt === 'nee' ? 'nee' : ''} onClick={() => tik(p.id)}>
                    <b className={p.selectability.level}>{nummer(p.id) || '–'}</b>
                    <span>{kortNaam(p.name)}</span>
                    {p.komt && <em className={p.komt}>{p.komt === 'ja' ? 'Komt' : 'Kan niet'}</em>}
                    {(p.geleendVan || p.uitgeleendVan) && (
                      <small>
                        {p.uitgeleendVan || p.geleendVan}
                        {p.knipjes && ` ${p.knipjes.keer}/${p.knipjes.max}`}
                      </small>
                    )}
                    {i >= 0 && <i>{i < LINEUP_MIN ? 'Veld' : 'Bank'}</i>}
                  </button>
                </li>
              )
            })}
          </ul>
          {!kan.length && <p className="empty">Nog geen spelers die mogen spelen.</p>}
          {kanNiet.length > 0 && (
            <details className="op-niet">
              <summary>Mag niet spelen ({kanNiet.length})</summary>
              <ul className="op-letop">
                {kanNiet.map((p) => (
                  <li key={p.id}>
                    <b>{kortNaam(p.name)}</b> {redenen(p)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  )
}
