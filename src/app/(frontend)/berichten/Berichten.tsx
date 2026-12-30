'use client'

import { ArrowLeft, ArrowLeftRight, Ban, Bell, BellOff, BellRing, Building2, ChartBarBig, Check, CheckCheck, ChevronDown, CircleAlert, Eye, EyeOff, Flag, HandHelping, Image as Foto, Info, Lock, LockOpen, LogOut, Megaphone, Plus, Search, SendHorizontal, Shield, Shirt, SquarePen, Trash2, UserRound, Users, Volleyball, X, type LucideIcon } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { EMOJI } from '@/lib/bericht-emoji'
import type { Bericht, Gesprek, GesprekOpen, Persoon, Soort, Vondst } from '@/lib/berichten'
import { dateStrBE, formatDateBE, formatTimeBE } from '@/lib/datetime'
import { kaal } from '@/lib/leden-lijst'
import { post } from '@/lib/post'

const ICOON: Record<Soort, LucideIcon> = { allen: Megaphone, federatie: Building2, clubs: Building2, scheids: Volleyball, club: Shield, staf: Shield, ploeg: Shirt, tussen: ArrowLeftRight, helpt: HandHelping, direct: UserRound, groep: Users }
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

/** `personen`: mag ik ook mensen zoeken en schrijven? Wie enkel een club koos, leest mee en kan vragen om lid te worden. */
export function Berichten({ mij, begin, stilBegin, personen }: { mij: number; begin: Gesprek[]; stilBegin: boolean; personen: boolean }) {
  const router = useRouter()
  const vraag = useSearchParams()
  const open = vraag.get('g')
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
  // Vanaf een ledenfiche (?met=12) of een account (?aan=5): meteen in het gesprek.
  const met = vraag.get('met')
  const aan = vraag.get('aan')
  const gevraagd = useRef('')
  useEffect(() => {
    if ((!met && !aan) || gevraagd.current === `${met}|${aan}`) return
    gevraagd.current = `${met}|${aan}`
    post<{ sleutel: string }>(URL, met ? { actie: 'lid', lid: Number(met) } : { actie: 'start', wie: [Number(aan)] })
      .then((d) => router.replace(`/berichten?g=${encodeURIComponent(d.sleutel)}`, { scroll: false }))
      .catch((err: Error) => {
        toast('error', err.message)
        router.replace('/berichten', { scroll: false })
      })
  }, [met, aan, router])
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

  const [zoek, setZoek] = useState('')
  const [vondst, setVondst] = useState<Vondst>({ mensen: [], ploegen: [] })
  const q = zoek.trim().toLowerCase()
  useEffect(() => {
    if (q.length < 2) return
    let weg = false
    const t = setTimeout(() => haal<Vondst>(`${URL}/zoek?q=${encodeURIComponent(q)}`).then((d) => !weg && setVondst(d)).catch(() => {}), 250)
    return () => {
      weg = true
      clearTimeout(t)
    }
  }, [q])
  const start = (body: object) =>
    post<{ sleutel: string }>(URL, body)
      .then((d) => {
        setZoek('')
        begonnen(d.sleutel)
      })
      .catch((err: Error) => toast('error', err.message))

  const past = (g: Gesprek) => !q || g.titel.toLowerCase().includes(q)
  // Wat nieuw is staat bovenaan, daarna het laatst gebruikte. Groepen zonder berichten zijn tegels: klaar om te schrijven.
  const actief = lijst.filter((g) => g.laatste && past(g)).sort((a, b) => Number(b.nieuw) - Number(a.nieuw))
  const leeg = lijst.filter((g) => !g.laatste && past(g))
  const mensen = q.length < 2 ? [] : vondst.mensen
  const ploegen = q.length < 2 ? [] : vondst.ploegen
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
        <header className="bm-top">
          <h1>Berichten</h1>
          {personen && (
            <button type="button" className="bm-nieuw" onClick={() => setNieuw(true)}>
              <SquarePen size={18} aria-hidden /> Nieuw bericht
            </button>
          )}
        </header>
        {!personen && <WordLid />}
        {personen && (
          <div className="bm-boven">
            <label className="bm-zoek">
              <Search size={18} aria-hidden />
              <input type="search" value={zoek} placeholder="Naam of ploeg" aria-label="Zoek een gesprek, persoon of ploeg" onChange={(e) => setZoek(e.target.value)} />
            </label>
          </div>
        )}
        {personen && !q && <Online onKies={(id) => void start({ actie: 'start', wie: [id] })} />}
        {actief.length > 0 && <ul>{actief.map(rij)}</ul>}
        <Tegels titel="Schrijf naar" lijst={leeg.filter((g) => g.schrijven)} open={open} uit={Boolean(q)} onKies={ga} />
        <Tegels titel="Je leest mee" lijst={leeg.filter((g) => !g.schrijven)} open={open} uit={Boolean(q)} onKies={ga} />
        {(mensen.length > 0 || ploegen.length > 0) && (
          <ul className="bm-mensen kies">
            {ploegen.map((t) => (
              <li key={`p${t.id}`}>
                <button type="button" onClick={() => void start({ actie: 'ploeg', ploeg: t.id })}>
                  <Beeld soort="tussen" titel={t.naam} />
                  <span>
                    <strong>{t.naam}</strong>
                    <small>Begeleiding</small>
                  </span>
                </button>
              </li>
            ))}
            {mensen.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => void start({ actie: 'start', wie: [p.id] })}>
                  <Beeld soort="direct" titel={p.naam} online={p.online} />
                  <span>
                    <strong>{p.naam}</strong>
                    <small>{[p.rol, p.club].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {q.length >= 2 && !actief.length && !leeg.length && !mensen.length && !ploegen.length && <p className="bm-stil">Niets gevonden</p>}
        {personen && !q && (
          <button type="button" className="bm-zichtbaar" aria-pressed={!stil} onClick={() => void wisselStil()}>
            {stil ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
            {stil ? 'Je bent onzichtbaar' : 'Anderen zien dat je online bent'}
          </button>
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

/** De groepen waar nog niets in staat, als kleine tegels. Meer dan drie ploegen zitten samen in één tegel. */
function Tegels({ titel, lijst, open, uit, onKies }: { titel: string; lijst: Gesprek[]; open: string | null; uit: boolean; onKies: (g: string) => void }) {
  const [toon, setToon] = useState(false)
  if (!lijst.length) return null
  const ploegen = lijst.filter((g) => g.soort === 'ploeg').sort((a, b) => a.titel.localeCompare(b.titel, 'nl', { numeric: true }))
  const samen = !uit && ploegen.length > 3
  const los = samen ? lijst.filter((g) => g.soort !== 'ploeg') : lijst
  const tegel = (g: Gesprek, icoon = true) => {
    const Icoon = ICOON[g.soort]
    return (
      <button key={g.sleutel} type="button" aria-current={open === g.sleutel || undefined} onClick={() => onKies(g.sleutel)}>
        {icoon && <Icoon size={18} aria-hidden />}
        <span>{g.titel}</span>
      </button>
    )
  }
  return (
    <section className="bm-schrijfnaar" aria-label={titel}>
      {!uit && <h2>{titel}</h2>}
      <div className="bm-tegels">
        {los.map((g) => tegel(g))}
        {samen && (
          <button type="button" aria-expanded={toon} onClick={() => setToon(!toon)}>
            <Shirt size={18} aria-hidden />
            <span>Een ploeg</span>
            <small>{ploegen.length}</small>
            <ChevronDown size={17} className="pijl" aria-hidden />
          </button>
        )}
      </div>
      {samen && toon && <div className="bm-tegels ploegen">{ploegen.map((g) => tegel(g, false))}</div>}
    </section>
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
  const [extra, setExtra] = useState(false)
  const [belangrijk, setBelangrijk] = useState(false)
  // null = geen poll; anders de keuzes, met altijd één leeg vak om verder te typen.
  const [poll, setPoll] = useState<string[] | null>(null)
  const [foto, setFoto] = useState<{ bestand: File; url: string } | null>(null)
  const kiesFoto = useRef<HTMLInputElement>(null)
  const zetFoto = (f: File | null) => {
    if (foto) window.URL.revokeObjectURL(foto.url)
    setFoto(f ? { bestand: f, url: window.URL.createObjectURL(f) } : null)
    setExtra(false)
  }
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

  // Een foto die later binnenkomt, duwt de rest omhoog: onderaan blijven.
  const naarOnder = () => {
    if (onderaan.current && rol.current) rol.current.scrollTop = rol.current.scrollHeight
  }

  // Wordt het invoervak hoger, dan blijft het laatste bericht zichtbaar.
  useEffect(naarOnder, [extra, poll, foto, belangrijk])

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
    if ((!t && !foto) || bezig) return
    setBezig(true)
    try {
      if (foto) {
        const f = new FormData()
        f.set('g', sleutel)
        f.set('tekst', t)
        f.set('foto', await verklein(foto.bestand))
        const res = await fetch(URL, { method: 'POST', credentials: 'include', body: f })
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Versturen lukte niet')
        zetFoto(null)
      } else await post(URL, { g: sleutel, actie: 'stuur', tekst: t, belangrijk, ...(poll ? { poll: poll.filter((x) => x.trim()) } : {}) })
      setTekst('')
      setPoll(null)
      setBelangrijk(false)
      setExtra(false)
      onderaan.current = true
      await laad()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  const doe = async (body: object, klaar?: string) => {
    try {
      await post(URL, { g: sleutel, ...body })
      if (klaar) toast('success', klaar)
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
        {g && !g.berichten.length && <p className="bm-stil"><Ic>{g.schrijven ? 'Zeg eens hallo 👋' : 'Nog geen berichten'}</Ic></p>}
        {dagen.map(([dag, bs]) => (
          <div key={dag} className="bm-dag">
            <h3>{dag === dateStrBE() ? 'Vandaag' : formatDateBE(`${dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            {bs.map((b, i) => {
              const zelfde = bs[i - 1]?.wie === b.wie && new Date(b.op).getTime() - new Date(bs[i - 1].op).getTime() < 5 * 60_000
              return (
                <article key={b.id} className={`bm-b${b.wie === mij ? ' ik' : ''}${zelfde ? ' vervolg' : ''}${b.weg ? ' weg' : ''}${b.belangrijk ? ' belangrijk' : ''}`}>
                  {!zelfde && b.wie !== mij && !(persoonlijk && g!.aantal === 2) && <strong>{b.naam}</strong>}
                  <button type="button" className="bm-bol" disabled={b.weg} onClick={() => setKies(b)}>
                    {b.belangrijk && <em><CircleAlert size={15} aria-hidden /> Belangrijk</em>}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {b.foto && <img src={`${URL}/foto?g=${encodeURIComponent(sleutel)}&id=${b.id}`} alt={b.tekst || `Foto van ${b.naam}`} loading="lazy" onLoad={naarOnder} />}
                    {b.weg ? 'Bericht verwijderd' : b.tekst}
                    <time dateTime={b.op}>{formatTimeBE(b.op)}</time>
                  </button>
                  {b.poll && <Stemmen poll={b.poll} onStem={(i) => void doe({ actie: 'stem', bericht: b.id, waarde: i })} />}
                  {b.belangrijk && !b.gelezen && (
                    <button type="button" className="bm-las" onClick={() => void doe({ actie: 'las', bericht: b.id })}>
                      <Check size={18} strokeWidth={3} aria-hidden /> Gelezen
                    </button>
                  )}
                  {b.emoji.length > 0 && (
                    <div className="bm-emoji">
                      {b.emoji.map((x) => (
                        <button key={x.e} type="button" aria-pressed={x.ik} aria-label={`${x.e} ${x.n}`} onClick={() => void doe({ actie: 'emoji', bericht: b.id, waarde: x.e })}>
                          {x.e} {x.n}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ))}
      </div>
      {g?.blok ? (
        <p className="bm-lees">Geblokkeerd. <button type="button" onClick={() => void doe({ actie: 'blok', aan: false }, 'Niet meer geblokkeerd')}>Ongedaan maken</button></p>
      ) : g && !g.schrijven ? (
        <p className="bm-lees"><Lock size={15} aria-hidden /> Enkel lezen en reageren</p>
      ) : (
        <form
          className="bm-schrijf"
          onSubmit={(e) => {
            e.preventDefault()
            void stuur()
          }}
        >
 {(foto || poll || belangrijk) && (
            <div className="bm-extra">
              {belangrijk && <span className="rood"><CircleAlert size={16} aria-hidden /> Belangrijk <button type="button" aria-label="Niet belangrijk" onClick={() => setBelangrijk(false)}><X size={15} aria-hidden /></button></span>}
              {foto && (
                <span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={foto.url} alt="Gekozen foto" />
                  <button type="button" aria-label="Foto weghalen" onClick={() => zetFoto(null)}><X size={15} aria-hidden /></button>
                </span>
              )}
              {poll && (
                <div className="bm-pollmaak">
                  {poll.map((o, i) => (
                    <input
                      key={i}
                      value={o}
                      maxLength={80}
                      placeholder={`Keuze ${i + 1}`}
                      aria-label={`Keuze ${i + 1}`}
                      onChange={(e) => {
                        const n = poll.map((x, j) => (j === i ? e.target.value : x))
                        setPoll(n.at(-1)?.trim() && n.length < 8 ? [...n, ''] : n)
                      }}
                    />
                  ))}
                  <button type="button" onClick={() => setPoll(null)}><X size={15} aria-hidden /> Geen poll</button>
                </div>
              )}
            </div>
          )}
          {extra && (
            <div className="bm-meer" role="group" aria-label="Toevoegen">
              <button type="button" onClick={() => { setPoll(null); setBelangrijk(false); kiesFoto.current?.click() }}><Foto size={20} aria-hidden /> Foto</button>
              <button type="button" onClick={() => { zetFoto(null); setPoll(['', '']); }}><ChartBarBig size={20} aria-hidden /> Poll</button>
              {g?.baas && <button type="button" onClick={() => { zetFoto(null); setBelangrijk(true) }}><CircleAlert size={20} aria-hidden /> Belangrijk</button>}
            </div>
          )}
          <input ref={kiesFoto} type="file" accept="image/*" hidden aria-label="Kies een foto" onChange={(e) => { zetFoto(e.target.files?.[0] ?? null); e.target.value = '' }} />
          <button type="button" className="bm-meerknop" aria-expanded={extra} aria-label="Foto, poll of belangrijk" onClick={() => setExtra((x) => !x)}>
            <Plus size={22} aria-hidden />
          </button>
          <textarea rows={1} value={tekst} maxLength={2000} placeholder={poll ? 'Je vraag' : 'Bericht'} aria-label="Bericht" onChange={(e) => setTekst(e.target.value)} onKeyDown={toets} />
          <button type="submit" aria-label="Verstuur" disabled={bezig || (!tekst.trim() && !foto)}>
            <SendHorizontal size={20} aria-hidden />
          </button>
        </form>
      )}

      {kies && g && (
        <FedDialoog titel="Bericht" onClose={() => setKies(null)}>
          <div className="bm-kiesemoji" role="group" aria-label="Reageer">
            {EMOJI.map((e) => (
              <button key={e} type="button" aria-label={e} aria-pressed={kies.emoji.some((x) => x.e === e && x.ik)} onClick={() => void doe({ actie: 'emoji', bericht: kies.id, waarde: e })}>{e}</button>
            ))}
          </div>
          {kies.tekst && <p className="bm-citaat">{kies.tekst}</p>}
          {(kies.wie === mij || g.baas) && <Lezers sleutel={sleutel} bericht={kies} />}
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
            {g.baas && g.soort !== 'allen' && g.soort !== 'club' && (
              <button type="button" onClick={() => void doe({ actie: 'slot', aan: !g.slot }, g.slot ? 'Iedereen kan schrijven' : 'Enkel de leiding schrijft')}>
                {g.slot ? <LockOpen size={17} aria-hidden /> : <Lock size={17} aria-hidden />} {g.slot ? 'Iedereen schrijft' : 'Enkel lezen'}
              </button>
            )}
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

/** Een foto van 5 MB hoeft niet door de lucht: eerst verkleinen. Lukt dat niet, dan gaat het origineel. */
async function verklein(f: File): Promise<File> {
  try {
    const beeld = await createImageBitmap(f)
    const s = Math.min(1, 1600 / Math.max(beeld.width, beeld.height))
    const doek = document.createElement('canvas')
    doek.width = Math.round(beeld.width * s)
    doek.height = Math.round(beeld.height * s)
    doek.getContext('2d')!.drawImage(beeld, 0, 0, doek.width, doek.height)
    const b = await new Promise<Blob | null>((ok) => doek.toBlob(ok, 'image/jpeg', 0.85))
    return b && b.size < f.size ? new File([b], 'foto.jpg', { type: 'image/jpeg' }) : f
  } catch {
    return f
  }
}

function Stemmen({ poll, onStem }: { poll: NonNullable<Bericht['poll']>; onStem: (i: number) => void }) {
  const totaal = poll.opties.reduce((n, o) => n + o.n, 0)
  return (
    <ul className="bm-poll">
      {poll.opties.map((o, i) => {
        const deel = totaal ? Math.round((o.n / totaal) * 100) : 0
        return (
          <li key={o.tekst}>
            <button type="button" aria-pressed={poll.mijn === i} aria-label={`${o.tekst}: ${o.n} van ${totaal}`} onClick={() => onStem(i)} style={{ '--deel': `${deel}%` } as CSSProperties}>
              <span>{o.tekst}</span>
              <b>{o.n}</b>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Wie las het, wie nog niet. */
function Lezers({ sleutel, bericht }: { sleutel: string; bericht: Bericht }) {
  const [d, setD] = useState<{ gelezen: Persoon[]; niet: Persoon[]; kanHerinneren: boolean } | null>(null)
  const [verwittigd, setVerwittigd] = useState(false)
  useEffect(() => {
    let weg = false
    haal<NonNullable<typeof d>>(`${URL}?g=${encodeURIComponent(sleutel)}&las=${bericht.id}`).then((x) => !weg && setD(x)).catch(() => {})
    return () => {
      weg = true
    }
  }, [sleutel, bericht.id])
  if (!d) return null
  const herinner = () =>
    post<{ verwittigd: number }>(URL, { g: sleutel, actie: 'herinner', bericht: bericht.id })
      .then((r) => {
        setVerwittigd(true)
        toast('success', `${r.verwittigd} herinnerd`)
      })
      .catch((err: Error) => toast('error', err.message))
  const namen = (l: Persoon[]) => l.map((p) => p.naam).join(', ')
  return (
    <div className="bm-lezers">
      <details>
        <summary><CheckCheck size={17} aria-hidden /> Gelezen <b>{d.gelezen.length}/{d.gelezen.length + d.niet.length}</b></summary>
        {d.gelezen.length > 0 && <p>{namen(d.gelezen)}</p>}
        {d.niet.length > 0 && <p className="niet">Nog niet: {namen(d.niet)}</p>}
      </details>
      {d.kanHerinneren && d.niet.length > 0 && (
        <button type="button" disabled={verwittigd} onClick={() => void herinner()}><BellRing size={16} aria-hidden /> Herinner {d.niet.length}</button>
      )}
    </div>
  )
}

/** Iemand zoeken, meerdere mensen voor een groep, of de begeleiding van een andere ploeg. */
function Nieuw({ onSluit, onKlaar }: { onSluit: () => void; onKlaar: (sleutel: string) => void }) {
  const [q, setQ] = useState('')
  const [bekend, setBekend] = useState<Vondst | null>(null)
  const [gevonden, setGevonden] = useState<{ q: string; v: Vondst } | null>(null)
  const [groep, setGroep] = useState(false)
  const [gekozen, setGekozen] = useState<Persoon[]>([])
  const [naam, setNaam] = useState('')
  const [bezig, setBezig] = useState(false)
  const zoek = kaal(q.trim())
  useEffect(() => {
    haal<Vondst>(`${URL}/zoek?alle=1`)
      .then(setBekend)
      .catch(() => setBekend({ mensen: [], ploegen: [] }))
  }, [])
  // Wie je kent, staat er meteen; de server zoekt er de rest bij.
  useEffect(() => {
    if (zoek.length < 2) return
    let weg = false
    const t = setTimeout(() => haal<Vondst>(`${URL}/zoek?q=${encodeURIComponent(q.trim())}`).then((v) => !weg && setGevonden({ q: zoek, v })).catch(() => {}), 250)
    return () => {
      weg = true
      clearTimeout(t)
    }
  }, [q, zoek])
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
  const kies = (p: Persoon) => (groep ? setGekozen(erin(p) ? gekozen.filter((x) => x.id !== p.id) : [...gekozen, p]) : void begin({ actie: 'start', wie: [p.id] }))
  const hier = (bekend?.mensen ?? []).filter((p) => !zoek || kaal(`${p.naam} ${p.rol} ${p.club}`).includes(zoek))
  const erbij = zoek.length >= 2 && gevonden?.q === zoek ? gevonden.v : { mensen: [], ploegen: [] }
  const mensen = [...hier, ...erbij.mensen.filter((p) => !hier.some((x) => x.id === p.id))].sort((a, b) => Number(b.online) - Number(a.online) || a.naam.localeCompare(b.naam, 'nl'))
  const ploegen = zoek ? erbij.ploegen : (bekend?.ploegen ?? [])
  const delen = ([['ploeg', 'Mijn ploeg'], ['club', 'Mijn club'], ['ander', 'Anderen']] as const).map(([bij, titel]) => ({ titel, lijst: mensen.filter((p) => p.bij === bij) })).filter((d) => d.lijst.length)
  return (
    <FedDialoog titel={groep ? 'Nieuwe groep' : 'Nieuw bericht'} onClose={onSluit}>
      <div className="bm-boven">
        <label className="bm-zoek">
          <Search size={18} aria-hidden />
          <input type="search" value={q} placeholder="Zoek een naam" aria-label="Zoek een persoon of ploeg" onChange={(e) => setQ(e.target.value)} />
        </label>
        <button
          type="button"
          className="bm-groep"
          aria-pressed={groep}
          onClick={() => {
            setGroep(!groep)
            setGekozen([])
          }}
        >
          <Users size={18} aria-hidden /> Groep
        </button>
      </div>
      {gekozen.length > 0 && (
        <div className="bm-gekozen">
          {gekozen.map((p) => (
            <button key={p.id} type="button" aria-label={`${p.naam} weghalen`} onClick={() => kies(p)}>
              {p.naam} <X size={14} aria-hidden />
            </button>
          ))}
          {gekozen.length > 1 && <input value={naam} maxLength={60} placeholder="Naam van de groep" aria-label="Naam van de groep" onChange={(e) => setNaam(e.target.value)} />}
          <button type="button" className="bm-start" disabled={bezig} onClick={() => void begin({ actie: 'start', wie: gekozen.map((p) => p.id), naam })}>
            {gekozen.length > 1 ? `Maak groep (${gekozen.length})` : 'Schrijf'}
          </button>
        </div>
      )}
      {!bekend && <p className="bm-stil" role="status">Even…</p>}
      {delen.map((d) => (
        <section key={d.titel} className="bm-deel" aria-label={d.titel}>
          <h3>{d.titel}</h3>
          <ul className="bm-mensen kies">
            {d.lijst.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={bezig} aria-pressed={groep ? erin(p) : undefined} onClick={() => kies(p)}>
                  <Beeld soort="direct" titel={p.naam} online={p.online} />
                  <span>
                    <strong>{p.naam}</strong>
                    <small>{[p.rol, d.titel === 'Anderen' ? p.club : '', p.kind ? 'een ouder leest mee' : ''].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groep && ploegen.length > 0 && (
        <section className="bm-deel" aria-label="Andere ploegen">
          <h3>{zoek ? 'Andere ploegen' : 'Volgende tegenstander'}</h3>
          <ul className="bm-mensen kies">
            {ploegen.map((t) => (
              <li key={t.id}>
                <button type="button" disabled={bezig} onClick={() => void begin({ actie: 'ploeg', ploeg: t.id })}>
                  <Beeld soort="tussen" titel={t.naam} />
                  <span>
                    <strong>{t.naam}</strong>
                    <small>Begeleiding van de ploeg</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bekend && !mensen.length && !ploegen.length && <p className="bm-stil">{zoek ? 'Niemand gevonden' : 'Typ een naam om iemand te zoeken.'}</p>}
    </FedDialoog>
  )
}

/** Wie enkel een club koos, kan nog niemand schrijven: zijn club maakt hem eerst lid. Eén tik en ze weet het. */
function WordLid() {
  const [staat, setStaat] = useState<'vraag' | 'bezig' | 'gevraagd'>('vraag')
  if (staat === 'gevraagd') return <p className="bm-wordlid" role="status"><Check size={18} aria-hidden /> Gevraagd aan je club</p>
  return (
    <button
      type="button"
      className="bm-nieuw bm-wordlid"
      disabled={staat === 'bezig'}
      onClick={() => {
        setStaat('bezig')
        post('/api/club/lid-vragen', {})
          .then(() => setStaat('gevraagd'))
          .catch((err: Error) => {
            toast('error', err.message)
            setStaat('vraag')
          })
      }}
    >
      Word lid om te schrijven
    </button>
  )
}
