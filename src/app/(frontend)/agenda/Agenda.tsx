'use client'

import { CalendarPlus, Check, CloudDownload, Download, Hourglass, MapPin, Minus, Pencil, Plus, Trash2, Users } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { Tekstvak } from '@/components/Tekstvak'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { AGENDA_NAAM, AGENDA_SOORTEN, type AgendaSoort, INSTAP_REEKSEN, type Inschrijven } from '@/lib/agenda'
import type { AgendaItem } from '@/lib/agenda-server'
import { formatDateBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import { euroNl } from '@/lib/winkel'
import { Keuze } from '../documenten/Documenten'

type Item = AgendaItem & { html: string }
type Ik = { naam: string; in: boolean; fed: boolean; club: boolean }
const nl = (dag: string, o: Intl.DateTimeFormatOptions) => formatDateBE(`${dag}T12:00:00Z`, o)
const kortDag = (dag: string) => nl(dag, { day: 'numeric', month: 'short' })

export function Agenda({ items, vandaag, ik }: { items: Item[]; vandaag: string; ik: Ik }) {
  const router = useRouter()
  const [soort, setSoort] = useState<AgendaSoort | ''>('')
  const [open, setOpen] = useState<{ wat: 'bewerk'; a: Item | null } | { wat: 'in' | 'lijst'; a: Item } | null>(null)
  const [haalt, setHaalt] = useState(false)
  const sluit = useCallback(() => setOpen(null), [])
  const soorten = AGENDA_SOORTEN.filter((s) => items.some((a) => a.soort === s))
  const zien = items.filter((a) => !soort || a.soort === soort)
  const komend = zien.filter((a) => a.dag >= vandaag)
  const voorbij = zien.filter((a) => a.dag < vandaag).reverse()
  const maanden = [...new Set(komend.map((a) => a.dag.slice(0, 7)))]
  // Het open venster toont altijd de verse gegevens, ook net na een wijziging.
  const vers = open?.a ? items.find((a) => a.id === open.a!.id) : undefined

  const haal = async () => {
    setHaalt(true)
    try {
      const r = await post<{ ok: true; nieuw: number }>('/api/agenda/overnemen', {})
      toast('success', r.nieuw ? `${r.nieuw} tornooien erbij` : 'Alles stond er al')
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    }
    setHaalt(false)
  }
  const kaart = (a: Item) => <Kaart key={a.id} a={a} ik={ik} doe={(wat) => setOpen({ wat, a })} />

  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Agenda</h1>
        {(ik.fed || ik.club) && (
          <div>
            {ik.fed && (
              <button type="button" className="db-knop" disabled={haalt} onClick={() => void haal()}>
                <CloudDownload size={18} aria-hidden />
                {haalt ? 'Bezig…' : 'krachtbal.be'}
              </button>
            )}
            <button type="button" className="db-knop aan" onClick={() => setOpen({ wat: 'bewerk', a: null })}>
              <Plus size={18} aria-hidden />
              Nieuw
            </button>
          </div>
        )}
      </div>
      {soorten.length > 1 && (
        <div className="doc-chips" role="group" aria-label="Soort">
          {(['', ...soorten] as const).map((s) => (
            <button key={s} type="button" aria-pressed={soort === s} onClick={() => setSoort(s)}>
              {s ? AGENDA_NAAM[s][1] : 'Alles'}
            </button>
          ))}
        </div>
      )}
      {maanden.map((m) => (
        <section key={m} className="ag-maand">
          <h2>{nl(`${m}-15`, { month: 'long', year: 'numeric' })}</h2>
          <div>{komend.filter((a) => a.dag.startsWith(m)).map(kaart)}</div>
        </section>
      ))}
      {!komend.length && <p className="empty">Er staat nu niets gepland.</p>}
      {voorbij.length > 0 && (
        <details className="ag-voorbij">
          <summary>Voorbij ({voorbij.length})</summary>
          <div className="ag-maand">
            <div>{voorbij.map(kaart)}</div>
          </div>
        </details>
      )}
      {open?.wat === 'bewerk' && <Bewerk a={open.a} ik={ik} sluit={sluit} />}
      {open?.wat === 'in' && vers && <SchrijfIn a={vers} ik={ik} sluit={sluit} />}
      {open?.wat === 'lijst' && vers?.lijst && <Lijst a={vers} sluit={sluit} />}
    </>
  )
}

function Kaart({ a, ik, doe }: { a: Item; ik: Ik; doe: (wat: 'bewerk' | 'in' | 'lijst') => void }) {
  const vol = a.max != null && a.bezet >= a.max
  return (
    <article id={`a${a.id}`} className={`ag-kaart ${a.soort} ${a.afgelast ? 'af' : ''}`}>
      <time dateTime={a.dag}>
        <small>{nl(a.dag, { weekday: 'short' })}</small>
        <b>{nl(a.dag, { day: 'numeric' })}</b>
        <small>{nl(a.dag, { month: 'short' })}</small>
      </time>
      <div className="ag-wat">
        <h3>{a.titel}</h3>
        <p>
          {a.uur && <span>{a.tot ? `${a.uur} - ${a.tot}` : a.uur}</span>}
          {a.plaats && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.plaats)}`} target="_blank" rel="noopener noreferrer">
              <MapPin size={14} aria-hidden /> {a.plaats}
            </a>
          )}
          {a.club && <span>{a.club}</span>}
          {a.prijs != null && <span>{a.prijs ? euroNl(a.prijs) : 'Gratis'}</span>}
        </p>
        {a.afgelast && <b className="ag-rood">Gaat niet door</b>}
        {a.html && <div className="ag-info inf-tekst" dangerouslySetInnerHTML={{ __html: a.html }} />}
        {a.clubs.length > 0 && (
          <p className="ag-clubs">
            {a.clubs.map((c) => (
              <span key={c.naam}>
                {c.naam} <b>{c.ploegen}</b>
              </span>
            ))}
          </p>
        )}
        <div className="ag-knoppen">
          {!a.afgelast && a.inschrijven !== 'nee' && (
            <>
              {a.mijn ? (
                <button type="button" className={`ag-staat ${a.mijn.wacht ? 'wacht' : 'ja'}`} disabled={!a.open && !a.mijn} onClick={() => doe('in')}>
                  {a.mijn.wacht ? <Hourglass size={17} aria-hidden /> : <Check size={17} aria-hidden />}
                  {a.mijn.wacht ? 'Wachtlijst' : a.inschrijven === 'ploegen' ? Object.entries(a.mijn.aantallen).map(([r, n]) => `${n}× ${r}`).join(', ') : a.mijn.personen > 1 ? `Met ${a.mijn.personen}` : 'Je bent erbij'}
                </button>
              ) : a.open && a.kan ? (
                <button type="button" className="db-knop aan" onClick={() => doe('in')}>
                  {vol ? 'Op de wachtlijst' : 'Schrijf in'}
                </button>
              ) : a.open && !ik.in ? (
                <Link className="db-knop aan" href="/inloggen?next=/agenda">
                  Schrijf in
                </Link>
              ) : null}
              <small>
                {!a.open ? 'Inschrijven is voorbij' : vol ? 'Volzet' : a.max != null ? `Nog ${a.max - a.bezet} ${a.max - a.bezet === 1 ? 'plaats' : 'plaatsen'}` : a.inschrijven === 'ploegen' && !a.kan && ik.in ? `Je club schrijft in, tot ${kortDag(a.sluit)}` : `Tot ${kortDag(a.sluit)}`}
              </small>
            </>
          )}
          <span className="ag-iconen">
            {a.link && (
              <a className="ag-icoon" href={a.link} target="_blank" rel="noopener noreferrer" aria-label="Meer info">
                <Download size={18} aria-hidden />
              </a>
            )}
            <a className="ag-icoon" href={`/api/agenda/${a.id}/ics`} aria-label="In mijn agenda zetten" title="In mijn agenda zetten">
              <CalendarPlus size={18} aria-hidden />
            </a>
            {a.mag && a.inschrijven !== 'nee' && (
              <button type="button" className="ag-icoon" aria-label={`Inschrijvingen: ${a.lijst?.length ?? 0}`} onClick={() => doe('lijst')}>
                <Users size={18} aria-hidden /> {a.lijst?.length ?? 0}
              </button>
            )}
            {a.mag && (
              <button type="button" className="ag-icoon" aria-label={`${a.titel} aanpassen`} onClick={() => doe('bewerk')}>
                <Pencil size={18} aria-hidden />
              </button>
            )}
          </span>
        </div>
      </div>
    </article>
  )
}

function Teller({ label, n, zet, min = 0, max = 20 }: { label: string; n: number; zet: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="ag-teller" role="group" aria-label={label}>
      <b>{label}</b>
      <button type="button" aria-label={`${label}: een minder`} disabled={n <= min} onClick={() => zet(n - 1)}>
        <Minus size={20} aria-hidden />
      </button>
      <output>{n}</output>
      <button type="button" aria-label={`${label}: een meer`} disabled={n >= max} onClick={() => zet(n + 1)}>
        <Plus size={20} aria-hidden />
      </button>
    </div>
  )
}

function SchrijfIn({ a, ik, sluit }: { a: Item; ik: Ik; sluit: () => void }) {
  const [bezig, doe] = useActie('/api/agenda')
  const [aantallen, setAantallen] = useState(a.mijn?.aantallen ?? {})
  const [personen, setPersonen] = useState(a.mijn?.personen ?? 1)
  const [naam, setNaam] = useState(a.mijn?.naam ?? ik.naam)
  const [opmerking, setOpmerking] = useState(a.mijn?.opmerking ?? '')
  const ploegen = a.inschrijven === 'ploegen'
  return (
    <FedDialoog titel={a.titel} onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await doe({ id: a.id, actie: 'inschrijf', aantallen, personen, naam, opmerking }, a.mijn ? 'Bewaard' : 'Ingeschreven')) sluit()
        }}
      >
        <p className="ag-dag">{[nl(a.dag, { weekday: 'long', day: 'numeric', month: 'long' }), a.uur, a.plaats].filter(Boolean).join(' · ')}</p>
        {ploegen ? (
          INSTAP_REEKSEN.map((r) => <Teller key={r} label={`Ploegen ${r}`} n={aantallen[r] ?? 0} zet={(n) => setAantallen({ ...aantallen, [r]: n })} />)
        ) : (
          <>
            <label>
              Naam
              <input value={naam} required maxLength={80} onChange={(e) => setNaam(e.target.value)} />
            </label>
            {a.soort !== 'opleiding' && <Teller label="Personen" min={1} n={personen} zet={setPersonen} />}
          </>
        )}
        <label>
          Opmerking
          <input value={opmerking} maxLength={200} onChange={(e) => setOpmerking(e.target.value)} />
        </label>
        <div className="inf-voet">
          {a.mijn && (
            <button type="button" className="db-knop" disabled={bezig} onClick={async () => (await doe({ id: a.id, actie: 'uitschrijf' }, 'Uitgeschreven')) && sluit()}>
              Schrijf uit
            </button>
          )}
          <span className="rek" />
          {a.open && (
            <button type="submit" className="db-knop aan" disabled={bezig}>
              {a.mijn ? 'Bewaar' : 'Schrijf in'}
            </button>
          )}
        </div>
      </form>
    </FedDialoog>
  )
}

function Lijst({ a, sluit }: { a: Item; sluit: () => void }) {
  const [bezig, doe] = useActie('/api/agenda')
  const [zeker, setZeker] = useState(0)
  const rijen = a.lijst!
  const ploegen = a.inschrijven === 'ploegen'
  const som = (r: 'U8' | 'U10' | 'U12') => rijen.filter((i) => !i.wacht).reduce((s, i) => s + (i.aantallen[r] ?? 0), 0)
  const csv = () => {
    // Een cel die met = + - @ begint, voert Excel uit als formule: met een aanhalingsteken ervoor niet.
    const cel = (t: string | number) => `"${String(t).replace(/^([=+\-@\t])/, "'$1").replace(/"/g, '""')}"`
    const kop = ploegen ? ['Club', ...INSTAP_REEKSEN, 'Opmerking', 'Status'] : ['Naam', 'Personen', 'Opmerking', 'Status']
    const tekst = [kop, ...rijen.map((i) => [i.naam, ...(ploegen ? INSTAP_REEKSEN.map((r) => i.aantallen[r] ?? 0) : [i.personen]), i.opmerking, i.wacht ? 'wachtlijst' : 'ja'])].map((r) => r.map(cel).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\ufeff${tekst}`], { type: 'text/csv' }))
    const l = document.createElement('a')
    l.href = url
    l.download = `${a.titel} ${a.dag}.csv`.replace(/[^\w .-]+/g, ' ')
    l.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <FedDialoog titel={a.titel} onClose={sluit}>
      <div className="inf-bewerk">
        <div className="ag-som">
          {ploegen ? INSTAP_REEKSEN.map((r) => <span key={r}><b>{som(r)}</b>{r}</span>) : <span><b>{a.bezet}</b>{a.max != null ? `van ${a.max}` : 'personen'}</span>}
        </div>
        <ul className="ag-lijst">
          {rijen.map((i) => (
            <li key={i.id}>
              <span>
                {i.naam}
                <small>{[ploegen ? Object.entries(i.aantallen).map(([r, n]) => `${n}× ${r}`).join(', ') : i.personen > 1 && `${i.personen} personen`, i.opmerking].filter(Boolean).join(' · ')}</small>
              </span>
              {i.wacht && <em>Wacht</em>}
              <button type="button" disabled={bezig} aria-label={`${i.naam} weghalen`} onClick={() => (zeker === i.id ? void doe({ id: a.id, actie: 'haalweg', inschrijving: i.id }, 'Weggehaald') : setZeker(i.id))}>
                {zeker === i.id ? 'Weg?' : <Trash2 size={17} aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
        {!rijen.length && <p className="empty">Nog niemand.</p>}
        {rijen.length > 0 && (
          <div className="inf-voet">
            <span className="rek" />
            <button type="button" className="db-knop" onClick={csv}>
              <Download size={17} aria-hidden />
              Excel
            </button>
          </div>
        )}
      </div>
    </FedDialoog>
  )
}

const INSCHRIJF_KEUZE: [Inschrijven, string][] = [['nee', 'Niet nodig'], ['personen', 'Per persoon'], ['ploegen', 'Ploegen U8-U12']]

function Bewerk({ a, ik, sluit }: { a: Item | null; ik: Ik; sluit: () => void }) {
  const [bezig, doe] = useActie('/api/agenda')
  const [zeker, setZeker] = useState(false)
  const [v, setV] = useState({
    van: ik.fed ? 'federatie' : 'club',
    soort: a?.soort ?? (ik.fed ? ('instap' as AgendaSoort) : ('activiteit' as AgendaSoort)),
    titel: a?.titel ?? '',
    dag: a?.dag ?? '',
    uur: a?.uur ?? '',
    tot: a?.tot ?? '',
    plaats: a?.plaats ?? '',
    info: a?.info ?? '',
    link: a?.link ?? '',
    inschrijven: a?.inschrijven ?? (ik.fed ? ('ploegen' as Inschrijven) : ('nee' as Inschrijven)),
    sluit: a?.eigenSluit ?? '',
    max: a?.max != null ? String(a.max) : '',
    prijs: a?.prijs != null ? String(a.prijs) : '',
  })
  const kies = (soort: AgendaSoort) => setV({ ...v, soort, inschrijven: a?.lijst?.length ? v.inschrijven : soort === 'instap' ? 'ploegen' : soort === 'opleiding' ? 'personen' : v.inschrijven })
  return (
    <FedDialoog titel={a ? a.titel : 'Nieuw in de agenda'} onClose={sluit} breed>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await doe({ actie: 'bewaar', ...(a ? { id: a.id } : {}), ...v }, 'Bewaard')) sluit()
        }}
      >
        {!a && ik.fed && ik.club && <Keuze label="Van" waarde={v.van} zet={(van) => setV({ ...v, van })} opties={[['federatie', 'Federatie'], ['club', 'Mijn club']]} />}
        <Keuze label="Soort" waarde={v.soort} zet={kies} opties={AGENDA_SOORTEN.map((s) => [s, AGENDA_NAAM[s][0]] as const)} />
        <label>
          Titel
          <input value={v.titel} maxLength={100} required={v.soort !== 'instap'} placeholder={v.soort === 'instap' ? `Instaptornooi ${v.plaats}` : ''} onChange={(e) => setV({ ...v, titel: e.target.value })} />
        </label>
        <div className="ag-drie">
          <label>
            Dag
            <input type="date" required value={v.dag} onChange={(e) => setV({ ...v, dag: e.target.value })} />
          </label>
          <label>
            Van
            <input type="time" value={v.uur} onChange={(e) => setV({ ...v, uur: e.target.value })} />
          </label>
          <label>
            Tot
            <input type="time" value={v.tot} onChange={(e) => setV({ ...v, tot: e.target.value })} />
          </label>
        </div>
        <label>
          Plaats
          <input value={v.plaats} maxLength={120} onChange={(e) => setV({ ...v, plaats: e.target.value })} />
        </label>
        <Keuze label="Inschrijven" waarde={v.inschrijven} zet={(inschrijven) => setV({ ...v, inschrijven })} opties={INSCHRIJF_KEUZE} />
        {v.inschrijven !== 'nee' && (
          <div className="ag-drie">
            <label>
              Tot en met
              <input type="date" value={v.sluit} max={v.dag || undefined} onChange={(e) => setV({ ...v, sluit: e.target.value })} />
            </label>
            <label>
              {v.inschrijven === 'ploegen' ? 'Max. ploegen' : 'Plaatsen'}
              <input type="number" min={1} inputMode="numeric" value={v.max} onChange={(e) => setV({ ...v, max: e.target.value })} />
            </label>
            <label>
              Prijs €
              <input type="number" min={0} step="0.01" inputMode="decimal" value={v.prijs} onChange={(e) => setV({ ...v, prijs: e.target.value })} />
            </label>
          </div>
        )}
        <Tekstvak label="Info" rijen={4} waarde={v.info} zet={(info) => setV((o) => ({ ...o, info }))} />
        <label>
          Link of PDF
          <input value={v.link} placeholder="https://" inputMode="url" maxLength={500} onChange={(e) => setV({ ...v, link: e.target.value })} />
        </label>
        <div className="inf-voet">
          {a && (
            <>
              <button type="button" className="db-knop" disabled={bezig} onClick={async () => (await doe({ id: a.id, actie: 'afgelast', afgelast: !a.afgelast }, a.afgelast ? 'Gaat door' : 'Afgelast')) && sluit()}>
                {a.afgelast ? 'Gaat toch door' : 'Afgelasten'}
              </button>
              <button type="button" className="db-knop" disabled={bezig} onClick={async () => (zeker ? (await doe({ id: a.id, actie: 'weg' }, 'Verwijderd')) && sluit() : setZeker(true))}>
                <Trash2 size={17} aria-hidden />
                {zeker ? 'Zeker?' : 'Verwijderen'}
              </button>
            </>
          )}
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig}>
            Bewaar
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
