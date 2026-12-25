'use client'

import { CalendarDays, Plus, Settings2, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { KLEUREN, MAX_KOLOMMEN, verzet, type Bord, type BordKaart, type BordKolom } from '@/lib/bord'
import { dateStrBE, formatDateBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import './kanban.css'

type Antwoord = { ok: true; bord: Bord | null }

const letters = (naam: string) => naam.split(/\s+/).map((d) => d[0]).slice(0, 2).join('').toUpperCase()

// Een kanbanbord: onderaan elke kolom typ je en Enter zet de kaart erop. Slepen op de pc, op een gsm tik je
// de kaart aan en kies je de kolom. Alles staat er meteen; de server geeft telkens het verse bord terug.
export function Kanban({ begin, kop = true }: { begin: Bord; kop?: boolean }) {
  const router = useRouter()
  const [bord, setBord] = useState(begin)
  const [kaart, setKaart] = useState<BordKaart | null>(null)
  const [instellen, setInstellen] = useState(false)
  const [sleept, setSleept] = useState<number | null>(null)
  const [boven, setBoven] = useState<string | null>(null)
  const rij = useRef<Promise<unknown>>(Promise.resolve())
  const open = useRef(0)

  const haal = useCallback(async () => {
    if (open.current) return
    const res = await fetch(`/api/borden?id=${begin.id}`, { credentials: 'include' }).catch(() => null)
    const d = res?.ok ? ((await res.json()) as Antwoord) : null
    if (d?.bord && !open.current) setBord(d.bord)
  }, [begin.id])

  // Terug op het scherm: toon wat een collega intussen deed.
  useEffect(() => {
    const kijk = () => document.visibilityState === 'visible' && void haal()
    document.addEventListener('visibilitychange', kijk)
    return () => document.removeEventListener('visibilitychange', kijk)
  }, [haal])

  /** Eén voor één naar de server; enkel het laatste antwoord bepaalt het scherm. */
  const doe = (body: object, meteen?: (b: Bord) => Bord): Promise<Bord | null | false> => {
    if (meteen) setBord(meteen)
    open.current += 1
    const taak = rij.current.then(async () => {
      try {
        const d = await post<Antwoord>('/api/borden', { bord: begin.id, ...body })
        open.current -= 1
        if (d.bord && !open.current) setBord(d.bord)
        return d.bord
      } catch (err) {
        open.current -= 1
        toast('error', (err as Error).message)
        void haal()
        return false as const
      }
    })
    rij.current = taak
    return taak
  }

  const zet = (id: number, kolom: string, voor: number | null) => void doe({ actie: 'zet', kaart: id, kolom, voor }, (b) => ({ ...b, kaarten: verzet(b.kaarten, id, kolom, voor) }))
  const naam = new Map(bord.mensen.map((m) => [m.id, m.naam]))
  const vandaag = dateStrBE()
  const laatste = bord.kolommen.at(-1)?.id

  return (
    <section className="kb" aria-label={bord.naam}>
      {kop && (
        <header className="kb-kop">
          <h2>{bord.naam}</h2>
          <button type="button" className="kb-icoon" aria-label="Bord instellen" title="Bord instellen" onClick={() => setInstellen(true)}>
            <Settings2 size={18} aria-hidden />
          </button>
        </header>
      )}
      <div className="kb-kolommen" style={{ '--n': bord.kolommen.length } as CSSProperties}>
        {bord.kolommen.map((k) => {
          const hier = bord.kaarten.filter((x) => x.kolom === k.id)
          return (
            <div
              key={k.id}
              className={`kb-kolom${boven === k.id && sleept != null ? ' boven' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setBoven(k.id)
              }}
              onDrop={(e) => {
                e.preventDefault()
                const id = Number(e.dataTransfer.getData('text/plain'))
                setSleept(null)
                setBoven(null)
                if (id) zet(id, k.id, null)
              }}
            >
              <h3>
                {k.naam} <span>{hier.length}</span>
              </h3>
              <ul>
                {hier.map((x) => (
                  <li
                    key={x.id}
                    onDrop={(e) => {
                      const id = Number(e.dataTransfer.getData('text/plain'))
                      e.preventDefault()
                      e.stopPropagation()
                      setSleept(null)
                      setBoven(null)
                      if (id && id !== x.id) zet(id, k.id, x.id)
                    }}
                  >
                    {/* Geen <button>: Firefox laat een knop niet slepen. */}
                    <div
                      role="button"
                      tabIndex={0}
                      draggable
                      className={`kb-kaart ${x.kleur ?? ''}${sleept === x.id ? ' sleept' : ''}`}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', String(x.id))
                        e.dataTransfer.effectAllowed = 'move'
                        setSleept(x.id)
                      }}
                      onDragEnd={() => {
                        setSleept(null)
                        setBoven(null)
                      }}
                      onClick={() => setKaart(x)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return
                        e.preventDefault()
                        setKaart(x)
                      }}
                    >
                      <span>{x.titel}</span>
                      {(x.tegen || x.wie != null) && (
                        <small>
                          {x.tegen && (
                            <time className={x.tegen < vandaag && x.kolom !== laatste ? 'laat' : ''} dateTime={x.tegen}>
                              <CalendarDays size={13} aria-hidden /> {formatDateBE(`${x.tegen}T12:00:00Z`, { day: 'numeric', month: 'short' })}
                            </time>
                          )}
                          {x.wie != null && naam.has(x.wie) && (
                            <i title={naam.get(x.wie)}>{letters(naam.get(x.wie)!)}</i>
                          )}
                        </small>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <Erbij kolom={k} onErbij={(titel) => doe({ actie: 'erbij', kolom: k.id, titel })} />
            </div>
          )
        })}
      </div>
      {kaart && (
        <KaartVenster
          kaart={kaart}
          bord={bord}
          onSluit={() => setKaart(null)}
          onBewaar={(v, kolom) => {
            setKaart(null)
            void doe({ actie: 'wijzig', kaart: kaart.id, ...v }, (b) => ({ ...b, kaarten: b.kaarten.map((x) => (x.id === kaart.id ? { ...x, ...v } : x)) }))
            if (kolom !== kaart.kolom) zet(kaart.id, kolom, null)
          }}
          onWeg={() => {
            setKaart(null)
            void doe({ actie: 'kaartweg', kaart: kaart.id }, (b) => ({ ...b, kaarten: b.kaarten.filter((x) => x.id !== kaart.id) }))
          }}
        />
      )}
      {instellen && (
        <Instellen
          bord={bord}
          onSluit={() => setInstellen(false)}
          onBewaar={async (naamNieuw, kolommen) => {
            if (await doe({ actie: 'instellen', naam: naamNieuw, kolommen })) {
              setInstellen(false)
              router.refresh()
            }
          }}
          onWeg={async () => {
            if ((await doe({ actie: 'weg' })) === null) {
              setInstellen(false)
              router.refresh()
            }
          }}
        />
      )}
    </section>
  )
}

function Erbij({ kolom, onErbij }: { kolom: BordKolom; onErbij: (titel: string) => Promise<unknown> }) {
  const [titel, setTitel] = useState('')
  const stuur = async (e: FormEvent) => {
    e.preventDefault()
    const t = titel.trim()
    if (!t) return
    // Meteen leeg: je typt door terwijl de vorige bewaart. Lukt het niet, dan staat je tekst er terug.
    setTitel('')
    if ((await onErbij(t)) === false) setTitel((nu) => nu || t)
  }
  return (
    <form className="kb-erbij" onSubmit={stuur}>
      <input value={titel} maxLength={200} placeholder="Nieuwe kaart" aria-label={`Nieuwe kaart in ${kolom.naam}`} enterKeyHint="done" onChange={(e) => setTitel(e.target.value)} />
      <button type="submit" aria-label="Zet erbij" disabled={!titel.trim()}>
        <Plus size={18} aria-hidden />
      </button>
    </form>
  )
}

type Velden = Pick<BordKaart, 'titel' | 'wie' | 'tegen' | 'kleur'>

function KaartVenster({ kaart, bord, onSluit, onBewaar, onWeg }: { kaart: BordKaart; bord: Bord; onSluit: () => void; onBewaar: (v: Velden, kolom: string) => void; onWeg: () => void }) {
  const [v, setV] = useState<Velden>({ titel: kaart.titel, wie: kaart.wie, tegen: kaart.tegen, kleur: kaart.kleur })
  return (
    <FedDialoog titel="Kaart" onClose={onSluit}>
      <form
        className="kb-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (v.titel.trim()) onBewaar({ ...v, titel: v.titel.trim() }, kaart.kolom)
        }}
      >
        <div className="kb-naar" role="group" aria-label="Kolom">
          {bord.kolommen.map((k) => (
            <button key={k.id} type="button" aria-pressed={k.id === kaart.kolom} onClick={() => onBewaar({ ...v, titel: v.titel.trim() || kaart.titel }, k.id)}>
              {k.naam}
            </button>
          ))}
        </div>
        <textarea rows={2} maxLength={200} aria-label="Wat" value={v.titel} onChange={(e) => setV({ ...v, titel: e.target.value.replace(/\n/g, ' ') })} />
        <div className="kb-twee">
          <label>
            Tegen
            <input type="date" value={v.tegen ?? ''} onChange={(e) => setV({ ...v, tegen: e.target.value || null })} />
          </label>
          {bord.mensen.length > 0 && (
            <label>
              Wie
              <select value={v.wie ?? ''} onChange={(e) => setV({ ...v, wie: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Niemand</option>
                {bord.mensen.map((m) => (
                  <option key={m.id} value={m.id}>{m.naam}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="kb-kleuren" role="group" aria-label="Kleur">
          {KLEUREN.map((k) => (
            <button key={k} type="button" className={k} aria-label={k} title={k} aria-pressed={v.kleur === k} onClick={() => setV({ ...v, kleur: v.kleur === k ? null : k })} />
          ))}
        </div>
        <footer>
          <button type="button" className="kb-weg" aria-label="Kaart verwijderen" title="Verwijderen" onClick={onWeg}>
            <Trash2 size={18} aria-hidden />
          </button>
          <button type="submit" className="kb-bewaar">Bewaar</button>
        </footer>
      </form>
    </FedDialoog>
  )
}

function Instellen({ bord, onSluit, onBewaar, onWeg }: { bord: Bord; onSluit: () => void; onBewaar: (naam: string, k: BordKolom[]) => Promise<void>; onWeg: () => Promise<void> }) {
  const [naam, setNaam] = useState(bord.naam)
  const [kolommen, setKolommen] = useState(bord.kolommen)
  const [zeker, setZeker] = useState(false)
  return (
    <FedDialoog titel="Bord instellen" onClose={onSluit}>
      <form
        className="kb-form"
        onSubmit={(e) => {
          e.preventDefault()
          void onBewaar(naam, kolommen)
        }}
      >
        <label>
          Naam
          <input value={naam} maxLength={60} required onChange={(e) => setNaam(e.target.value)} />
        </label>
        <fieldset>
          <legend>Kolommen</legend>
          {kolommen.map((k, i) => (
            <div key={k.id} className="kb-kolomrij">
              <input value={k.naam} maxLength={30} required aria-label={`Kolom ${i + 1}`} onChange={(e) => setKolommen(kolommen.map((x) => (x.id === k.id ? { ...x, naam: e.target.value } : x)))} />
              <button type="button" className="kb-icoon" aria-label={`Kolom ${k.naam} weg`} disabled={kolommen.length === 1} onClick={() => setKolommen(kolommen.filter((x) => x.id !== k.id))}>
                <Trash2 size={17} aria-hidden />
              </button>
            </div>
          ))}
          {kolommen.length < MAX_KOLOMMEN && (
            <button type="button" className="kb-plus" onClick={() => setKolommen([...kolommen, { id: `k${Date.now().toString(36)}`, naam: '' }])}>
              <Plus size={17} aria-hidden /> Kolom
            </button>
          )}
        </fieldset>
        <footer>
          {bord.magWeg && (
            <button type="button" className={`kb-weg${zeker ? ' zeker' : ''}`} onClick={() => (zeker ? void onWeg() : setZeker(true))}>
              <Trash2 size={18} aria-hidden /> {zeker ? `Echt weg, met ${bord.kaarten.length} kaarten` : 'Bord'}
            </button>
          )}
          <button type="submit" className="kb-bewaar">Bewaar</button>
        </footer>
      </form>
    </FedDialoog>
  )
}
