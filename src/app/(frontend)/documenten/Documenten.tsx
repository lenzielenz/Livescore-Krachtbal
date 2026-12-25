'use client'

import { CloudDownload, FileUp, Lock, Pencil, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { DOC_NAAM, DOC_SOORTEN, type DocSoort, type Zicht, zichtKeuzes } from '@/lib/documenten'
import type { DocRij } from '@/lib/documenten-server'
import { post } from '@/lib/post'

type Organen = { code: string; kort: string; naam: string }[]
type Beheer = { club: number | null; fed: boolean; organen: string[] }

const dagNl = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const PER_KEER = 60

export function Documenten({ docs, organen, beheer, delen, begin }: { docs: DocRij[]; organen: Organen; beheer: Beheer; delen: string[]; begin: string }) {
  const [soort, setSoort] = useState<DocSoort | ''>(DOC_SOORTEN.find((s) => s === begin) ?? '')
  const [van, setVan] = useState('')
  const [q, setQ] = useState('')
  const [max, setMax] = useState(PER_KEER)
  const [open, setOpen] = useState<DocRij | 'nieuw' | 'bron' | null>(null)
  const sluit = useCallback(() => setOpen(null), [])
  const naamVan = useMemo(() => new Map(organen.map((o) => [o.code, o.kort])), [organen])
  const wie = (d: DocRij) => d.club ?? (d.orgaan ? (naamVan.get(d.orgaan) ?? null) : null)

  const soorten = DOC_SOORTEN.filter((s) => docs.some((d) => d.soort === s))
  const inSoort = docs.filter((d) => !soort || d.soort === soort)
  const bronnen = [...new Set(inSoort.map(wie).filter((x): x is string => x != null))]
  const zoek = q.trim().toLowerCase()
  const zien = inSoort.filter((d) => (!van || wie(d) === van) && (!zoek || [d.titel, wie(d), d.seizoen, DOC_NAAM[d.soort], d.datum && dagNl(d.datum)].join(' ').toLowerCase().includes(zoek)))
  const magErbij = beheer.club != null || beheer.fed || beheer.organen.length > 0

  // Per seizoen gegroepeerd; wat geen seizoen heeft (formulieren, folders) staat vooraan.
  const groepen: [string, DocRij[]][] = []
  for (const d of [...zien.filter((x) => !x.seizoen), ...zien.filter((x) => x.seizoen)].slice(0, max)) {
    const g = d.seizoen ?? ''
    const l = groepen.find(([s]) => s === g)
    if (l) l[1].push(d)
    else groepen.push([g, [d]])
  }

  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Documenten</h1>
        {magErbij && (
          <div>
            {beheer.fed && (
              <button type="button" className="db-knop" onClick={() => setOpen('bron')}>
                <CloudDownload size={18} aria-hidden />
                krachtbal.be
              </button>
            )}
            <button type="button" className="db-knop aan" onClick={() => setOpen('nieuw')}>
              <FileUp size={18} aria-hidden />
              Opladen
            </button>
          </div>
        )}
      </div>
      {docs.length > 0 && (
        <>
          <label className="doc-zoek">
            <Search size={18} aria-hidden />
            <input type="search" placeholder="Zoeken" aria-label="Zoeken" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="doc-chips" role="group" aria-label="Soort">
            {(['', ...soorten] as const).map((s) => (
              <button key={s} type="button" aria-pressed={soort === s} onClick={() => { setSoort(s); setVan(''); setMax(PER_KEER) }}>
                {s ? DOC_NAAM[s] : 'Alles'}
              </button>
            ))}
          </div>
          {bronnen.length > 1 && (
            <div className="doc-chips klein" role="group" aria-label="Van wie">
              {bronnen.map((b) => (
                <button key={b} type="button" aria-pressed={van === b} onClick={() => setVan(van === b ? '' : b)}>
                  {b}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {groepen.map(([s, l]) => (
        <section key={s} className="doc-groep">
          {s && <h2>{s}</h2>}
          <ul>
            {l.map((d) => (
              <li key={d.id}>
                <a href={d.url} target="_blank" rel="noopener">
                  <i className={`doc-ext ${d.ext}`}>{d.ext.toUpperCase()}</i>
                  <span>
                    {d.titel}
                    <small>{[wie(d), d.datum && dagNl(d.datum)].filter(Boolean).join(' · ') || DOC_NAAM[d.soort]}</small>
                  </span>
                  {d.zicht !== 'iedereen' && <Lock size={15} aria-label="Niet publiek" />}
                </a>
                {d.mag && (
                  <button type="button" aria-label={`${d.titel} aanpassen`} onClick={() => setOpen(d)}>
                    <Pencil size={17} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {zien.length > max && (
        <button type="button" className="db-knop doc-meer" onClick={() => setMax(max + 200)}>
          Meer tonen ({zien.length - max})
        </button>
      )}
      {!zien.length && <p className="empty">{docs.length ? 'Niets gevonden.' : 'Nog geen documenten.'}</p>}
      {open === 'bron' && <Overnemen delen={delen} sluit={sluit} />}
      {open && open !== 'bron' && <Formulier d={open === 'nieuw' ? null : open} organen={organen} beheer={beheer} sluit={sluit} />}
    </>
  )
}

function Formulier({ d, organen, beheer, sluit }: { d: DocRij | null; organen: Organen; beheer: Beheer; sluit: () => void }) {
  const router = useRouter()
  const [bezig, doe] = useActie('/api/documenten')
  const [stuurt, setStuurt] = useState(false)
  const [zeker, setZeker] = useState(false)
  const [bestand, setBestand] = useState<File | null>(null)
  const fedKant = beheer.fed || beheer.organen.length > 0
  const [v, setV] = useState({
    titel: d?.titel ?? '',
    soort: d?.soort ?? ('ander' as DocSoort),
    van: d ? (d.clubId != null ? 'club' : 'federatie') : fedKant ? 'federatie' : 'club',
    orgaan: d?.orgaan ?? (beheer.fed ? '' : (beheer.organen[0] ?? '')),
    datum: d?.datum ?? '',
    zicht: d?.zicht ?? ('intern' as Zicht),
  })
  const keuzes = zichtKeuzes(v.van === 'club')

  const bewaar = async () => {
    if (d) {
      if (await doe({ id: Number(d.id.slice(1)), actie: 'wijzig', ...v }, 'Bewaard')) sluit()
      return
    }
    if (!bestand) return toast('error', 'Kies een bestand.')
    setStuurt(true)
    try {
      const f = new FormData()
      for (const [k, x] of Object.entries(v)) f.set(k, x)
      f.set('bestand', bestand)
      const res = await fetch('/api/documenten', { method: 'POST', body: f, credentials: 'include' })
      const a = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(a.error ?? 'Niet gelukt')
      toast('success', 'Opgeladen')
      sluit()
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setStuurt(false)
    }
  }

  return (
    <FedDialoog titel={d ? 'Document' : 'Opladen'} onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={(e) => {
          e.preventDefault()
          void bewaar()
        }}
      >
        {!d && (
          <label className={`doc-drop ${bestand ? 'vol' : ''}`}>
            <FileUp size={26} aria-hidden />
            <b>{bestand ? bestand.name : 'Kies een bestand'}</b>
            <small>PDF, Word, Excel of foto</small>
            <input
              type="file"
              accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                setBestand(f)
                if (f && !v.titel) setV({ ...v, titel: f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ') })
              }}
            />
          </label>
        )}
        <label>
          Titel
          <input value={v.titel} maxLength={140} required onChange={(e) => setV({ ...v, titel: e.target.value })} />
        </label>
        <Keuze label="Soort" waarde={v.soort} zet={(soort) => setV({ ...v, soort })} opties={DOC_SOORTEN.map((s) => [s, DOC_NAAM[s]])} />
        {!d && fedKant && beheer.club != null && <Keuze label="Van" waarde={v.van} zet={(van) => setV({ ...v, van, zicht: 'intern' })} opties={[['federatie', 'Federatie'], ['club', 'Mijn club']]} />}
        {v.van === 'federatie' && (
          <label>
            Comité
            <select value={v.orgaan} onChange={(e) => setV({ ...v, orgaan: e.target.value })}>
              {beheer.fed && <option value="">Federatie</option>}
              {organen.filter((o) => beheer.fed || beheer.organen.includes(o.code)).map((o) => (
                <option key={o.code} value={o.code}>
                  {o.naam}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Datum
          <input type="date" value={v.datum} onChange={(e) => setV({ ...v, datum: e.target.value })} />
        </label>
        <Keuze label="Wie ziet het?" waarde={v.zicht} zet={(zicht) => setV({ ...v, zicht })} opties={keuzes} />
        <div className="inf-voet">
          {d && !(d.bron && d.zicht === 'intern') && (
            <button
              type="button"
              className="db-knop"
              disabled={bezig}
              onClick={async () => {
                if (!zeker) return setZeker(true)
                if (await doe({ id: Number(d.id.slice(1)), actie: 'weg' }, d.bron ? 'Verborgen' : 'Verwijderd')) sluit()
              }}
            >
              {zeker ? 'Zeker?' : d.bron ? 'Verbergen' : 'Verwijderen'}
            </button>
          )}
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig || stuurt}>
            {stuurt ? 'Bezig…' : d ? 'Bewaar' : 'Opladen'}
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}

export function Keuze<T extends string>({ label, waarde, zet, opties }: { label: string; waarde: T; zet: (v: T) => void; opties: readonly (readonly [T, string])[] }) {
  return (
    <fieldset className="doc-keuze">
      <legend>{label}</legend>
      <div className="doc-chips">
        {opties.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={waarde === k} onClick={() => zet(k)}>
            {t}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Overnemen({ delen, sluit }: { delen: string[]; sluit: () => void }) {
  const router = useRouter()
  const [staat, setStaat] = useState<Record<string, number | 'bezig' | 'fout'>>({})
  const bezig = Object.values(staat).includes('bezig')
  const nieuw = Object.values(staat).reduce<number>((s, x) => s + (typeof x === 'number' ? x : 0), 0)
  const start = async () => {
    setStaat({})
    for (const deel of delen) {
      setStaat((s) => ({ ...s, [deel]: 'bezig' }))
      const r = await post<{ nieuw: number }>('/api/documenten/overnemen', { deel }).catch(() => null)
      setStaat((s) => ({ ...s, [deel]: r ? r.nieuw : 'fout' }))
      // Antwoordt de oude site niet bij het eerste deel, dan lukt de rest ook niet.
      if (!r && deel === delen[0]) break
    }
    router.refresh()
  }
  return (
    <FedDialoog titel="Overnemen van krachtbal.be" onClose={sluit}>
      <div className="inf-bewerk">
        <ul className="doc-delen">
          {delen.map((d) => {
            const s = staat[d]
            return (
              <li key={d} className={s === 'fout' ? 'fout' : typeof s === 'number' ? 'ok' : ''}>
                {d === 'algemeen' ? 'Formulieren, folders en reglement' : `Verslagen ${d}`}
                <b><Ic>{s === 'bezig' ? '…' : s === 'fout' ? 'Lukt niet' : typeof s === 'number' ? (s ? `+${s}` : '✓') : ''}</Ic></b>
              </li>
            )
          })}
        </ul>
        <div className="inf-voet">
          <span className="rek">{!bezig && Object.keys(staat).length > 0 && `${nieuw} nieuw`}</span>
          <button type="button" className="db-knop aan" disabled={bezig} onClick={() => void start()}>
            <CloudDownload size={18} aria-hidden />
            {bezig ? 'Bezig…' : 'Start'}
          </button>
        </div>
      </div>
    </FedDialoog>
  )
}
