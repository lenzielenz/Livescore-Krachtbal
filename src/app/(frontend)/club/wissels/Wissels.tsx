'use client'

import { ArrowRight, Check, FileText, Handshake, Mail, Search, UserPlus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'

import { Blad } from '@/components/Blad'
import { WISSEL_STATUS_LABEL, type WisselSoort, type WisselStatus } from '@/lib/clubwissel'
import type { Gevonden, WisselRij } from '@/lib/clubwissel-server'
import { formatDateBE } from '@/lib/datetime'

type Ploeg = { id: number; naam: string; club: string }
type Persoon = { voornaam: string; achternaam: string; geboren: string }
/** De balie (nieuwe speler) geeft hier door wie al lid bleek bij een andere club; nooit via het adres. */
export const WISSEL_SLEUTEL = 'clubwissel-persoon'

async function stuur<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/clubwissel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(j.error || 'Dat lukte niet.')
  return j
}

const KLEUR: Record<WisselStatus, string> = { wacht_club: 'oranje', wacht_federatie: 'blauw', goedgekeurd: 'groen', uitgevoerd: 'groen', geweigerd: 'rood', ingetrokken: '' }

export function Wissels({ rijen, ploegen, staf, fed, juni, leden }: { rijen: WisselRij[]; ploegen: Ploeg[]; staf: boolean; fed: boolean; juni: boolean; leden: { id: number; naam: string }[] }) {
  const router = useRouter()
  const [nieuw, setNieuw] = useState(false)
  const [begin, setBegin] = useState<Persoon | null>(null)
  const [weiger, setWeiger] = useState<WisselRij | null>(null)
  const [reden, setReden] = useState('')
  const [bezig, setBezig] = useState<number | null>(null)
  const [fout, setFout] = useState('')

  useEffect(() => {
    try {
      const s = sessionStorage.getItem(WISSEL_SLEUTEL)
      if (!s || !staf) return
      sessionStorage.removeItem(WISSEL_SLEUTEL)
      setBegin(JSON.parse(s) as Persoon)
      setNieuw(true)
    } catch {
      // Privévenster: dan begint het formulier gewoon leeg.
    }
  }, [staf])

  const doe = async (id: number, actie: string, toelichting = '') => {
    setBezig(id)
    setFout('')
    try {
      await stuur({ actie, id, toelichting })
      setWeiger(null)
      setReden('')
      router.refresh()
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(null)
    }
  }
  const eerst = rijen.filter((r) => r.mag.beslissen)
  const rest = rijen.filter((r) => !r.mag.beslissen)

  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Clubwissel</h1>
        {staf && (
          <button type="button" className="vk-knop vol" onClick={() => (setBegin(null), setNieuw(true))}>
            <UserPlus size={20} aria-hidden /> Speler laten overkomen
          </button>
        )}
      </header>
      {fout && !weiger && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}

      {leden.length > 0 && (
        <div className={`cw-brief${juni ? ' nu' : ''}`}>
          <Mail size={26} aria-hidden />
          <span>
            <b>Zelf weg? Elk jaar in juni</b>
            Aangetekende brief naar je club en de federatie
          </span>
          <span className="vk-knoppen">
            {leden.map((l) => (
              <a key={l.id} className="vk-knop klein" href={`/api/clubwissel/brief?speler=${l.id}`} target="_blank" rel="noreferrer">
                <FileText size={17} aria-hidden /> Brief {leden.length > 1 ? l.naam.split(' ')[0] : ''}
              </a>
            ))}
          </span>
        </div>
      )}

      {eerst.map((r) => (
        <section key={r.id} className="vk-kaart cw-beslis">
          <Kop r={r} />
          <div className="vk-knoppen">
            <button type="button" className="vk-knop vol" disabled={bezig === r.id} onClick={() => doe(r.id, 'vrijgeven')}>
              <Check size={20} aria-hidden /> Vrijgeven
            </button>
            <button type="button" className="vk-knop rood" disabled={bezig === r.id} onClick={() => setWeiger(r)}>
              <X size={20} aria-hidden /> Weigeren
            </button>
          </div>
        </section>
      ))}

      {rest.length > 0 ? (
        <div className="vk-grid">
          {rest.map((r) => (
            <section key={r.id} className="vk-kaart">
              <Kop r={r} />
              <Voortgang r={r} />
              {r.toelichting && <p className="cw-reden">{r.toelichting}</p>}
              {r.mag.intrekken && (
                <button type="button" className="vk-knop klein" disabled={bezig === r.id} onClick={() => doe(r.id, 'intrekken')}>
                  {staf ? 'Intrekken' : 'Klopt niet: stoppen'}
                </button>
              )}
            </section>
          ))}
        </div>
      ) : (
        !eerst.length && (
          <p className="vk-leeg">
            <span aria-hidden>🔀</span>Geen wissels
          </p>
        )
      )}

      {nieuw && <Nieuw begin={begin} ploegen={ploegen} fed={fed} juni={juni} dicht={() => setNieuw(false)} klaar={() => (setNieuw(false), router.refresh())} />}
      {weiger && (
        <Blad titel="Waarom niet?" ploeg={weiger.speler} kleur="#ff5b50" onDicht={() => (setWeiger(null), setFout(''))}>
          <label className="vk-veld">
            De speler en {weiger.naar} zien dit
            <textarea value={reden} onChange={(e) => setReden(e.target.value)} maxLength={1000} autoFocus />
          </label>
          {fout && (
            <p className="vk-meld fout" role="alert">
              {fout}
            </p>
          )}
          <button type="button" className="pb-knop" disabled={reden.trim().length < 3 || bezig === weiger.id} onClick={() => doe(weiger.id, 'weigeren', reden)}>
            Weigeren
          </button>
        </Blad>
      )}
    </div>
  )
}

function Kop({ r }: { r: WisselRij }) {
  return (
    <header>
      <h2>
        {r.speler}
        <small className="cw-van">
          {r.van || 'Zonder club'} <ArrowRight size={15} aria-label="naar" /> {r.naar}
        </small>
      </h2>
      <span className={`vk-pil ${KLEUR[r.status]}`}>{r.status === 'goedgekeurd' && r.ingang ? `Vanaf ${formatDateBE(r.ingang)}` : WISSEL_STATUS_LABEL[r.status]}</span>
    </header>
  )
}

/** Vier bollen: aangevraagd, vorige club, federatie, overgestapt. */
function Voortgang({ r }: { r: WisselRij }) {
  if (r.status === 'geweigerd' || r.status === 'ingetrokken') return null
  const stap = { wacht_club: 1, wacht_federatie: 2, goedgekeurd: 3, uitgevoerd: 4 }[r.status]
  const stappen = ['Aanvraag', r.soort === 'juni' ? 'Brief' : 'Vorige club', 'Federatie', 'Overgestapt']
  return (
    <ol className="cw-stappen">
      {stappen.map((s, i) => (
        <li key={s} className={i < stap ? 'klaar' : i === stap ? 'nu' : ''}>
          <i>{i < stap ? <Check size={14} aria-hidden /> : i + 1}</i>
          {s}
        </li>
      ))}
    </ol>
  )
}

function Nieuw({ begin, ploegen, fed, juni, dicht, klaar }: { begin: Persoon | null; ploegen: Ploeg[]; fed: boolean; juni: boolean; dicht: () => void; klaar: () => void }) {
  const [p, setP] = useState<Persoon>(begin ?? { voornaam: '', achternaam: '', geboren: '' })
  const [lid, setLid] = useState<Gevonden | null | undefined>(undefined)
  const [ploeg, setPloeg] = useState<number | null>(ploegen.length === 1 ? ploegen[0]!.id : null)
  const [soort, setSoort] = useState<WisselSoort | null>(null)
  const [brief, setBrief] = useState('')
  const [akkoord, setAkkoord] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')

  const zoek = async (e?: FormEvent) => {
    e?.preventDefault()
    setBezig(true)
    setFout('')
    try {
      setLid((await stuur<{ lid: Gevonden | null }>({ actie: 'zoeken', ...p })).lid)
    } catch (err) {
      setFout((err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  useEffect(() => {
    if (begin) void zoek()
    // Enkel bij het openen vanuit de balie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const vraag = async () => {
    setBezig(true)
    setFout('')
    try {
      await stuur({ actie: 'aanvragen', ...p, naarPloeg: ploeg, soort, brief, akkoord })
      klaar()
    } catch (err) {
      setFout((err as Error).message)
      setBezig(false)
    }
  }
  const melding = fout && (
    <p className="vk-meld fout" role="alert">
      {fout}
    </p>
  )

  if (!lid) {
    return (
      <Blad titel="Wie komt over?" onDicht={dicht}>
        <form className="cw-form" onSubmit={zoek} autoComplete="off">
          <div className="vk-twee">
            <label className="vk-veld">
              Voornaam
              <input value={p.voornaam} onChange={(e) => (setP({ ...p, voornaam: e.target.value }), setLid(undefined))} required maxLength={60} />
            </label>
            <label className="vk-veld">
              Naam
              <input value={p.achternaam} onChange={(e) => (setP({ ...p, achternaam: e.target.value }), setLid(undefined))} required maxLength={60} />
            </label>
          </div>
          <label className="vk-veld">
            Geboren
            <input type="date" value={p.geboren} onChange={(e) => (setP({ ...p, geboren: e.target.value }), setLid(undefined))} required />
          </label>
          {lid === null && <p className="vk-meld">Niet gevonden. Nog nooit lid geweest? Schrijf de speler dan gewoon in.</p>}
          {melding}
          <button className="pb-knop vol" disabled={bezig}>
            <Search size={20} aria-hidden /> Zoeken
          </button>
        </form>
      </Blad>
    )
  }
  const stop = lid.eigen ? 'Al lid van jullie club.' : lid.lopend ? 'Er loopt al een wissel voor deze speler.' : null
  return (
    <Blad titel={lid.naam} ploeg={lid.club ? `Nu bij ${lid.club}` : 'Nu zonder club'} onDicht={dicht} terug={() => setLid(undefined)}>
      {stop ? (
        <p className="vk-meld">{stop}</p>
      ) : (
        <>
          <p className="pb-kop">Ploeg</p>
          {fed ? (
            <label className="vk-veld">
              <select aria-label="Ploeg" value={ploeg ?? ''} onChange={(e) => setPloeg(Number(e.target.value))}>
                <option value="" disabled>
                  Kies…
                </option>
                {ploegen.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.club} · {x.naam}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="vk-chips wrap">
              {ploegen.map((x) => (
                <button key={x.id} type="button" className="vk-chip" aria-pressed={ploeg === x.id} onClick={() => setPloeg(x.id)}>
                  {x.naam}
                </button>
              ))}
            </div>
          )}
          <p className="pb-kop">Hoe gaat de speler weg?</p>
          <div className="cw-hoe">
            <button type="button" aria-pressed={soort === 'vrij'} onClick={() => setSoort('vrij')}>
              <Handshake size={28} aria-hidden />
              <b>De club geeft vrij</b>
              <small>{lid.club || 'Vorige club'} krijgt de vraag</small>
            </button>
            <button type="button" aria-pressed={soort === 'juni'} onClick={() => setSoort('juni')}>
              <Mail size={28} aria-hidden />
              <b>Opgezegd in juni</b>
              <small>{juni ? 'Kan nu, met aangetekende brief' : 'Aangetekende brief, vanaf 1 juli'}</small>
            </button>
            {fed && (
              <button type="button" aria-pressed={soort === 'inactief'} onClick={() => setSoort('inactief')}>
                <X size={28} aria-hidden />
                <b>Club gestopt</b>
                <small>Of gefuseerd</small>
              </button>
            )}
          </div>
          {soort === 'juni' && (
            <label className="vk-veld">
              Datum van de poststempel
              <input type="date" value={brief} onChange={(e) => setBrief(e.target.value)} />
            </label>
          )}
          <label className="vk-rij cw-akkoord">
            <input type="checkbox" checked={akkoord} onChange={(e) => setAkkoord(e.target.checked)} />
            <span className="wie">De speler (of een ouder) is akkoord</span>
          </label>
          {melding}
          <button type="button" className="pb-knop vol" disabled={bezig || !ploeg || !soort || !akkoord || (soort === 'juni' && !brief)} onClick={vraag}>
            Aanvragen
          </button>
        </>
      )}
    </Blad>
  )
}
