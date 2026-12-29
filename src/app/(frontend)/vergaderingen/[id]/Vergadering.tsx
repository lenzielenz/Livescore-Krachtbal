'use client'

import { ArrowDown, ArrowUp, BellRing, Check, CheckCheck, FileText, Gavel, ListPlus, LockOpen, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import type { Zicht } from '@/lib/documenten'
import { zichtKeuzes } from '@/lib/documenten'
import { post } from '@/lib/post'
import { type Aanwezig, type Actie, nieuwId, type Punt, volgende } from '@/lib/vergadering'
import type { Verg } from '@/lib/vergaderingen-server'
import { Keuze } from '../../documenten/Documenten'
import { DatumTegel, tegenNl } from '../Vergaderingen'

type Doe = (b: Record<string, unknown>, klaar?: string) => Promise<Verg | null | false>
const STAAT = { ja: 'aanwezig', verontschuldigd: 'verontschuldigd', nee: 'afwezig' } as const

export function Vergadering({ begin, nu }: { begin: Verg; nu: string }) {
  const router = useRouter()
  const [v, setV] = useState(begin)
  const [bezig, setBezig] = useState(0)
  const [dialoog, setDialoog] = useState<'basis' | 'klaar' | { punt: string; taak: Actie | null } | null>(null)
  const sluit = useCallback(() => setDialoog(null), [])
  const rij = useRef<Promise<unknown>>(Promise.resolve())

  // Eén voor één: zo komt het antwoord van een vroegere wijziging nooit over een latere heen.
  const doe: Doe = useCallback(
    (b, klaar) => {
      setBezig((n) => n + 1)
      const werk = rij.current.then(async () => {
        try {
          const r = await post<{ verg: Verg | null }>('/api/vergaderingen', { id: begin.id, ...b })
          if (r.verg) setV(r.verg)
          if (klaar) toast('success', klaar)
          return r.verg
        } catch (err) {
          toast('error', (err as Error).message)
          return false as const
        } finally {
          setBezig((n) => n - 1)
        }
      })
      rij.current = werk
      return werk
    },
    [begin.id],
  )

  // Een tabblad sluiten terwijl er nog iets bewaard wordt: de browser vraagt het even.
  useEffect(() => {
    if (!bezig) return
    const wacht = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', wacht)
    return () => window.removeEventListener('beforeunload', wacht)
  }, [bezig])

  const open = v.status === 'open'
  const keuzes = zichtKeuzes(v.vanClub)
  return (
    <div className="vg">
      <header className="vg-hoofd">
        <DatumTegel datum={v.datum} />
        <div>
          <h1>{v.wie}</h1>
          <p>{[v.uur, v.plaats, v.titel !== 'Verslag' && v.titel].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="vg-knoppen">
          {open && (
            <button type="button" className="db-knop" aria-label="Dag, uur en plaats" onClick={() => setDialoog('basis')}>
              <Pencil size={17} aria-hidden />
            </button>
          )}
          {open && v.datum > nu && (
            <button type="button" className="db-knop aan" onClick={() => void doe({ actie: 'uitnodigen' }, 'Verwittigd')}>
              <BellRing size={17} aria-hidden />
              Verwittig
            </button>
          )}
          <a className="db-knop" href={`/api/vergaderingen/pdf?id=${v.id}`} target="_blank" rel="noopener">
            <FileText size={17} aria-hidden />
            PDF
          </a>
          {open ? (
            <button type="button" className={`db-knop ${v.datum > nu ? '' : 'aan'}`} onClick={() => setDialoog('klaar')}>
              <CheckCheck size={18} aria-hidden />
              Verslag klaar
            </button>
          ) : (
            <button type="button" className="db-knop" onClick={() => void doe({ actie: 'heropen' })}>
              <LockOpen size={17} aria-hidden />
              Heropen
            </button>
          )}
        </div>
      </header>
      {!open && <p className="vg-klaar">Klaar · te lezen door: {keuzes.find(([z]) => z === v.zicht)?.[1].toLowerCase()}</p>}

      <Wie lijst={v.aanwezig} open={open} doe={doe} />

      {v.open.length > 0 && open && (
        <section className="vg-blok">
          <h2>Nog open van vorige keer</h2>
          <ul className="vg-taken">
            {v.open.map((a) => (
              <Taak key={a.id} a={a} vink={() => void doe({ actie: 'taak', van: a.van, taak: a.id }, 'Klaar')} />
            ))}
          </ul>
        </section>
      )}

      {v.punten.map((p, i) => (
        <PuntKaart key={p.id} p={p} nr={i + 1} eerste={!i} laatste={i === v.punten.length - 1} open={open} doe={doe} taak={(taak) => setDialoog({ punt: p.id, taak })} />
      ))}
      {open && <Erbij plaats="Nieuw punt" doe={(t) => doe({ actie: 'punt', t })} />}
      {open && (
        <p className="vg-bewaar" aria-live="polite">
          {bezig ? 'Bewaren…' : 'Alles bewaard'}
        </p>
      )}

      {dialoog === 'basis' && (
        <Basis
          v={v}
          sluit={sluit}
          doe={doe}
          weg={async () => {
            if ((await doe({ actie: 'weg' }, 'Verwijderd')) !== false) router.push('/vergaderingen')
          }}
        />
      )}
      {dialoog === 'klaar' && <Klaar keuzes={keuzes} begin={v.zicht} sluit={sluit} doe={doe} />}
      {dialoog && typeof dialoog === 'object' && <TaakForm {...dialoog} mensen={v.mensen} sluit={sluit} doe={doe} />}
    </div>
  )
}

function Wie({ lijst, open, doe }: { lijst: Aanwezig[]; open: boolean; doe: Doe }) {
  // Meteen tonen wat je tikt; het antwoord van de server volgt.
  const [tik, setTik] = useState<Record<string, Aanwezig['s']>>({})
  if (!open) {
    const er = lijst.filter((a) => a.s)
    if (!er.length) return null
  }
  const zet = async (a: Aanwezig) => {
    const s = volgende(a.n in tik ? tik[a.n]! : a.s)
    setTik((t) => ({ ...t, [a.n]: s }))
    if ((await doe({ actie: 'aanwezig', naam: a.n, s })) === false) setTik(({ [a.n]: _, ...rest }) => rest)
  }
  return (
    <section className="vg-wie" aria-label="Aanwezig">
      {lijst.map((a) => {
        const s = a.n in tik ? tik[a.n]! : a.s
        return open ? (
          <button key={a.n} type="button" className={s ?? ''} aria-label={`${a.n}: ${s ? STAAT[s] : 'niet ingevuld'}`} onClick={() => void zet(a)}>
            {s === 'ja' ? <Check size={15} aria-hidden /> : s === 'nee' ? <X size={15} aria-hidden /> : s ? <i aria-hidden>V</i> : null}
            {a.n}
          </button>
        ) : (
          s && (
            <span key={a.n} className={s}>
              {a.n}
              <span className="sr-only">: {STAAT[s]}</span>
            </span>
          )
        )
      })}
      {open && <Erbij klein plaats="Naam" doe={(naam) => doe({ actie: 'aanwezig', naam, s: 'ja' })} />}
    </section>
  )
}

function Erbij({ plaats, doe, klein }: { plaats: string; doe: (t: string) => Promise<unknown>; klein?: boolean }) {
  const [t, setT] = useState('')
  return (
    <form
      className={`vg-erbij ${klein ? 'klein' : ''}`}
      onSubmit={async (e) => {
        e.preventDefault()
        if (!t.trim()) return
        const was = t
        setT('')
        if ((await doe(was)) === false) setT(was)
      }}
    >
      <input value={t} maxLength={klein ? 80 : 160} placeholder={plaats} aria-label={plaats} onChange={(e) => setT(e.target.value)} />
      <button type="submit" aria-label={`${plaats} toevoegen`} disabled={!t.trim()}>
        <Plus size={18} aria-hidden />
      </button>
    </form>
  )
}

/** Een tekst die zichzelf bewaart: kort na het typen, en bij het verlaten. */
function Vak({ waarde, bewaar, label, titel, focus }: { waarde: string; bewaar: (t: string) => Promise<unknown>; label: string; titel?: boolean; focus?: boolean }) {
  const [t, setT] = useState<string | null>(null)
  const klok = useRef<ReturnType<typeof setTimeout>>(undefined)
  const laatste = useRef(waarde)
  const vak = useRef<HTMLTextAreaElement>(null)
  const toon = t ?? waarde
  const stuur = async (x: string) => {
    clearTimeout(klok.current)
    if (x === laatste.current || (titel && !x.trim())) return
    laatste.current = x
    if ((await bewaar(x)) !== false) setT((nu) => (nu === x ? null : nu))
    else laatste.current = ''
  }
  // Nog iets niet bewaard als het scherm weggaat: alsnog sturen.
  const nog = useRef<string | null>(null)
  useEffect(() => {
    nog.current = t
  }, [t])
  const st = useRef(stuur)
  useEffect(() => {
    st.current = stuur
  })
  useEffect(
    () => () => {
      if (nog.current != null) void st.current(nog.current)
    },
    [],
  )
  useEffect(() => {
    const el = vak.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [toon])
  return (
    <textarea
      ref={vak}
      rows={1}
      className={titel ? 'vg-titel' : ''}
      value={toon}
      aria-label={label}
      placeholder={label}
      autoFocus={focus}
      maxLength={titel ? 160 : 20_000}
      onChange={(e) => {
        const x = titel ? e.target.value.replace(/\n/g, ' ') : e.target.value
        setT(x)
        clearTimeout(klok.current)
        klok.current = setTimeout(() => void st.current(x), 900)
      }}
      onBlur={() => t != null && void stuur(t)}
    />
  )
}

function Taak({ a, vink, wijzig }: { a: Actie; vink?: () => void; wijzig?: () => void }) {
  const inhoud = (
    <>
      <i aria-hidden>{a.klaar && <Check size={16} />}</i>
      <span>
        {a.t}
        {a.wie && <small>{a.wie}</small>}
      </span>
      {a.tegen && <b>{tegenNl(a.tegen)}</b>}
    </>
  )
  return (
    <li className={a.klaar ? 'klaar' : ''}>
      {vink ? (
        <button type="button" role="checkbox" aria-checked={a.klaar} onClick={vink}>
          {inhoud}
        </button>
      ) : (
        <div>{inhoud}</div>
      )}
      {wijzig && (
        <button type="button" className="vg-pen" aria-label={`${a.t} aanpassen`} onClick={wijzig}>
          <Pencil size={16} aria-hidden />
        </button>
      )}
    </li>
  )
}

function PuntKaart({ p, nr, eerste, laatste, open, doe, taak }: { p: Punt; nr: number; eerste: boolean; laatste: boolean; open: boolean; doe: Doe; taak: (a: Actie | null) => void }) {
  const [beslis, setBeslis] = useState(false)
  const [zeker, setZeker] = useState(false)
  const leeg = !p.v && !p.b && !p.acties.length
  const vink = (a: Actie) => () => void doe({ actie: 'taak', taak: a.id, klaar: !a.klaar })
  const icoon = (label: string, I: typeof ArrowUp, doen: () => void, uit = false): ReactNode => (
    <button type="button" aria-label={label} title={label} disabled={uit} onClick={doen}>
      <I size={17} aria-hidden />
    </button>
  )
  if (!open && leeg) return null
  return (
    <article className="vg-punt">
      <header>
        <b>{nr}</b>
        {open ? <Vak titel label="Punt" waarde={p.t} bewaar={(t) => doe({ actie: 'punt', punt: p.id, t })} /> : <h2>{p.t}</h2>}
        {open && (
          <span className="vg-orde">
            <Ic>{icoon('Hoger', ArrowUp, () => void doe({ actie: 'schuif', punt: p.id, stap: -1 }), eerste)}</Ic>
            <Ic>{icoon('Lager', ArrowDown, () => void doe({ actie: 'schuif', punt: p.id, stap: 1 }), laatste)}</Ic>
            <Ic>{zeker ? (
              <button type="button" className="zeker" onClick={() => void doe({ actie: 'puntweg', punt: p.id })} onBlur={() => setZeker(false)}>
                Weg?
              </button>
            ) : (
              icoon('Punt verwijderen', Trash2, () => (leeg ? void doe({ actie: 'puntweg', punt: p.id }) : setZeker(true)))
            )}</Ic>
          </span>
        )}
      </header>
      {open ? <Vak label="Verslag" waarde={p.v} bewaar={(x) => doe({ actie: 'punt', punt: p.id, v: x })} /> : p.v && <p>{p.v}</p>}
      {(p.b || beslis) && (
        <div className="vg-beslis">
          <Gavel size={18} aria-label="Beslissing" />
          {open ? <Vak label="Beslissing" focus={beslis && !p.b} waarde={p.b} bewaar={(b) => doe({ actie: 'punt', punt: p.id, b })} /> : <p>{p.b}</p>}
        </div>
      )}
      {p.acties.length > 0 && (
        <ul className="vg-taken">
          {p.acties.map((a) => (
            <Taak key={a.id} a={a} vink={vink(a)} wijzig={open ? () => taak(a) : undefined} />
          ))}
        </ul>
      )}
      {open && (
        <footer>
          {!p.b && !beslis && (
            <button type="button" onClick={() => setBeslis(true)}>
              <Gavel size={16} aria-hidden />
              Beslissing
            </button>
          )}
          <button type="button" onClick={() => taak(null)}>
            <ListPlus size={17} aria-hidden />
            Taak
          </button>
        </footer>
      )}
    </article>
  )
}

function TaakForm({ punt, taak, mensen, sluit, doe }: { punt: string; taak: Actie | null; mensen: Verg['mensen']; sluit: () => void; doe: Doe }) {
  const [a, setA] = useState<Actie>(taak ?? { id: nieuwId(), t: '', wie: '', u: null, tegen: null, klaar: false })
  const [ander, setAnder] = useState(Boolean(taak?.wie && taak.u == null))
  return (
    <FedDialoog titel="Taak" onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if ((await doe({ actie: 'actie', punt, taak: a })) !== false) sluit()
        }}
      >
        <label>
          Wat
          <input value={a.t} required maxLength={200} onChange={(e) => setA({ ...a, t: e.target.value })} />
        </label>
        <label>
          Wie
          <select
            value={ander ? 'ander' : (a.u ?? '')}
            onChange={(e) => {
              setAnder(e.target.value === 'ander')
              setA({ ...a, u: Number(e.target.value) || null, wie: '' })
            }}
          >
            <option value="">Nog te kiezen</option>
            {mensen.map((m) => (
              <option key={m.id} value={m.id}>
                {m.naam}
              </option>
            ))}
            <option value="ander">Iemand anders</option>
          </select>
        </label>
        {ander && (
          <label>
            Naam
            <input value={a.wie} maxLength={80} onChange={(e) => setA({ ...a, wie: e.target.value })} />
          </label>
        )}
        <label>
          Tegen
          <input type="date" value={a.tegen ?? ''} onChange={(e) => setA({ ...a, tegen: e.target.value || null })} />
        </label>
        <div className="inf-voet">
          {taak && (
            <button
              type="button"
              className="db-knop"
              onClick={async () => {
                if ((await doe({ actie: 'actieweg', punt, taak: a.id })) !== false) sluit()
              }}
            >
              <Trash2 size={17} aria-hidden />
              Weg
            </button>
          )}
          <span className="rek" />
          <button type="submit" className="db-knop aan">
            Bewaar
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}

function Basis({ v, sluit, doe, weg }: { v: Verg; sluit: () => void; doe: Doe; weg: () => void }) {
  const [b, setB] = useState({ titel: v.titel, dag: v.dag, uur: v.uur, plaats: v.plaats })
  const [zeker, setZeker] = useState(false)
  return (
    <FedDialoog titel="Vergadering" onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if ((await doe({ actie: 'basis', ...b }, 'Bewaard')) !== false) sluit()
        }}
      >
        <label>
          Titel
          <input value={b.titel} required maxLength={100} onChange={(e) => setB({ ...b, titel: e.target.value })} />
        </label>
        <div className="vg-twee">
          <label>
            Dag
            <input type="date" required value={b.dag} onChange={(e) => setB({ ...b, dag: e.target.value })} />
          </label>
          <label>
            Uur
            <input type="time" required value={b.uur} onChange={(e) => setB({ ...b, uur: e.target.value })} />
          </label>
        </div>
        <label>
          Plaats
          <input value={b.plaats} maxLength={120} onChange={(e) => setB({ ...b, plaats: e.target.value })} />
        </label>
        <div className="inf-voet">
          <button type="button" className="db-knop" onClick={() => (zeker ? weg() : setZeker(true))}>
            <Trash2 size={17} aria-hidden />
            {zeker ? 'Zeker?' : 'Verwijderen'}
          </button>
          <span className="rek" />
          <button type="submit" className="db-knop aan">
            Bewaar
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}

function Klaar({ keuzes, begin, sluit, doe }: { keuzes: [Zicht, string][]; begin: Zicht; sluit: () => void; doe: Doe }) {
  const [z, setZ] = useState(begin)
  const [bezig, setBezig] = useState(false)
  return (
    <FedDialoog titel="Verslag klaar" onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          setBezig(true)
          if ((await doe({ actie: 'klaar', zicht: z }, 'Verslag verstuurd')) !== false) sluit()
          else setBezig(false)
        }}
      >
        <Keuze label="Wie mag het lezen?" waarde={z} zet={setZ} opties={keuzes} />
        <div className="inf-voet">
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig}>
            <CheckCheck size={18} aria-hidden />
            Verstuur
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
