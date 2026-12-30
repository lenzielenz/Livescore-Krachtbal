'use client'

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'

import { Avatar } from '@/components/Avatar'
import Ic from '@/components/Ic'
import { KrachtbalIcon } from '@/components/KrachtbalIcon'
import { formatTimeBE } from '@/lib/datetime'
import type { KrachtbalKleur } from '@/lib/reeksen'
import { AANMOEDIGING, hoeLang, stroom, telling, type Beeld, type Bericht } from '@/lib/supporters'

import { plaatsBeeld } from './beeld'
import './supporters.css'

export type ReactieNaam = 'clap' | 'fire' | 'heart' | 'goal' | 'wow' | 'rocket'
const REACTIES: [ReactieNaam, string, string][] = [
  ['clap', '👏', 'Applaus'],
  ['fire', '🔥', 'Vuur'],
  ['heart', '❤️', 'Hartje'],
  ['goal', '', 'Doelpunt'],
  ['wow', '😮', 'Wauw'],
  ['rocket', '🚀', 'Rugworp'],
]
/** De bal bij "doelpunt" is de echte krachtbal, in de kleur van de reeks. */
export const reactieBeeld = (naam: string, kleur: KrachtbalKleur, size = '1.15em'): ReactNode =>
  naam === 'goal' ? <KrachtbalIcon size={size} kleur={kleur} naam="" style={{ verticalAlign: '-0.18em' }} /> : (REACTIES.find((r) => r[0] === naam)?.[1] ?? null)

const PER_KEER = 15
const uur = (at: number) => formatTimeBE(new Date(at).toISOString())

const Hart = ({ vol }: { vol: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill={vol ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M12 20.5C5.5 16 3 12.6 3 9a4.8 4.8 0 0 1 9-2.4A4.8 4.8 0 0 1 21 9c0 3.6-2.5 7-9 11.5Z" /></svg>
)
const Stuur = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
)

export type SupportersProps = {
  matchId: number
  /** Reageren en schrijven kan nu: op de speeldag, tijdens de wedstrijd en tot een uur erna. */
  open: boolean
  afgelopen: boolean
  kijkers: number
  tellers: Record<string, number>
  berichten: Bericht[]
  beelden: Beeld[]
  /** Mag deze reeks foto's (nooit bij de jeugd) en staat het venster open? */
  fotoOpen: boolean
  ikId: number | null
  /** De federatie kan een bericht of foto van een ander weghalen. */
  beheer: boolean
  balKleur: KrachtbalKleur
  opReactie: (naam: ReactieNaam, ev: MouseEvent<HTMLButtonElement>) => void
  opHart: (b: Bericht) => void
  opBeeld: (b: Beeld) => void
  opBeeldWeg: (id: number) => void
  /** De clubkleuren-viering, enkel als er iets te vieren valt. */
  vieren?: ReactNode
}

/** Alles van de supporters op één plek: reageren, schrijven en foto's. Wie niet ingelogd is, ziet hoeveel er leeft. */
export function Supporters(p: SupportersProps) {
  const { matchId, open, berichten, beelden, ikId } = p
  const [filter, setFilter] = useState<'alles' | 'berichten' | 'fotos'>('alles')
  const [toon, setToon] = useState(PER_KEER)
  const [tekst, setTekst] = useState('')
  const [antwoordOp, setAntwoordOp] = useState<Bericht | null>(null)
  const [wijzig, setWijzig] = useState<{ id: number; tekst: string } | null>(null)
  const [bezig, setBezig] = useState<'bericht' | 'beeld' | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const [groot, setGroot] = useState<Beeld | null>(null)
  const [nu, setNu] = useState<number | null>(null)
  const invoer = useRef<HTMLInputElement>(null)
  const bestand = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setNu(Date.now())
    const t = setInterval(() => setNu(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [berichten.length, beelden.length])
  useEffect(() => {
    if (!fout) return
    const t = setTimeout(() => setFout(null), 5000)
    return () => clearTimeout(t)
  }, [fout])

  const reacties = useMemo(() => Object.values(p.tellers).reduce((s, n) => s + (Number.isFinite(n) ? Math.max(0, n) : 0), 0), [p.tellers])
  const items = useMemo(() => stroom(filter === 'fotos' ? [] : berichten, filter === 'berichten' ? [] : beelden), [filter, berichten, beelden])
  const samen = telling(reacties, berichten.length, beelden.length)

  // Wat binnenkomt terwijl je verder naar onder leest: een knop brengt je terug naar boven.
  const top = useRef<HTMLDivElement>(null)
  const bovenInBeeld = useRef(true)
  const [nieuw, setNieuw] = useState(0)
  const aantal = berichten.length + beelden.length
  const vorig = useRef(aantal)
  useEffect(() => {
    const el = top.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const kijker = new IntersectionObserver(([e]) => {
      // Onder beeld telt niet: dan ben je er nog niet aan toe.
      bovenInBeeld.current = e.isIntersecting || e.boundingClientRect.top > 0
      if (bovenInBeeld.current) setNieuw(0)
    })
    kijker.observe(el)
    return () => kijker.disconnect()
  }, [])
  useEffect(() => {
    if (aantal > vorig.current && !bovenInBeeld.current) setNieuw((n) => n + aantal - vorig.current)
    vorig.current = aantal
  }, [aantal])

  if (ikId == null) {
    if (!open && !samen) return null
    const terug = `?next=/match/${matchId}`
    return (
      <section className="sup sup-gast" aria-label="Supporters">
        <h2 className="sup-titel">Supporters</h2>
        {samen && <p className="sup-telling">{samen}</p>}
        <div className="sup-gast-knoppen">
          <a href={`/registreren${terug}`} className="sup-doe">{open ? 'Doe mee' : 'Bekijk alles'}</a>
          <a href={`/inloggen${terug}`} className="sup-login">Inloggen</a>
        </div>
      </section>
    )
  }
  if (!open && !samen) return null

  const verstuur = async (wat: string) => {
    const text = wat.replace(/\s+/g, ' ').trim()
    if (!text || bezig) return
    setBezig('bericht')
    setFout(null)
    try {
      const res = await fetch(`/api/match/${matchId}/shoutout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, replyTo: antwoordOp?.id }) })
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (res.ok && d.ok) {
        // Het bericht zelf komt via de live-verbinding terug, zoals bij iedereen.
        if (wat === tekst) setTekst('')
        setAntwoordOp(null)
      } else setFout(d.error || 'Je bericht is niet verstuurd. Probeer het opnieuw.')
    } catch {
      setFout('Geen verbinding. Je bericht staat er nog.')
    } finally {
      setBezig(null)
    }
  }
  const bewaar = async (id: number, text: string | null) => {
    if (bezig) return
    setBezig('bericht')
    try {
      const res = await fetch(`/api/match/${matchId}/shoutout`, { method: text == null ? 'DELETE' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, text: text ?? undefined }) })
      if (res.ok) setWijzig(null)
      else setFout(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Dat is niet gelukt.')
    } catch {
      setFout('Geen verbinding.')
    } finally {
      setBezig(null)
    }
  }
  const kies = async (file: File | null) => {
    if (!file || bezig) return
    setBezig('beeld')
    setFout(null)
    const uit = await plaatsBeeld(matchId, file)
    if (typeof uit === 'string') setFout(uit)
    else p.opBeeld({ ...uit, mijn: true })
    setBezig(null)
    if (bestand.current) bestand.current.value = ''
  }

  const regel = (b: Bericht, kind = false) => {
    const hart = (b.likedBy ?? []).includes(ikId)
    const vanMij = b.userId === ikId
    const open_ = wijzig?.id === b.id
    return (
      <div key={b.id} className={`sup-bericht${kind ? ' kind' : ''}${vanMij ? ' mijn' : ''}`}>
        <Avatar name={b.name} photoUrl={b.photoUrl} size={kind ? 28 : 38} />
        <div className="sup-lijf">
          <p className="sup-wie"><b>{b.name}</b> <time dateTime={new Date(b.at).toISOString()} suppressHydrationWarning>{hoeLang(b.at, nu, uur)}</time></p>
          {open_ ? (
            <form className="sup-wijzig" onSubmit={(e) => { e.preventDefault(); void bewaar(b.id, wijzig.tekst.trim() || null) }}>
              <input value={wijzig.tekst} onChange={(e) => setWijzig({ id: b.id, tekst: e.target.value })} maxLength={200} aria-label="Je bericht" autoFocus />
              <div className="sup-wijzig-knoppen">
                <button type="submit" disabled={bezig != null || !wijzig.tekst.trim()}>Bewaar</button>
                <button type="button" className="weg" onClick={() => void bewaar(b.id, null)}>Verwijder</button>
                <button type="button" onClick={() => setWijzig(null)}>Annuleer</button>
              </div>
            </form>
          ) : (
            <>
              <p className="sup-tekst">{b.text}</p>
              <div className="sup-acties">
                <button type="button" className={hart ? 'aan' : ''} aria-pressed={hart} aria-label={`Hartje voor ${b.name}`} onClick={() => p.opHart(b)}><Hart vol={hart} />{(b.likes ?? 0) > 0 && <span>{b.likes}</span>}</button>
                {open && <button type="button" onClick={() => { setAntwoordOp(b); invoer.current?.focus() }}>Antwoord</button>}
                {vanMij && open && <button type="button" onClick={() => setWijzig({ id: b.id, tekst: b.text })}>Wijzig</button>}
                {!vanMij && p.beheer && <button type="button" onClick={() => { if (confirm(`Het bericht van ${b.name} verwijderen?`)) void bewaar(b.id, null) }}>Verwijder</button>}
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="sup" aria-label="Supporters">
      <header className="sup-kop">
        <h2 className="sup-titel">Supporters</h2>
        {p.kijkers > 0 && open && !p.afgelopen ? <span className="sup-kijkers"><i aria-hidden />{p.kijkers} {p.kijkers === 1 ? 'kijkt' : 'kijken'} mee</span> : samen && <span className="sup-telling">{samen}</span>}
      </header>

      {open ? (
        <div className="sup-reacties" role="group" aria-label="Reageer">
          {REACTIES.map(([naam, , label]) => (
            <button key={naam} type="button" onClick={(e) => { navigator.vibrate?.(8); p.opReactie(naam, e) }} aria-label={`${label}, ${p.tellers[naam] ?? 0} keer`}>
              <span aria-hidden>{reactieBeeld(naam, p.balKleur)}</span>
              <b>{p.tellers[naam] > 0 ? p.tellers[naam] : ''}</b>
            </button>
          ))}
        </div>
      ) : (
        reacties > 0 && (
          <ul className="sup-stand" aria-label="Reacties">
            {REACTIES.filter(([naam]) => p.tellers[naam] > 0).map(([naam, , label]) => <li key={naam} title={label}><span aria-hidden>{reactieBeeld(naam, p.balKleur)}</span> <b>{p.tellers[naam]}</b></li>)}
          </ul>
        )
      )}

      {open && (
        <div className="sup-schrijf">
          {antwoordOp && (
            <p className="sup-antwoordop">Antwoord aan <b>{antwoordOp.name}</b> <button type="button" onClick={() => setAntwoordOp(null)} aria-label="Toch geen antwoord"><Ic>✕</Ic></button></p>
          )}
          <form onSubmit={(e) => { e.preventDefault(); void verstuur(tekst) }}>
            <input ref={invoer} value={tekst} onChange={(e) => setTekst(e.target.value)} maxLength={200} placeholder={antwoordOp ? 'Je antwoord' : 'Moedig je ploeg aan'} aria-label={antwoordOp ? 'Je antwoord' : 'Je bericht aan de ploeg'} enterKeyHint="send" autoComplete="off" />
            {p.fotoOpen && <button type="button" className="sup-foto" onClick={() => bestand.current?.click()} disabled={bezig != null} aria-label="Foto of video"><Ic>{bezig === 'beeld' ? '⏳' : '📷'}</Ic></button>}
            <button type="submit" className="sup-stuur" disabled={bezig != null || !tekst.trim()} aria-label="Verstuur"><Stuur /></button>
          </form>
          {!tekst && !antwoordOp && (
            <div className="sup-snel" role="group" aria-label="In één tik">
              {AANMOEDIGING[p.afgelopen ? 'na' : 'tijdens'].map((t) => <button key={t} type="button" disabled={bezig != null} onClick={() => void verstuur(t)}>{t}</button>)}
            </div>
          )}
          {/* Zonder `capture`: de gsm vraagt zelf camera of galerij. */}
          <input ref={bestand} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden onChange={(e) => void kies(e.target.files?.[0] ?? null)} />
        </div>
      )}
      {fout && <p className="sup-fout" role="alert">{fout}</p>}
      {p.vieren}

      <div ref={top} />
      {nieuw > 0 && (
        <button type="button" className="sup-nieuw" onClick={() => { top.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setNieuw(0) }}>{nieuw} nieuw</button>
      )}
      {berichten.length > 0 && beelden.length > 0 && (
        <div className="sup-filter" role="group" aria-label="Toon">
          {([['alles', 'Alles'], ['berichten', 'Berichten'], ['fotos', "Foto's"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setToon(PER_KEER) }}>{l}</button>)}
        </div>
      )}
      <div className={`sup-stroom${filter === 'fotos' ? ' raster' : ''}`} role="log" aria-label="Berichten en foto's">
        {items.slice(0, toon).map((x) =>
          x.soort === 'bericht' ? (
            <article key={x.sleutel} className="sup-draad">
              {regel(x.bericht)}
              {x.antwoorden.map((a) => regel(a, true))}
            </article>
          ) : (
            <figure key={x.sleutel} className="sup-beeld">
              <button type="button" onClick={() => setGroot(x.beeld)} aria-label={`${x.beeld.kind === 'video' ? 'Video' : 'Foto'} van ${x.beeld.authorName}, groot tonen`}>
                {x.beeld.kind === 'video' ? (
                  <>
                    <video src={`${x.beeld.url}#t=0.1`} muted playsInline preload="metadata" />
                    <span className="sup-speel" aria-hidden><Ic>▶</Ic></span>
                  </>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={x.beeld.url} alt="" loading="lazy" />
                )}
              </button>
              <figcaption><Avatar name={x.beeld.authorName} size={28} /><b>{x.beeld.authorName}</b> <time dateTime={new Date(x.beeld.at).toISOString()} suppressHydrationWarning>{hoeLang(x.beeld.at, nu, uur)}</time></figcaption>
            </figure>
          ),
        )}
      </div>
      {items.length > toon && <button type="button" className="sup-meer" onClick={() => setToon((n) => n + 30)}>Toon oudere</button>}

      {groot && (
        <div className="sup-groot" role="dialog" aria-modal="true" aria-label={`Van ${groot.authorName}`} onClick={() => setGroot(null)} onKeyDown={(e) => e.key === 'Escape' && setGroot(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {groot.kind === 'video' ? <video src={groot.url} controls autoPlay playsInline /> : <img src={groot.url} alt={`Foto van ${groot.authorName}`} />}
            <p>
              <b>{groot.authorName}</b>
              {(groot.mijn || p.beheer) && <button type="button" onClick={() => { if (!confirm('Dit beeld verwijderen?')) return; p.opBeeldWeg(groot.id); setGroot(null); void fetch(`/api/match/${matchId}/instant/${groot.id}`, { method: 'DELETE' }).catch(() => {}) }}>Verwijder</button>}
              <button type="button" onClick={() => setGroot(null)} autoFocus>Sluit</button>
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
