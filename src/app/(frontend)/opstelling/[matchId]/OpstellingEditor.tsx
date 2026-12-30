'use client'

import { Check, Lock, Pencil, Star } from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'

import { bewaarNummer, Rugnummer } from '@/components/Rugnummer'
import { toast } from '@/components/Toaster'
import { SELECTIE_MAX, SELECTIE_MIN } from '@/lib/match-readiness'
import type { Stand } from '@/lib/opstelling'
import { kortNaam, vrijeNummers } from '@/lib/ploegen-verdelen'

type Speler = {
  id: number
  name: string
  shirtNumber: number
  selectability: { level: 'ok' | 'warn' | 'block'; reasons: string[] }
  suggested: boolean
  geleendVan?: string
  vult?: 'vlinder' | 'poule'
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
  /** Mag deze gebruiker nog een rugnummer wijzigen? Dat kan ook als de rest vastligt. */
  nummersOpen?: boolean
  stand: Stand
  error?: string
}
/** Wie meespeelt, in de volgorde waarin de coach ze aantikte: de eerste vier beginnen (de tafel wisselt vrij). */
type Ploeg = { rij: number[]; nummers: Record<number, number>; kapitein: number | null }
const LEEG: Ploeg = { rij: [], nummers: {}, kapitein: null }

const redenen = (p: Speler) => p.selectability.reasons.filter((r) => r !== 'Selecteerbaar.').join(' ')

export function OpstellingEditor({ matchId, kant, onStand }: { matchId: number; kant: 'home' | 'away'; onStand: (s: Stand) => void }) {
  const url = `/api/matchsheet/${matchId}/lineup`
  const [data, setData] = useState<Antwoord | null>(null)
  const [ploeg, setPloeg] = useState<Ploeg>(LEEG)
  const [vast, setVast] = useState<number[]>([])
  const [klaar, setKlaar] = useState(false)
  /** Wie er al in stond toen het scherm openging: zijn groep staat dan open. */
  const [erbij, setErbij] = useState<number[]>([])
  // Terwijl er gespeeld wordt: wie er al in stond, blijft staan; er komt enkel iemand bij.
  const [blijft, setBlijft] = useState<number[]>([])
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
      // Nog niets op het blad: stel de favoriete ploeg voor, of die van de vorige keer. Wie niet komt of niet mag, valt weg.
      const voorstel = (d.favorites?.length ? d.favorites : d.players.filter((p) => p.suggested).map((p) => p.id)).filter((id) => kan.has(id) && d.players.find((p) => p.id === id)?.komt !== 'nee').slice(0, SELECTIE_MAX)
      setPloeg({ rij: bewaard.length ? bewaard : voorstel, nummers: !bewaard.length ? vrijeNummers(voorstel.map((id) => ({ id, nr: d.players.find((p) => p.id === id)!.shirtNumber }))) : Object.fromEntries(d.current.filter((c) => c.player != null && c.rugnummer != null).map((c) => [c.player!, c.rugnummer!])), kapitein: d.kapitein ?? null })
      setStaat(bewaard.length ? 'bewaard' : voorstel.length ? 'voorstel' : '')
      setErbij(bewaard.length ? bewaard : voorstel)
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
    if (wacht.current) clearTimeout(wacht.current)
    // Twee keer hetzelfde nummer weigert de server. De nummers kleuren rood en de knop zegt welk; bewaren volgt zodra het klopt.
    const nrs = p.rij.map((id) => p.nummers[id] ?? data?.players.find((x) => x.id === id)?.shirtNumber).filter(Boolean)
    if (new Set(nrs).size < nrs.length) {
      teBewaren.current = null
      setStaat('fout')
      return
    }
    setStaat('bezig')
    teBewaren.current = p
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
  const dubbele = new Set(nummers.filter((n, i) => nummers.indexOf(n) !== i))
  const dubbel = [...dubbele][0]
  const genoeg = ploeg.rij.length >= SELECTIE_MIN && ploeg.rij.length <= SELECTIE_MAX

  const tik = (id: number) => {
    if (dicht || blijft.includes(id)) return
    if (ploeg.rij.includes(id)) return wijzig({ ...ploeg, rij: ploeg.rij.filter((x) => x !== id), kapitein: ploeg.kapitein === id ? null : ploeg.kapitein })
    if (ploeg.rij.length >= SELECTIE_MAX) return toast('error', `Er kunnen er hoogstens ${SELECTIE_MAX} op het blad`)
    wijzig({ ...ploeg, rij: [...ploeg.rij, id], nummers: { ...ploeg.nummers, ...metVrij([id], ploeg.rij) } })
  }
  /** Heeft iemand het nummer van een ander die al meespeelt (een vlinder, iemand uit een andere ploeg), dan het laagste vrije. */
  const metVrij = (nieuw: number[], al: number[]) => {
    const uit = vrijeNummers(nieuw.map((id) => ({ id, nr: nummer(id) })), al.map(nummer))
    if (Object.keys(uit).length) toast('info', Object.entries(uit).map(([id, n]) => `${kortNaam(per.get(Number(id))!.name)} krijgt nummer ${n}`).join(', '))
    return uit
  }
  const vul = (ids: number[]) => {
    const kan = ids.filter((id) => per.has(id) && per.get(id)!.selectability.level !== 'block').slice(0, SELECTIE_MAX)
    wijzig({ ...ploeg, rij: kan, nummers: { ...ploeg.nummers, ...metVrij(kan, []) }, kapitein: ploeg.kapitein != null && kan.includes(ploeg.kapitein) ? ploeg.kapitein : null })
  }
  /** Tenue vergeten? Het nummer wijzigt enkel voor deze wedstrijd. Ligt de opstelling vast, dan gaat het apart naar het blad. */
  const zetNummer = async (id: number, n: number) => {
    const ander = ploeg.rij.find((x) => x !== id && nummer(x) === n)
    if (!n || ander != null) {
      toast('error', ander != null ? `Nummer ${n} is al van ${per.get(ander)?.name}.` : 'Geef een nummer vanaf 1.')
      return false
    }
    const nieuw = (p: Ploeg) => ({ ...p, nummers: { ...p.nummers, [id]: n } })
    if (!dicht && !blijft.includes(id)) wijzig(nieuw(ploeg))
    else {
      await rij.current
      if (!(await bewaarNummer(matchId, kant, id, n))) return false
      setPloeg(nieuw)
    }
    return true
  }
  const zetKlaar = async (aan: boolean) => {
    if (wacht.current) clearTimeout(wacht.current)
    teBewaren.current = null
    setBezig(true)
    try {
      const j = await stuur(ploeg, { confirmed: aan })
      setKlaar(aan)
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
      toast('success', 'Bewaard als favoriet. Volgende keer staat deze ploeg al klaar.')
    } catch (e) {
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }

  const kan = data.players.filter((p) => p.selectability.level !== 'block')
  const kanNiet = data.players.filter((p) => p.selectability.level === 'block')
  const komen = kan.filter((p) => p.komt === 'ja').map((p) => p.id)
  const zelfde = vast.length === ploeg.rij.length && vast.every((id) => ploeg.rij.includes(id))
  // Ligt de opstelling vast, dan staat er enkel nog wie meespeelt.
  const lijst = dicht ? ploeg.rij.map((id) => per.get(id)).filter((p): p is Speler => p != null) : kan

  // Eigen ploeg eerst. De rest per groep: vlinders staan open, de andere open je zelf (of als er al iemand uit meespeelt).
  const uit = (p: Speler) => (p.vult === 'vlinder' ? 'Vlinders' : p.vult === 'poule' ? 'Nog te verdelen' : p.geleendVan ? 'Uit een lagere ploeg' : '')
  const eigenGenoeg = lijst.filter((p) => !uit(p)).length >= SELECTIE_MIN
  const groepen = dicht ? [{ naam: '', open: true, l: lijst }] : ['', 'Vlinders', 'Uit een lagere ploeg', 'Nog te verdelen'].map((naam) => ({ naam, open: naam === 'Vlinders' || !eigenGenoeg, l: lijst.filter((p) => uit(p) === naam) })).filter((g) => g.l.length)
  const rijtje = (p: Speler) => {
    const erin = ploeg.rij.includes(p.id)
    const isKap = ploeg.kapitein === p.id
    const extra = [dicht && p.vult === 'vlinder' ? 'Vlinder' : p.uitgeleendVan || p.geleendVan, p.knipjes && `${p.knipjes.keer}/${p.knipjes.max}`].filter(Boolean).join(' ')
    return (
      <li key={p.id} className={erin ? (dubbele.has(nummer(p.id)) ? 'erin dubbel' : 'erin') : p.komt === 'nee' ? 'nee' : ''}>
        {erin && data.nummersOpen !== false ? <Rugnummer nr={nummer(p.id)} naam={p.name} onZet={(n) => zetNummer(p.id, n)} /> : <b>{nummer(p.id) || '–'}</b>}
        <button type="button" className="op-naam" aria-pressed={erin} disabled={dicht || blijft.includes(p.id)} onClick={() => tik(p.id)}>
          {p.name}
          {extra && <small>{extra}</small>}
          {p.selectability.level === 'warn' && !slot && <small className="let">{redenen(p)}</small>}
        </button>
        {p.komt && !dicht && <em className={p.komt}>{p.komt === 'ja' ? 'Komt' : 'Kan niet'}</em>}
        {erin && !dicht ? (
          <button type="button" className="op-c" aria-pressed={isKap} aria-label={`${p.name} is kapitein`} onClick={() => wijzig({ ...ploeg, kapitein: isKap ? null : p.id })}>
            C
          </button>
        ) : (
          isKap && (
            <span className="op-c" aria-label="Kapitein">
              C
            </span>
          )
        )}
        {!dicht && (
          <i className="op-vink" aria-hidden>
            {erin && <Check size={17} strokeWidth={3} />}
          </i>
        )}
      </li>
    )
  }

  return (
    <section className={`op${dicht ? ' dicht' : ''}`} aria-label={data.teamName}>
      <header className="op-boven">
        <h2>{dicht ? 'Wie speelt mee' : 'Wie speelt mee?'}</h2>
        <span>
          {ploeg.rij.length} van {SELECTIE_MAX}
        </span>
      </header>
      {!dicht && !bezigNu && (vast.length > 0 || komen.length > 0 || ploeg.rij.length > 0) && (
        <div className="doc-chips" role="group" aria-label="Vul in">
          {vast.length > 0 && !zelfde && (
            <button type="button" onClick={() => vul(vast)}>
              <Star size={16} aria-hidden /> Favoriet
            </button>
          )}
          {komen.length > 0 && (
            <button type="button" onClick={() => vul(komen)}>
              <Check size={16} aria-hidden /> Wie komt ({komen.length})
            </button>
          )}
          {ploeg.rij.length > 0 && (
            <button type="button" onClick={() => vul([])}>
              Leeg
            </button>
          )}
        </div>
      )}
      {groepen.map((g) => {
        const l = <ul className="op-lijst">{g.l.map(rijtje)}</ul>
        if (!g.naam) return <Fragment key="eigen">{l}</Fragment>
        return (
          <details key={g.naam} className="op-groep" open={g.open || g.l.some((p) => erbij.includes(p.id))}>
            <summary>
              {g.naam} <span>{g.l.length}</span>
            </summary>
            {l}
          </details>
        )
      })}
      {!lijst.length && <p className="empty">Nog geen spelers die mogen spelen.</p>}
      {ploeg.rij.length > 0 && data.nummersOpen !== false && <p className="op-hint">Tenue vergeten? Tik op het nummer. Dat geldt enkel voor deze wedstrijd.</p>}
      {!dicht && kanNiet.length > 0 && (
        <details className="op-niet">
          <summary>Mag niet spelen ({kanNiet.length})</summary>
          <ul>
            {kanNiet.map((p) => (
              <li key={p.id}>
                <b>{p.name}</b> {redenen(p)}
              </li>
            ))}
          </ul>
        </details>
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
            {!bezigNu && (
              <button type="button" className="op-fav" aria-pressed={zelfde && vast.length > 0} disabled={bezig || !genoeg || dubbel != null || zelfde} onClick={() => void onthoud()}>
                <Star size={20} aria-hidden />
                {zelfde && vast.length > 0 ? 'Favoriet' : 'Bewaar'}
              </button>
            )}
            <button type="button" className="op-groot" disabled={bezig || !genoeg || dubbel != null} onClick={() => void zetKlaar(true)}>
              <Check size={22} aria-hidden />
              {!genoeg ? `Nog ${SELECTIE_MIN - ploeg.rij.length} te kiezen` : dubbel != null ? `Twee keer nummer ${dubbel}` : ploeg.kapitein == null ? 'Klaar, zonder kapitein' : 'Klaar'}
            </button>
            <small role="status">{staat === 'voorstel' ? 'Voorstel' : staat === 'bezig' ? 'Bewaren…' : staat === 'bewaard' ? 'Bewaard' : staat === 'fout' ? 'Niet bewaard' : ''}</small>
          </>
        )}
      </div>
    </section>
  )
}
