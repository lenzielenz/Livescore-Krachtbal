'use client'

import { ArrowLeft, ArrowLeftRight, Ban, Bell, BellOff, Building2, Eye, EyeOff, Flag, Info, LogOut, Megaphone, PenLine, Search, SendHorizontal, Shield, Shirt, Trash2, UserRound, Users, Volleyball, X, type LucideIcon } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import type { Bericht, Gesprek, GesprekOpen, Persoon, Soort, Vondst } from '@/lib/berichten'
import { dateStrBE, formatDateBE, formatTimeBE } from '@/lib/datetime'
import { post } from '@/lib/post'

const ICOON: Record<Soort, LucideIcon> = { allen: Megaphone, federatie: Building2, clubs: Building2, scheids: Volleyball, club: Shield, staf: Shield, ploeg: Shirt, tussen: ArrowLeftRight, direct: UserRound, groep: Users }
const URL = '/api/berichten'

async function haal<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: 'include' })
  const d = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(d.error ?? 'Niet gelukt')
  return d
}
const wanneer = (op: string) => (dateStrBE(new Date(op)) === dateStrBE() ? formatTimeBE(op) : formatDateBE(op, { day: 'numeric', month: 'short' }))
const letters = (naam: string) => naam.split(/\s+/).filter(Boolean).map((d) => d[0]).slice(0, 2).join('').toUpperCase()

function Beeld({ soort, titel, online }: { soort: Soort; titel: string; online?: boolean }) {
  const Icoon = ICOON[soort]
  return (
    <span className={`bm-beeld ${soort}`}>
      {soort === 'direct' ? letters(titel) : <Icoon size={20} aria-hidden />}
      {online && <i className="bm-aan" role="img" aria-label="online" />}
    </span>
  )
}

export function Berichten({ mij, begin, stilBegin }: { mij: number; begin: Gesprek[]; stilBegin: boolean }) {
  const router = useRouter()
  const open = useSearchParams().get('g')
  const [lijst, setLijst] = useState(begin)
  const [stil, setStil] = useState(stilBegin)
  const [nieuw, setNieuw] = useState(false)

  const ververs = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    haal<{ gesprekken: Gesprek[] }>(URL)
      .then((d) => setLijst(d.gesprekken))
      .catch(() => {})
  }, [])
  useEffect(() => {
    const t = setInterval(ververs, 20_000)
    document.addEventListener('visibilitychange', ververs)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', ververs)
    }
  }, [ververs])

  const ga = useCallback((g: string | null) => router.push(g ? `/berichten?g=${encodeURIComponent(g)}` : '/berichten', { scroll: false }), [router])
  const begonnen = (g: string) => {
    setNieuw(false)
    ga(g)
    ververs()
  }
  const wisselStil = async () => {
    const s = !stil
    setStil(s)
    try {
      await post('/api/berichten/hart', { stil: s })
      toast('success', s ? 'Je bent onzichtbaar' : 'Anderen zien dat je online bent')
    } catch (err) {
      setStil(!s)
      toast('error', (err as Error).message)
    }
  }

  const actief = lijst.filter((g) => g.laatste)
  const rest = lijst.filter((g) => !g.laatste)
  const rij = (g: Gesprek) => (
    <li key={g.sleutel}>
      <button type="button" className={`bm-rij${g.nieuw ? ' nieuw' : ''}${open === g.sleutel ? ' open' : ''}`} aria-current={open === g.sleutel || undefined} onClick={() => ga(g.sleutel)}>
        <Beeld soort={g.soort} titel={g.titel} online={g.online} />
        <span className="bm-tekst">
          <strong>{g.titel}</strong>
          {g.laatste && (
            <small>
              {g.laatste.wie}: {g.laatste.tekst}
            </small>
          )}
        </span>
        <span className="bm-zij">
          {g.laatste && <time dateTime={g.laatste.op}>{wanneer(g.laatste.op)}</time>}
          {g.nieuw ? <b aria-label="nieuw" /> : g.gedempt ? <BellOff size={14} aria-label="gedempt" /> : null}
        </span>
      </button>
    </li>
  )

  return (
    <div className={`bm${open ? ' in' : ''}`}>
      <aside className="bm-lijst" aria-label="Gesprekken">
        <header>
          <h1>Berichten</h1>
          <button type="button" className="bm-icoon" aria-pressed={stil} aria-label={stil ? 'Je bent onzichtbaar' : 'Anderen zien dat je online bent'} title={stil ? 'Onzichtbaar' : 'Zichtbaar online'} onClick={() => void wisselStil()}>
            {stil ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
          </button>
          <button type="button" className="bm-nieuw" onClick={() => setNieuw(true)}>
            <PenLine size={17} aria-hidden /> Nieuw
          </button>
        </header>
        <Online onKies={(id) => post<{ sleutel: string }>(URL, { actie: 'start', wie: [id] }).then((d) => begonnen(d.sleutel)).catch((err: Error) => toast('error', err.message))} />
        {actief.length > 0 && <ul>{actief.map(rij)}</ul>}
        {rest.length > 0 && (
          <>
            {actief.length > 0 && <h2>Nog leeg</h2>}
            <ul>{rest.map(rij)}</ul>
          </>
        )}
      </aside>
      {open ? (
        <Venster key={open} mij={mij} sleutel={open} onTerug={() => ga(null)} onAnders={ververs} />
      ) : (
        <section className="bm-leeg">
          <Users size={44} aria-hidden />
          <p>Kies een gesprek</p>
        </section>
      )}
      {nieuw && <Nieuw onSluit={() => setNieuw(false)} onKlaar={begonnen} />}
    </div>
  )
}

/** Wie is er nu? Eén tik en je schrijft. */
function Online({ onKies }: { onKies: (id: number) => void }) {
  const [wie, setWie] = useState<Persoon[]>([])
  useEffect(() => {
    const kijk = () => {
      if (document.visibilityState === 'visible') haal<Vondst>(`${URL}/zoek`).then((d) => setWie(d.mensen)).catch(() => {})
    }
    kijk()
    const t = setInterval(kijk, 60_000)
    return () => clearInterval(t)
  }, [])
  if (!wie.length) return null
  return (
    <section className="bm-online" aria-label="Nu online">
      <h2>Online ({wie.length})</h2>
      <ul>
        {wie.map((p) => (
          <li key={p.id}>
            <button type="button" title={`${p.naam}, ${p.rol}`} onClick={() => onKies(p.id)}>
              <Beeld soort="direct" titel={p.naam} online />
              <span>{p.naam.split(' ')[0]}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Venster({ mij, sleutel, onTerug, onAnders }: { mij: number; sleutel: string; onTerug: () => void; onAnders: () => void }) {
  const [g, setG] = useState<GesprekOpen | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const [tekst, setTekst] = useState('')
  const [bezig, setBezig] = useState(false)
  const [info, setInfo] = useState(false)
  const [kies, setKies] = useState<Bericht | null>(null)
  const rol = useRef<HTMLDivElement>(null)
  const onderaan = useRef(true)
  const behoud = useRef<number | null>(null)
  const anders = useRef(onAnders)
  useEffect(() => {
    anders.current = onAnders
  })
  const pad = `${URL}?g=${encodeURIComponent(sleutel)}`

  const laad = useCallback(async () => {
    try {
      const d = (await haal<{ gesprek: GesprekOpen }>(pad)).gesprek
      // Wat al verder terug geladen was, blijft staan.
      setG((o) => {
        const eerste = d.berichten[0]?.id ?? Infinity
        const ouder = o?.berichten.filter((b) => b.id < eerste) ?? []
        return { ...d, berichten: [...ouder, ...d.berichten], meer: ouder.length ? o!.meer : d.meer }
      })
      const laatste = d.berichten.at(-1)?.id
      if (laatste && document.visibilityState === 'visible') {
        await post(URL, { g: sleutel, actie: 'gelezen', tot: laatste })
        window.dispatchEvent(new Event('berichten-gelezen'))
      }
      anders.current()
    } catch (err) {
      setFout((err as Error).message)
    }
  }, [pad, sleutel])

  useEffect(() => {
    void laad()
    // Live: de server zegt dat er iets veranderde, wij halen het op. Valt de lijn weg, dan herstelt de browser ze.
    const bron = new EventSource(`${URL}/stream?g=${encodeURIComponent(sleutel)}`)
    let eerste = true
    bron.addEventListener('update', () => {
      if (eerste) eerste = false
      else void laad()
    })
    const terug = () => document.visibilityState === 'visible' && void laad()
    document.addEventListener('visibilitychange', terug)
    return () => {
      bron.close()
      document.removeEventListener('visibilitychange', terug)
    }
  }, [laad, sleutel])

  // Onderaan blijven bij nieuwe berichten, tenzij je hoger aan het lezen bent.
  useLayoutEffect(() => {
    const e = rol.current
    if (!e) return
    if (behoud.current != null) {
      e.scrollTop = e.scrollHeight - behoud.current
      behoud.current = null
    } else if (onderaan.current) e.scrollTop = e.scrollHeight
  }, [g?.berichten])

  const ouder = async () => {
    if (!g?.berichten.length) return
    try {
      const d = (await haal<{ gesprek: GesprekOpen }>(`${pad}&voor=${g.berichten[0].id}`)).gesprek
      behoud.current = rol.current ? rol.current.scrollHeight - rol.current.scrollTop : null
      setG((o) => (o ? { ...o, berichten: [...d.berichten.filter((b) => !o.berichten.some((x) => x.id === b.id)), ...o.berichten], meer: d.meer } : o))
    } catch (err) {
      toast('error', (err as Error).message)
    }
  }
  const stuur = async () => {
    const t = tekst.trim()
    if (!t || bezig) return
    setBezig(true)
    try {
      await post(URL, { g: sleutel, actie: 'stuur', tekst: t })
      setTekst('')
      onderaan.current = true
      await laad()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  const doe = async (body: object, klaar: string) => {
    try {
      await post(URL, { g: sleutel, ...body })
      toast('success', klaar)
      setKies(null)
      await laad()
      return true
    } catch (err) {
      toast('error', (err as Error).message)
      return false
    }
  }
  const toets = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Op een gsm is Enter een nieuwe regel; daar is de knop vlakbij.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(hover: hover)').matches) {
      e.preventDefault()
      void stuur()
    }
  }

  const dagen = useMemo(() => {
    const m = new Map<string, Bericht[]>()
    for (const b of g?.berichten ?? []) {
      const d = dateStrBE(new Date(b.op))
      m.set(d, [...(m.get(d) ?? []), b])
    }
    return [...m.entries()]
  }, [g])

  if (fout && !g) {
    return (
      <section className="bm-leeg">
        <p>{fout}</p>
        <button type="button" className="bm-nieuw" onClick={onTerug}>Terug</button>
      </section>
    )
  }
  const online = g?.leden.filter((p) => p.online && p.id !== mij).length ?? 0
  const persoonlijk = g?.soort === 'direct'
  return (
    <section className="bm-venster" aria-label={g?.titel ?? 'Gesprek'}>
      <header>
        <button type="button" className="bm-icoon bm-terug" aria-label="Terug" onClick={onTerug}>
          <ArrowLeft size={20} aria-hidden />
        </button>
        {g && (
          <button type="button" className="bm-kop" onClick={() => setInfo(true)}>
            <Beeld soort={g.soort} titel={g.titel} online={persoonlijk && online > 0} />
            <span>
              <strong>{g.titel}</strong>
              <small>{persoonlijk && g.aantal === 2 ? (online ? 'Online' : 'Niet online') : `${g.aantal} mensen${online ? ` · ${online} online` : ''}`}</small>
            </span>
            <Info size={19} aria-hidden />
          </button>
        )}
      </header>
      <div
        ref={rol}
        className="bm-rol"
        aria-live="polite"
        onScroll={(e) => {
          const t = e.currentTarget
          onderaan.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80
        }}
      >
        {!g && <p className="bm-stil">Laden…</p>}
        {g?.meer && (
          <button type="button" className="bm-ouder" onClick={() => void ouder()}>
            Oudere berichten
          </button>
        )}
        {g && !g.berichten.length && <p className="bm-stil">{g.schrijven ? 'Zeg eens hallo 👋' : 'Nog geen berichten'}</p>}
        {dagen.map(([dag, bs]) => (
          <div key={dag} className="bm-dag">
            <h3>{dag === dateStrBE() ? 'Vandaag' : formatDateBE(`${dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            {bs.map((b, i) => {
              const zelfde = bs[i - 1]?.wie === b.wie && new Date(b.op).getTime() - new Date(bs[i - 1].op).getTime() < 5 * 60_000
              return (
                <article key={b.id} className={`bm-b${b.wie === mij ? ' ik' : ''}${zelfde ? ' vervolg' : ''}${b.weg ? ' weg' : ''}`}>
                  {!zelfde && b.wie !== mij && !(persoonlijk && g!.aantal === 2) && <strong>{b.naam}</strong>}
                  <button type="button" className="bm-bol" disabled={b.weg} onClick={() => setKies(b)}>
                    {b.weg ? 'Bericht verwijderd' : b.tekst}
                    <time dateTime={b.op}>{formatTimeBE(b.op)}</time>
                  </button>
                </article>
              )
            })}
          </div>
        ))}
      </div>
      {g?.blok ? (
        <p className="bm-lees">Geblokkeerd. <button type="button" onClick={() => void doe({ actie: 'blok', aan: false }, 'Niet meer geblokkeerd')}>Ongedaan maken</button></p>
      ) : g && !g.schrijven ? (
        <p className="bm-lees">Hier kan je enkel lezen</p>
      ) : (
        <form
          className="bm-schrijf"
          onSubmit={(e) => {
            e.preventDefault()
            void stuur()
          }}
        >
          <textarea rows={1} value={tekst} maxLength={2000} placeholder="Bericht" aria-label="Bericht" onChange={(e) => setTekst(e.target.value)} onKeyDown={toets} />
          <button type="submit" aria-label="Verstuur" disabled={bezig || !tekst.trim()}>
            <SendHorizontal size={20} aria-hidden />
          </button>
        </form>
      )}

      {kies && g && (
        <FedDialoog titel="Bericht" onClose={() => setKies(null)}>
          <p className="bm-citaat">{kies.tekst}</p>
          <div className="bm-acties">
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(kies.tekst)
                  .then(() => setKies(null))
                  .catch(() => toast('error', 'Kopiëren lukt hier niet'))
              }
            >
              Kopieer
            </button>
            {(kies.wie === mij || g.baas) && (
              <button type="button" className="rood" onClick={() => void doe({ actie: 'wis', bericht: kies.id }, 'Verwijderd')}>
                <Trash2 size={17} aria-hidden /> Verwijder
              </button>
            )}
            {kies.wie !== mij && (
              <button type="button" onClick={() => void doe({ actie: 'meld', bericht: kies.id }, 'Gemeld aan de federatie')}>
                <Flag size={17} aria-hidden /> Meld aan de federatie
              </button>
            )}
          </div>
        </FedDialoog>
      )}
      {info && g && (
        <FedDialoog titel={g.titel} onClose={() => setInfo(false)}>
          <div className="bm-acties">
            <button type="button" onClick={() => void doe({ actie: 'demp', aan: !g.gedempt }, g.gedempt ? 'Meldingen aan' : 'Gedempt')}>
              {g.gedempt ? <Bell size={17} aria-hidden /> : <BellOff size={17} aria-hidden />} {g.gedempt ? 'Meldingen aan' : 'Demp'}
            </button>
            {g.soort === 'direct' && !g.blok && (
              <button type="button" className="rood" onClick={() => void doe({ actie: 'blok', aan: true }, 'Geblokkeerd').then((ok) => ok && setInfo(false))}>
                <Ban size={17} aria-hidden /> Blokkeer
              </button>
            )}
            {g.soort === 'groep' && (
              <button type="button" className="rood" onClick={() => void post(URL, { g: sleutel, actie: 'verlaat' }).then(onTerug).then(onAnders).catch((err: Error) => toast('error', err.message))}>
                <LogOut size={17} aria-hidden /> Verlaat
              </button>
            )}
          </div>
          {g.leden.length > 0 ? (
            <ul className="bm-mensen">
              {[...g.leden].sort((a, b) => Number(b.online) - Number(a.online)).map((p) => (
                <li key={p.id}>
                  <Beeld soort="direct" titel={p.naam} online={p.online} />
                  <span>
                    <strong>{p.naam}</strong>
                    <small>{p.rol}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bm-stil">{g.aantal} mensen</p>
          )}
        </FedDialoog>
      )}
    </section>
  )
}

/** Iemand zoeken, meerdere mensen voor een groep, of de begeleiding van een andere ploeg. */
function Nieuw({ onSluit, onKlaar }: { onSluit: () => void; onKlaar: (sleutel: string) => void }) {
  const [q, setQ] = useState('')
  const [vondst, setVondst] = useState<Vondst>({ mensen: [], ploegen: [] })
  const [gekozen, setGekozen] = useState<Persoon[]>([])
  const [naam, setNaam] = useState('')
  const [bezig, setBezig] = useState(false)
  useEffect(() => {
    let weg = false
    const t = setTimeout(
      () => haal<Vondst>(`${URL}/zoek?q=${encodeURIComponent(q)}`).then((d) => !weg && setVondst(d)).catch(() => {}),
      q ? 250 : 0,
    )
    return () => {
      weg = true
      clearTimeout(t)
    }
  }, [q])
  const begin = async (body: object) => {
    setBezig(true)
    try {
      onKlaar((await post<{ sleutel: string }>(URL, body)).sleutel)
    } catch (err) {
      toast('error', (err as Error).message)
      setBezig(false)
    }
  }
  const erin = (p: Persoon) => gekozen.some((x) => x.id === p.id)
  const lijst = vondst.mensen.filter((p) => !erin(p))
  return (
    <FedDialoog titel="Nieuw gesprek" onClose={onSluit}>
      <div className="bm-zoek">
        <Search size={18} aria-hidden />
        <input type="search" value={q} placeholder="Naam of ploeg" aria-label="Zoek een persoon of ploeg" onChange={(e) => setQ(e.target.value)} />
      </div>
      {gekozen.length > 0 && (
        <div className="bm-gekozen">
          {gekozen.map((p) => (
            <button key={p.id} type="button" aria-label={`${p.naam} weghalen`} onClick={() => setGekozen(gekozen.filter((x) => x.id !== p.id))}>
              {p.naam} <X size={14} aria-hidden />
            </button>
          ))}
          {gekozen.some((p) => p.kind) && <p>Bij een minderjarige zit altijd een ouder mee in het gesprek.</p>}
          {gekozen.length > 1 && <input value={naam} maxLength={60} placeholder="Naam van de groep" aria-label="Naam van de groep" onChange={(e) => setNaam(e.target.value)} />}
          <button type="button" className="bm-start" disabled={bezig} onClick={() => void begin({ actie: 'start', wie: gekozen.map((p) => p.id), naam })}>
            {gekozen.length > 1 ? `Maak groep (${gekozen.length})` : 'Schrijf'}
          </button>
        </div>
      )}
      <ul className="bm-mensen kies">
        {vondst.ploegen.map((t) => (
          <li key={`p${t.id}`}>
            <button type="button" disabled={bezig} onClick={() => void begin({ actie: 'ploeg', ploeg: t.id })}>
              <Beeld soort="tussen" titel={t.naam} />
              <span>
                <strong>{t.naam}</strong>
                <small>{q ? 'Begeleiding van de ploeg' : 'Volgende tegenstander'}</small>
              </span>
            </button>
          </li>
        ))}
        {lijst.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setGekozen([...gekozen, p])}>
              <Beeld soort="direct" titel={p.naam} online={p.online} />
              <span>
                <strong>{p.naam}</strong>
                <small>{[p.rol, p.club].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          </li>
        ))}
        {q.trim().length >= 2 && !lijst.length && !vondst.ploegen.length && <li className="bm-stil">Niemand gevonden</li>}
      </ul>
    </FedDialoog>
  )
}
