'use client'

import { Banknote, BellRing, FileUp, Landmark, ListPlus, Settings, Share2, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useRef, useState } from 'react'

import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { ibanTekst, LIDGELD_SOORTEN, MAX_SCHIJVEN, MAX_TOESLAGEN, SOORT_LABEL, type Stand } from '@/lib/lidgeld'
import type { Instellingen, LidgeldRij } from '@/lib/lidgeld-server'
import { post } from '@/lib/post'
import { formatEuro } from '@/lib/vergoeding'

const WOORD: Record<Stand, string> = { betaald: 'Betaald', open: 'Open', deels: 'Deels', laat: 'Te laat', kwijt: 'Kwijt' }
const FILTERS: [string, string, (s: Stand) => boolean][] = [
  ['laat', 'Te laat', (s) => s === 'laat'],
  ['open', 'Open', (s) => s === 'open' || s === 'deels'],
  ['betaald', 'Betaald', (s) => s === 'betaald' || s === 'kwijt'],
]
const dag = (d: string) => formatDateBE(`${d}T12:00:00Z`, { day: 'numeric', month: 'short' })

export function Lidgeld({ rijen, inst }: { rijen: LidgeldRij[]; inst: Instellingen }) {
  const router = useRouter()
  const bestand = useRef<HTMLInputElement>(null)
  const ingesteld = Boolean(inst.iban && Object.keys(inst.tarieven).length)
  const [filter, setFilter] = useState<string | null>(null)
  const [zoek, setZoek] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [bezig, setBezig] = useState(false)
  const som = (f: (r: LidgeldRij) => number) => rijen.reduce((t, r) => t + Math.round(f(r) * 100), 0) / 100
  const laat = rijen.filter((r) => r.beeld.stand === 'laat')

  const doe = async <T,>(body: object, klaar: (r: T) => string) => {
    setBezig(true)
    try {
      toast('success', klaar(await post<T>('/api/club/lidgeld', body)))
      router.refresh()
      return true
    } catch (err) {
      toast('error', (err as Error).message)
      return false
    } finally {
      setBezig(false)
    }
  }
  const bank = async (f: File | undefined) => {
    if (f) await doe<{ geboekt: number }>({ actie: 'bank', csv: await f.text() }, (r) => `${r.geboekt} betaling${r.geboekt === 1 ? '' : 'en'} geboekt`)
    if (bestand.current) bestand.current.value = ''
  }

  const test = FILTERS.find((f) => f[0] === filter)?.[2]
  const lijst = rijen.filter((r) => (!test || test(r.beeld.stand)) && r.naam.toLowerCase().includes(zoek.trim().toLowerCase()))

  return (
    <div className="lg">
      {rijen.length > 0 && (
        <dl className="lg-som">
          <div className="ja"><dt>Binnen</dt><dd>{formatEuro(som((r) => r.beeld.betaald))}</dd></div>
          <div><dt>Open</dt><dd>{formatEuro(som((r) => r.beeld.open))}</dd></div>
          <div className={laat.length ? 'nee' : ''}><dt>Te laat</dt><dd>{laat.length}</dd></div>
        </dl>
      )}
      {ingesteld && (
        <div className="lg-acties">
          <button type="button" className="lg-knop" disabled={bezig} onClick={() => doe<{ gemaakt: number; zonderTarief: string[] }>({ actie: 'klaarzetten' }, (r) => `${r.gemaakt} klaargezet${r.zonderTarief.length ? `, ${r.zonderTarief.length} zonder tarief` : ''}`)}><ListPlus size={18} aria-hidden /> Klaarzetten</button>
          <button type="button" className="lg-knop" disabled={bezig} onClick={() => bestand.current?.click()}><FileUp size={18} aria-hidden /> Bankafschrift</button>
          <button type="button" className="lg-knop" disabled={bezig || !laat.length} onClick={() => doe<{ verwittigd: number }>({ actie: 'herinner' }, (r) => `${r.verwittigd} herinnerd`)}><BellRing size={18} aria-hidden /> Herinner</button>
          <input ref={bestand} type="file" accept=".csv,text/csv" hidden aria-label="Bankafschrift (CSV)" onChange={(e) => void bank(e.target.files?.[0])} />
        </div>
      )}
      {rijen.length > 0 && (
        <div className="lg-filters">
          {FILTERS.map(([k, l, t]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? null : k)}>{l} {rijen.filter((r) => t(r.beeld.stand)).length}</button>
          ))}
          <input type="search" placeholder="Zoek" aria-label="Zoek op naam" value={zoek} onChange={(e) => setZoek(e.target.value)} />
        </div>
      )}
      <ul className="lg-lijst">
        {lijst.map((r) => (
          <li key={r.id} className={`lg-kaart ${r.beeld.stand}`}>
            <button type="button" className="lg-rij" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span><strong>{r.naam}</strong><small>{SOORT_LABEL(r.soort)}{r.beeld.volgende ? ` · ${dag(r.beeld.volgende.vervaldag)}` : ''}{r.beeld.toeslag ? ` · + ${formatEuro(r.beeld.toeslag)} toeslag` : ''}</small></span>
              <span className="lg-bedrag"><b>{formatEuro(r.beeld.open || r.beeld.totaal)}</b><small>{WOORD[r.beeld.stand]}</small></span>
            </button>
            {open === r.id && <Detail key={r.beeld.betaald} r={r} inst={inst} bezig={bezig} doe={doe} />}
          </li>
        ))}
      </ul>
      {rijen.length > 0 && !lijst.length && <p className="empty">Niemand.</p>}
      <details className="lg-inst" id="instellingen" open={!ingesteld}>
        <summary><Settings size={18} aria-hidden /> Instellingen</summary>
        <Instel inst={inst} bezig={bezig} doe={doe} />
      </details>
    </div>
  )
}

type Doe = <T>(body: object, klaar: (r: T) => string) => Promise<boolean>

function Detail({ r, inst, bezig, doe }: { r: LidgeldRij; inst: Instellingen; bezig: boolean; doe: Doe }) {
  const [bedrag, setBedrag] = useState(String(r.beeld.volgende?.open ?? r.beeld.open).replace('.', ','))
  const boek = (bron: 'cash' | 'overschrijving') => doe({ actie: 'betaald', id: r.id, bedrag: Number(bedrag.replace(',', '.')), bron }, () => 'Geboekt')
  const deel = async () => {
    const text = `Lidgeld ${r.naam}: ${formatEuro(r.beeld.volgende?.open ?? r.beeld.open)}\n${ibanTekst(inst.iban)} (${inst.rekeninghouder})\n${r.ogm}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast('success', 'Gekopieerd')
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast('error', 'Kopiëren lukte niet')
    }
  }
  return (
    <div className="lg-detail">
      {r.beeld.open > 0 && (
        <div className="lg-acties">
          <input inputMode="decimal" aria-label="Bedrag" value={bedrag} onChange={(e) => setBedrag(e.target.value)} />
          <button type="button" className="lg-knop ja" disabled={bezig} onClick={() => boek('cash')}><Banknote size={18} aria-hidden /> Cash</button>
          <button type="button" className="lg-knop ja" disabled={bezig} onClick={() => boek('overschrijving')}><Landmark size={18} aria-hidden /> Bank</button>
          <button type="button" className="lg-knop" onClick={deel}><Share2 size={18} aria-hidden /> Deel</button>
        </div>
      )}
      <ul className="lg-betalingen">
        {r.betalingen.map((b) => (
          <li key={b.id}>
            {dag(b.datum)} · {formatEuro(b.bedrag)} · {b.bron === 'cash' ? 'cash' : 'bank'}
            {b.bron !== 'bank' && <button type="button" aria-label={`Schrap ${formatEuro(b.bedrag)}`} disabled={bezig} onClick={() => doe({ actie: 'schrap', betalingId: b.id }, () => 'Geschrapt')}><Trash2 size={16} aria-hidden /></button>}
          </li>
        ))}
      </ul>
      <p className="lg-ogm">
        {r.ogm}
        {(r.beeld.open > 0 || r.beeld.stand === 'kwijt') && (
          <button type="button" disabled={bezig} onClick={() => doe({ actie: 'kwijt', id: r.id, kwijt: r.beeld.stand !== 'kwijt' }, () => (r.beeld.stand === 'kwijt' ? 'Weer open' : 'Kwijtgescholden'))}>{r.beeld.stand === 'kwijt' ? 'Weer openzetten' : 'Kwijtschelden'}</button>
        )}
      </p>
    </div>
  )
}

function Instel({ inst, bezig, doe }: { inst: Instellingen; bezig: boolean; doe: Doe }) {
  const bewaar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const getal = (k: string) => Number(String(f.get(k) ?? '').replace(',', '.'))
    void doe(
      { actie: 'instellingen', open: f.has('open'), rekeninghouder: f.get('rekeninghouder'), iban: f.get('iban'), schijven: getal('schijven'), binnenDagen: getal('binnenDagen'), toeslagen: Array.from({ length: MAX_TOESLAGEN }, (_, i) => ({ na: f.get(`na_${i}`), bedrag: getal(`toe_${i}`) })), tarieven: Object.fromEntries(LIDGELD_SOORTEN.map((s) => [s, getal(`t_${s}`)])) },
      () => 'Bewaard',
    )
  }
  return (
    <form onSubmit={bewaar}>
      <div className="lg-velden">
        <label>IBAN<input name="iban" defaultValue={ibanTekst(inst.iban)} placeholder="BE.. .... .... ...." autoComplete="off" /></label>
        <label>Op naam van<input name="rekeninghouder" defaultValue={inst.rekeninghouder} maxLength={70} autoComplete="off" /></label>
        <label>Schijven<select name="schijven" defaultValue={inst.schijven}>{Array.from({ length: MAX_SCHIJVEN }, (_, i) => <option key={i} value={i + 1}>{i ? `${i + 1} (per maand)` : 'In één keer'}</option>)}</select></label>
        <label>Betalen binnen (dagen)<input name="binnenDagen" type="number" min={1} max={120} defaultValue={inst.binnenDagen} /></label>
      </div>
      <fieldset className="lg-tarieven">
        <legend>Lidgeld per seizoen (€)</legend>
        {LIDGELD_SOORTEN.map((s) => <label key={s}>{SOORT_LABEL(s)}<input name={`t_${s}`} inputMode="decimal" defaultValue={inst.tarieven[s] ?? ''} /></label>)}
      </fieldset>
      <fieldset className="lg-tarieven lg-toeslag">
        <legend>Extra bij laat betalen (€)</legend>
        {Array.from({ length: MAX_TOESLAGEN }, (_, i) => (
          <div key={i}>
            <label>Na<input name={`na_${i}`} type="date" defaultValue={inst.toeslagen[i]?.na ?? ''} /></label>
            <label>Erbij<input name={`toe_${i}`} inputMode="decimal" defaultValue={inst.toeslagen[i]?.bedrag ?? ''} /></label>
          </div>
        ))}
      </fieldset>
      <label className="lg-schakel"><input type="checkbox" name="open" defaultChecked={inst.open} /> Online inschrijven aan</label>
      <button className="lg-knop hoofd" disabled={bezig}>Bewaar</button>
    </form>
  )
}
