'use client'

import { ArrowDown, ArrowUp, Check, FileText, Pencil, Play, Plus, Send, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { NODIG, OPROEP_DAGEN, PUNT_LABEL, PUNT_SOORTEN, type PuntSoort } from '@/lib/algemene-vergadering'
import type { AvBeeld, Mandaat, PuntBeeld } from '@/lib/algemene-vergadering-server'
import { dateStrBE, formatDateBE, formatTimeBE, shiftDateStr } from '@/lib/datetime'
import { Nieuw, SOORT, STATUS } from '../AvLijst'
import '@/components/vlak.css'
import '../av.css'

type Doe = (actie: string, v?: Record<string, unknown>) => Promise<boolean>
type Orgaan = { code: string; kort: string }

/** De zaal: voor de federatie de regie, voor een lid de stemknoppen. Loopt live mee zolang de vergadering bezig is. */
export function AvZaal({ begin, organen, mandaten }: { begin: AvBeeld; organen: Orgaan[]; mandaten: Mandaat[] }) {
  const router = useRouter()
  const [av, setAv] = useState(begin)
  const [luik, setLuik] = useState<'agenda' | 'leden'>('agenda')
  const [blad, setBlad] = useState<{ soort: 'punt'; p: PuntBeeld | null; tekst?: string; voorstel?: string } | { soort: 'hand'; p: PuntBeeld } | { soort: 'tweede' | 'boetes' | 'voorstel' } | null>(null)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const dicht = useCallback(() => (setBlad(null), setFout('')), [])

  const doe: Doe = async (actie, v = {}) => {
    setBezig(true)
    setFout('')
    try {
      const res = await fetch('/api/algemene-vergadering', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, actie, id: av.id }) })
      const j = (await res.json().catch(() => ({}))) as { av?: AvBeeld | null; error?: string }
      if (!res.ok) throw new Error(j.error || 'Dat lukte niet.')
      if (j.av === null) router.push('/algemene-vergadering')
      else if (j.av) setAv(j.av)
      return true
    } catch (e) {
      setFout((e as Error).message)
      return false
    } finally {
      setBezig(false)
    }
  }

  // Live: de stroom zegt dat er iets veranderde, dan haalt dit scherm zijn eigen beeld op.
  const loopt = av.status === 'opgeroepen' || av.status === 'bezig'
  const versie = useRef('')
  useEffect(() => {
    if (!loopt) return
    const es = new EventSource(`/api/algemene-vergadering/stream?id=${begin.id}`)
    es.addEventListener('versie', (e) => {
      const v = (e as MessageEvent<string>).data
      if (v === versie.current) return
      const eerste = !versie.current
      versie.current = v
      if (eerste) return
      fetch(`/api/algemene-vergadering?id=${begin.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { av?: AvBeeld } | null) => j?.av && setAv(j.av))
        .catch(() => {})
    })
    return () => es.close()
  }, [loopt, begin.id])

  const open = av.punten.find((p) => p.status === 'open')
  const naam = (k: string | null) => av.leden.find((l) => l.k === k)?.n ?? ''
  const vandaag = dateStrBE()
  const dag = dateStrBE(new Date(av.datum))
  const melding = fout && (
    <p className="vk-meld fout" role="alert">
      {fout}
    </p>
  )
  const tweede = av.status === 'gesloten' && av.punten.some((p) => ['statuten', 'doel', 'ontbinding'].includes(p.soort) && (p.uitslag ? !p.uitslag.quorum : !p.genoeg)) && av.soort !== 'tweede'

  return (
    <div className="vk">
      <header className="vk-kop">
        <time className="av-dag" dateTime={av.datum}>
          <small>{formatDateBE(av.datum, { month: 'short' })}</small>
          <b>{formatDateBE(av.datum, { day: 'numeric' })}</b>
        </time>
        <h1 style={{ flexBasis: 200 }}>
          {SOORT[av.soort]}
          <small style={{ display: 'block', margin: '4px 0 0' }}>{[formatTimeBE(av.datum), av.plaats].filter(Boolean).join(' · ')}</small>
        </h1>
        <span className={`vk-pil ${STATUS[av.status][1]}`}>{STATUS[av.status][0]}</span>
      </header>
      {!blad && melding}

      {open && av.stemVoor.length > 0 && <Stem key={open.id} p={open} av={av} naam={naam} bezig={bezig} doe={doe} />}
      {av.status === 'bezig' && !open && av.stemVoor.length > 0 && !av.fed && <p className="vk-meld"><Ic>⏳</Ic> De volgende stemming verschijnt hier vanzelf</p>}
      {av.status === 'opgeroepen' && av.eigen.map((k) => <Komt key={k} lid={k} av={av} naam={naam} bezig={bezig} doe={doe} />)}

      {av.fed && av.status === 'voorbereiding' && (
        <button type="button" className="vk-knop vol groot" disabled={bezig || !av.opTijd || !av.punten.length || !av.plaats} onClick={() => doe('oproepen')}>
          <Send size={20} aria-hidden /> {!av.opTijd ? `Minstens ${OPROEP_DAGEN} dagen vooraf` : !av.plaats ? 'Vul eerst de plaats in' : `${av.leden.length} leden oproepen`}
        </button>
      )}
      {av.fed && av.status === 'opgeroepen' && dag <= vandaag && (
        <button type="button" className="vk-knop vol groot" disabled={bezig} onClick={() => doe('starten')}>
          <Play size={20} aria-hidden /> Vergadering starten
        </button>
      )}
      {av.status !== 'voorbereiding' && av.status !== 'opgeroepen' && <Quorum av={av} />}

      <div className="vk-chips av-tabs">
        <button type="button" className="vk-chip" aria-pressed={luik === 'agenda'} onClick={() => setLuik('agenda')}>
          <Ic>📋</Ic> Agenda <i>{av.punten.length}</i>
        </button>
        <button type="button" className="vk-chip" aria-pressed={luik === 'leden'} onClick={() => setLuik('leden')}>
          <Ic>👥</Ic> Leden <i>{av.leden.length}</i>
        </button>
      </div>

      <div className="av-kol">
        <section className={`av-luik${luik === 'agenda' ? ' aan' : ''}`} aria-label="Agenda">
          <ol className="av-punten">
            {av.punten.map((p, i) => (
              <Punt key={p.id} p={p} i={i} av={av} naam={naam} bezig={bezig} loopt={Boolean(open)} doe={doe} bewerk={() => setBlad({ soort: 'punt', p })} hand={() => setBlad({ soort: 'hand', p })} />
            ))}
          </ol>
          {av.fed && av.status !== 'gesloten' && (
            <button type="button" className="vk-knop" onClick={() => setBlad({ soort: 'punt', p: null })}>
              <Plus size={20} aria-hidden /> Punt
            </button>
          )}
          {av.fed && av.status === 'voorbereiding' && <Verkiezingen av={av} mandaten={mandaten} organen={organen} bezig={bezig} doe={doe} />}
          {av.voorstellen.length > 0 && av.status !== 'gesloten' && (
            <>
              <h2 className="vk-titel"><Ic>💡</Ic> Voorstellen van leden</h2>
              <ul className="vk-lijst">
                {av.voorstellen.map((v) => (
                  <li key={v.id}>
                    <button type="button" className="vk-rij" onClick={() => setBlad({ soort: 'punt', p: null, tekst: v.t, voorstel: v.id })}>
                      <span className="wie">
                        {v.t}
                        <small>{v.door}</small>
                      </span>
                      <Plus size={20} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!av.fed && av.status === 'opgeroepen' && (
            <button type="button" className="vk-knop" onClick={() => setBlad({ soort: 'voorstel' })}>
              <Ic>💡</Ic> Punt voorstellen
            </button>
          )}
          {av.status !== 'voorbereiding' && (
            <a className="vk-knop" href={`/api/algemene-vergadering/register?id=${av.id}`} target="_blank" rel="noreferrer">
              <FileText size={20} aria-hidden /> {av.status === 'gesloten' ? 'Register van de besluiten' : 'Agenda als PDF'}
            </a>
          )}
          {av.fed && av.status === 'bezig' && (
            <button type="button" className="vk-knop rood" disabled={bezig || Boolean(open)} onClick={() => confirm('De vergadering sluiten? De besluiten liggen dan vast.') && doe('sluiten')}>
              Vergadering sluiten
            </button>
          )}
          {av.fed && tweede && (
            <button type="button" className="vk-knop vol" onClick={() => setBlad({ soort: 'tweede' })}>
              <Ic>🔁</Ic> Tweede vergadering plannen
            </button>
          )}
          {av.fed && av.status === 'gesloten' && !av.boeteGegeven && av.leden.some((l) => l.club && !telt(av, l.k)) && (
            <button type="button" className="vk-knop" onClick={() => setBlad({ soort: 'boetes' })}>
              <Ic>💶</Ic> Boete voor afwezige clubs
            </button>
          )}
          {av.fed && av.status === 'voorbereiding' && (
            <button type="button" className="vk-knop rood klein" disabled={bezig} onClick={() => confirm('Deze vergadering weggooien?') && doe('weg')}>
              <Trash2 size={17} aria-hidden /> Weggooien
            </button>
          )}
        </section>
        <aside className={`av-luik${luik === 'leden' ? ' aan' : ''}`} aria-label="Leden">
          <Leden av={av} naam={naam} bezig={bezig} loopt={Boolean(open)} doe={doe} />
        </aside>
      </div>

      {blad?.soort === 'punt' && <PuntBlad p={blad.p} tekst={blad.tekst} voorbereiding={av.status === 'voorbereiding'} organen={organen} bezig={bezig} melding={melding} dicht={dicht} bewaar={async (inhoud) => (await doe('punt', { punt: blad.p?.id, inhoud, voorstel: blad.voorstel })) && dicht()} />}
      {blad?.soort === 'hand' && <Hand p={blad.p} stemmen={av.zaal.stemmen} bezig={bezig} melding={melding} dicht={dicht} bewaar={async (hand) => (await doe('stemdicht', { punt: blad.p.id, hand })) && dicht()} />}
      {blad?.soort === 'tweede' && <Nieuw na={av.id} vroegst={[shiftDateStr(dag, OPROEP_DAGEN), shiftDateStr(vandaag, OPROEP_DAGEN)].sort().at(-1)} dicht={dicht} />}
      {blad?.soort === 'voorstel' && <Voorstel bezig={bezig} melding={melding} dicht={dicht} stuur={async (tekst) => (await doe('voorstel', { tekst })) && dicht()} />}
      {blad?.soort === 'boetes' && <Boetes namen={av.leden.filter((l) => l.club && !telt(av, l.k) && l.komt !== 'was').map((l) => l.n)} bezig={bezig} melding={melding} dicht={dicht} stuur={async (bedrag) => (await doe('boetes', { bedrag })) && dicht()} />}
    </div>
  )
}

const telt = (av: AvBeeld, k: string) => {
  const l = av.leden.find((x) => x.k === k)
  return Boolean(l?.aanwezig || (l?.volmachtAan && av.leden.find((x) => x.k === l.volmachtAan)?.aanwezig))
}

function Quorum({ av }: { av: AvBeeld }) {
  const { stemmen, totaal } = av.zaal
  return (
    <div className="av-quorum">
      <div>
        <strong>
          {stemmen}/{totaal}
        </strong>
        <span>stemmen in de zaal</span>
        <span className={`vk-pil ${av.quorum ? 'groen' : 'rood'}`} style={{ flex: '0 0 auto' }}>
          {av.quorum ? 'Genoeg leden' : 'Te weinig leden'}
        </span>
      </div>
      <div className="av-meter">
        <i className={av.quorum ? 'goed' : ''} style={{ width: `${(100 * stemmen) / Math.max(1, totaal)}%` }} />
        <u style={{ left: '50%' }} title="De helft" />
      </div>
    </div>
  )
}

/** Eén kaart per stem die je mag uitbrengen: je eigen stem, je club, en wie je een volmacht gaf. */
function Stem({ p, av, naam, bezig, doe }: { p: PuntBeeld; av: AvBeeld; naam: (k: string | null) => string; bezig: boolean; doe: Doe }) {
  return (
    <section className="av-stem" aria-live="polite">
      <h2>
        <Ic>{PUNT_LABEL[p.soort].i}</Ic> {p.t}
        <small>
          <Ic>{p.geheim ? '🔒 Geheim · ' : ''}</Ic>
          {p.extra ? 'Eenparig' : NODIG[p.soort]}
        </small>
      </h2>
      {av.stemVoor.map((k) => (
        <Kies key={k} p={p} lid={k} titel={av.stemVoor.length > 1 || av.fed ? naam(k) : ''} klaar={Boolean(p.mijn[k])} bezig={bezig} doe={doe} />
      ))}
    </section>
  )
}

function Kies({ p, lid, titel, klaar, bezig, doe }: { p: PuntBeeld; lid: string; titel: string; klaar: boolean; bezig: boolean; doe: Doe }) {
  const [keuze, setKeuze] = useState<string | string[] | null>(null)
  const kop = titel && <p className="voor-wie">{titel}</p>
  if (klaar) {
    return (
      <div>
        <p className="av-gestemd">
          <Check size={24} aria-hidden /> {titel ? `${titel}: gestemd` : 'Je stem is binnen'}
        </p>
      </div>
    )
  }
  const knop = (
    <button type="button" className="vk-knop vol groot" disabled={bezig || keuze == null || (Array.isArray(keuze) && !keuze.length)} onClick={() => doe('stem', { punt: p.id, lid, keuze })}>
      Stemmen
    </button>
  )
  if (p.soort === 'personen') {
    const gekozen = Array.isArray(keuze) ? keuze : []
    return (
      <div className="vk" style={{ gap: 10, paddingBottom: 0 }}>
        {kop}
        <div className="av-kandidaten">
          {p.kandidaten.map((k) => {
            const aan = gekozen.includes(k.id)
            return (
              <button key={k.id} type="button" aria-pressed={aan} disabled={!aan && gekozen.length >= p.plaatsen} onClick={() => setKeuze(aan ? gekozen.filter((x) => x !== k.id) : [...gekozen, k.id])}>
                <i aria-hidden>{aan && <Check size={18} />}</i>
                {k.n}
              </button>
            )
          })}
        </div>
        <div className="vk-knoppen">
          <button type="button" className="vk-chip" aria-pressed={keuze === 'tegen'} onClick={() => setKeuze('tegen')}>
            Niemand van hen
          </button>
          <button type="button" className="vk-chip" aria-pressed={keuze === 'blanco'} onClick={() => setKeuze('blanco')}>
            Blanco
          </button>
        </div>
        {knop}
      </div>
    )
  }
  return (
    <div className="vk" style={{ gap: 10, paddingBottom: 0 }}>
      {kop}
      <div className="av-keuzes">
        <Ic>{(
          [
            ['voor', '👍', 'Voor'],
            ['tegen', '👎', 'Tegen'],
            ['onthouding', '✋', 'Onthouding'],
          ] as const
        ).map(([k, i, t]) => (
          <button key={k} type="button" className={k} aria-pressed={keuze === k} onClick={() => setKeuze(k)}>
            <span aria-hidden>{i}</span>
            {t}
          </button>
        ))}</Ic>
      </div>
      {knop}
    </div>
  )
}

/** Voor de vergadering: kom je, of geef je je stem mee? */
function Komt({ lid, av, naam, bezig, doe }: { lid: string; av: AvBeeld; naam: (k: string | null) => string; bezig: boolean; doe: Doe }) {
  const l = av.leden.find((x) => x.k === lid)!
  return (
    <section className="vk-kaart">
      <header>
        <h2>{l.n}: kom je?</h2>
      </header>
      <div className="vk-knoppen">
        <button type="button" className={`vk-knop${l.komt === 'ja' ? ' vol' : ''}`} aria-pressed={l.komt === 'ja'} disabled={bezig} onClick={() => doe('komt', { lid, antwoord: 'ja' })}>
          <Ic>👍</Ic> Ja
        </button>
        <button type="button" className={`vk-knop${l.komt === 'nee' ? ' rood' : ''}`} aria-pressed={l.komt === 'nee'} disabled={bezig} onClick={() => doe('komt', { lid, antwoord: 'nee' })}>
          <Ic>✋</Ic> Neen
        </button>
      </div>
      {l.komt === 'nee' && (
        <label className="vk-veld">
          <Ic>✍️</Ic> Volmacht aan
          <select value={l.volmachtAan ?? ''} disabled={bezig} onChange={(e) => doe('volmacht', { lid, aan: e.target.value || null })}>
            <option value="">Niemand</option>
            {av.leden
              .filter((x) => x.k !== lid && !x.volmachtAan && (!x.volmachtVan || x.volmachtVan === lid))
              .map((x) => (
                <option key={x.k} value={x.k}>
                  {x.n}
                </option>
              ))}
          </select>
        </label>
      )}
      {l.volmachtVan && <p className="vk-meld goed"><Ic>✍️</Ic> Je stemt ook voor {naam(l.volmachtVan)}</p>}
    </section>
  )
}

function Punt({ p, i, av, naam, bezig, loopt, doe, bewerk, hand }: { p: PuntBeeld; i: number; av: AvBeeld; naam: (k: string | null) => string; bezig: boolean; loopt: boolean; doe: Doe; bewerk: () => void; hand: () => void }) {
  const voor = av.status === 'voorbereiding'
  const pen = av.fed && p.status === 'wacht' && av.status !== 'gesloten' && (voor || p.extra)
  const u = p.uitslag
  const t = p.telling
  const som = t && p.soort !== 'personen' ? (t.voor ?? 0) + (t.tegen ?? 0) + (t.onthouding ?? 0) : 0
  return (
    <li className={`av-punt ${p.status}`}>
      <header>
        <span className="nr" aria-hidden>
          <Ic>{PUNT_LABEL[p.soort].i}</Ic>
        </span>
        <span className="wat">
          {i + 1}. {p.t}
          <small>
            {[p.extra ? 'Buiten de agenda: eenparig' : NODIG[p.soort], p.geheim ? 'geheim' : '', p.soort === 'personen' ? `${p.plaatsen} ${p.plaatsen === 1 ? 'plaats' : 'plaatsen'}` : ''].filter(Boolean).join(' · ')}
          </small>
        </span>
        {pen ? (
          <span className="av-pen">
            {voor && (
              <>
                <button type="button" aria-label="Hoger" disabled={bezig || i === 0} onClick={() => doe('schuif', { punt: p.id, stap: -1 })}>
                  <ArrowUp size={18} />
                </button>
                <button type="button" aria-label="Lager" disabled={bezig || i === av.punten.length - 1} onClick={() => doe('schuif', { punt: p.id, stap: 1 })}>
                  <ArrowDown size={18} />
                </button>
              </>
            )}
            <button type="button" aria-label="Aanpassen" onClick={bewerk}>
              <Pencil size={18} />
            </button>
            <button type="button" aria-label="Weghalen" disabled={bezig} onClick={() => doe('puntweg', { punt: p.id })}>
              <Trash2 size={18} />
            </button>
          </span>
        ) : p.status === 'dicht' && p.soort !== 'info' ? (
          <span className={`vk-pil ${u?.aangenomen ? 'groen' : u?.aangenomen == null ? 'oranje' : 'rood'}`}>{!u?.quorum ? 'Ongeldig' : u.aangenomen ? (p.soort === 'personen' ? 'Verkozen' : 'Aangenomen') : u.aangenomen == null ? 'Gelijk' : p.soort === 'personen' ? 'Niemand' : 'Verworpen'}</span>
        ) : p.status === 'dicht' ? (
          <span className="vk-pil">Besproken</span>
        ) : av.status === 'gesloten' ? (
          <span className="vk-pil">Niet gestemd</span>
        ) : null}
      </header>
      {p.uitleg && <p>{p.uitleg}</p>}
      {p.soort === 'personen' && !t && (
        <ul className="av-namen">
          {p.kandidaten.map((k) => (
            <li key={k.id}>{k.n}</li>
          ))}
        </ul>
      )}
      {t && p.soort === 'personen' && (
        <ul className="av-namen">
          {[...p.kandidaten]
            .sort((a, b) => (t[b.id] ?? 0) - (t[a.id] ?? 0))
            .map((k) => (
              <li key={k.id} className={u?.verkozen.includes(k.id) ? 'ja' : ''}>
                {u?.verkozen.includes(k.id) && <Check size={18} aria-label="verkozen" />}
                {k.n}
                <b>{t[k.id] ?? 0}</b>
              </li>
            ))}
        </ul>
      )}
      {som > 0 && (
        <div className="av-balk" role="img" aria-label={p.zin}>
          {(t!.voor ?? 0) > 0 && (
            <span className="v" style={{ flexGrow: t!.voor }}>
              {t!.voor}
            </span>
          )}
          {(t!.tegen ?? 0) > 0 && (
            <span className="t" style={{ flexGrow: t!.tegen }}>
              {t!.tegen}
            </span>
          )}
          {(t!.onthouding ?? 0) > 0 && <span style={{ flexGrow: t!.onthouding }}>{t!.onthouding}</span>}
        </div>
      )}
      {p.wie && Object.keys(p.wie).length > 0 && (
        <details className="av-wie">
          <summary>Wie stemde wat</summary>
          <ul className="av-namen">
            {Object.entries(p.wie).map(([k, v]) => (
              <li key={k}>
                {naam(k)}
                <b><Ic>{v === 'voor' ? '👍' : v === 'tegen' ? '👎' : '✋'}</Ic></b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {av.fed && av.status === 'bezig' && (
        <div className="vk-knoppen">
          {p.status === 'wacht' && p.soort === 'info' && (
            <button type="button" className="vk-knop klein" disabled={bezig} onClick={() => doe('stemopen', { punt: p.id })}>
              <Check size={18} aria-hidden /> Besproken
            </button>
          )}
          {p.status === 'wacht' && p.soort !== 'info' && (
            <>
              {!p.genoeg && <p className="vk-meld" style={{ flex: '1 1 100%' }}>{p.extra ? 'Kan enkel als alle leden er zijn' : 'Te weinig leden voor een geldig besluit'}</p>}
              <button type="button" className="vk-knop vol" disabled={bezig || loopt} onClick={() => doe('stemopen', { punt: p.id })}>
                <Ic>🗳️</Ic> Stemmen
              </button>
              <button type="button" className="vk-knop" disabled={bezig || loopt || !av.zaal.stemmen} onClick={hand}>
                <Ic>✋</Ic> In de zaal geteld
              </button>
            </>
          )}
          {p.status === 'open' && (
            <>
              <button type="button" className="vk-knop vol" disabled={bezig || !p.gestemd} onClick={() => (p.gestemd >= av.zaal.stemmen || confirm(`Nog niet iedereen stemde (${p.gestemd} van ${av.zaal.stemmen}). Toch sluiten?`)) && doe('stemdicht', { punt: p.id })}>
                Sluiten ({p.gestemd}/{av.zaal.stemmen})
              </button>
              <button type="button" className="vk-knop" disabled={bezig} onClick={hand}>
                <Ic>✋</Ic> In de zaal geteld
              </button>
            </>
          )}
          {p.status === 'dicht' && p.soort === 'gewoon' && u?.quorum && u.aangenomen == null && (
            <>
              <button type="button" className="vk-knop vol" disabled={bezig} onClick={() => doe('voorzitter', { punt: p.id, keuze: 'voor' })}>
                Voorzitter: voor
              </button>
              <button type="button" className="vk-knop rood" disabled={bezig} onClick={() => doe('voorzitter', { punt: p.id, keuze: 'tegen' })}>
                Voorzitter: tegen
              </button>
            </>
          )}
          {p.status === 'dicht' && p.soort !== 'info' && (
            <button type="button" className="vk-knop klein" disabled={bezig || loopt} onClick={() => (u?.herstemming.length || confirm('De uitslag wissen en opnieuw stemmen?')) && doe('opnieuw', { punt: p.id })}>
              <Ic>{u?.herstemming.length ? '🔁 Herstemming' : 'Opnieuw stemmen'}</Ic>
            </button>
          )}
        </div>
      )}
      {!av.fed && p.status === 'open' && (
        <div className="vk-balk">
          <i style={{ width: `${(100 * p.gestemd) / Math.max(1, av.zaal.stemmen)}%` }} />
        </div>
      )}
    </li>
  )
}

function Leden({ av, naam, bezig, loopt, doe }: { av: AvBeeld; naam: (k: string | null) => string; bezig: boolean; loopt: boolean; doe: Doe }) {
  const [nieuw, setNieuw] = useState('')
  const [mail, setMail] = useState('')
  const voor = av.status === 'voorbereiding'
  const deur = av.fed && av.status === 'bezig'
  return (
    <>
      <h2 className="vk-titel">
        <Ic>👥</Ic> Werkende leden <b>{av.leden.length}</b>
      </h2>
      <ul className="vk-lijst">
        {av.leden.map((l) => {
          const er = l.aanwezig || telt(av, l.k)
          const sub = l.volmachtAan ? `✍️ volmacht aan ${naam(l.volmachtAan)}` : l.volmachtVan ? `✍️ stemt ook voor ${naam(l.volmachtVan)}` : av.status === 'opgeroepen' && l.komt ? (l.komt === 'nee' ? 'komt niet' : 'komt') : voor && av.fed && !l.club && !l.u ? 'geen account' : ''
          const inhoud = (
            <>
              {av.status !== 'voorbereiding' && <i aria-hidden><Ic>{av.status === 'opgeroepen' ? (l.komt === 'nee' ? '✕' : l.komt ? '✓' : '') : l.aanwezig ? <Check size={20} /> : l.volmachtAan && er ? '✍️' : ''}</Ic></i>}
              <span>
                {l.n}
                {sub && <small>{sub}</small>}
              </span>
            </>
          )
          return (
            <li key={l.k}>
              {deur ? (
                <button type="button" className={`av-lid${er ? ' er' : ''}`} aria-pressed={l.aanwezig} disabled={bezig || loopt} onClick={() => doe('aanwezig', { lid: l.k, aan: !l.aanwezig })}>
                  {inhoud}
                </button>
              ) : (
                <div className={`av-lid${er ? ' er' : ''}`}>
                  {inhoud}
                  {voor && av.fed && (
                    <button type="button" className="vk-knop klein" aria-label={`${l.n} weghalen`} disabled={bezig} onClick={() => doe('lidweg', { lid: l.k })}>
                      <Trash2 size={17} aria-hidden />
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {voor && av.fed && (
        <form
          className="vk-kaart"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!(await doe('lid', { naam: nieuw, mail }))) return
            setNieuw('')
            setMail('')
          }}
        >
          <div className="vk-twee">
            <label className="vk-veld">
              Naam
              <input value={nieuw} onChange={(e) => setNieuw(e.target.value)} maxLength={80} />
            </label>
            <label className="vk-veld">
              E-mail van het account
              <input type="email" value={mail} onChange={(e) => setMail(e.target.value)} maxLength={120} />
            </label>
          </div>
          <button type="submit" className="vk-knop" disabled={bezig || nieuw.trim().length < 3}>
            <Plus size={20} aria-hidden /> Lid
          </button>
        </form>
      )}
    </>
  )
}

/** Mandaten die aflopen: met één tik als verkiezing op de agenda. */
function Verkiezingen({ av, mandaten, organen, bezig, doe }: { av: AvBeeld; mandaten: Mandaat[]; organen: Orgaan[]; bezig: boolean; doe: Doe }) {
  const per = organen.map((o) => ({ ...o, wie: mandaten.filter((m) => m.code === o.code) })).filter((o) => o.wie.length && !av.punten.some((p) => p.orgaan === o.code))
  if (!per.length) return null
  return (
    <>
      <h2 className="vk-titel"><Ic>⏳</Ic> Mandaten lopen af</h2>
      <ul className="vk-lijst">
        {per.map((o) => (
          <li key={o.code}>
            <button type="button" className="vk-rij" disabled={bezig} onClick={() => doe('punt', { inhoud: { t: `Verkiezing ${o.kort}`, soort: 'personen', orgaan: o.code, plaatsen: o.wie.length, kandidaten: o.wie.map((w) => ({ n: w.n })) } })}>
              <span className="wie">
                {o.kort}
                <small>{o.wie.map((w) => w.n).join(', ')}</small>
              </span>
              <Plus size={20} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function PuntBlad({ p, tekst, voorbereiding, organen, bezig, melding, dicht, bewaar }: { p: PuntBeeld | null; tekst?: string; voorbereiding: boolean; organen: Orgaan[]; bezig: boolean; melding: React.ReactNode; dicht: () => void; bewaar: (v: Record<string, unknown>) => void }) {
  const [t, setT] = useState(p?.t ?? tekst ?? '')
  const [soort, setSoort] = useState<PuntSoort>(p?.soort ?? 'gewoon')
  const [uitleg, setUitleg] = useState(p?.uitleg ?? '')
  const [namen, setNamen] = useState(p?.kandidaten.map((k) => k.n).join('\n') ?? '')
  const [plaatsen, setPlaatsen] = useState(p?.plaatsen ?? 1)
  const [orgaan, setOrgaan] = useState(p?.orgaan ?? '')
  return (
    <Blad titel={p ? 'Punt aanpassen' : voorbereiding ? 'Nieuw punt' : 'Punt buiten de agenda'} onDicht={dicht}>
      <label className="vk-veld">
        Punt
        <input value={t} onChange={(e) => setT(e.target.value)} maxLength={160} autoFocus={!p} />
      </label>
      <div className="av-soorten">
        {PUNT_SOORTEN.filter((s) => voorbereiding || s === 'info' || s === 'gewoon').map((s) => (
          <button key={s} type="button" aria-pressed={soort === s} onClick={() => setSoort(s)}>
            <span aria-hidden><Ic>{PUNT_LABEL[s].i}</Ic></span>
            {PUNT_LABEL[s].t}
          </button>
        ))}
      </div>
      {soort === 'personen' && (
        <>
          <label className="vk-veld">
            Kandidaten, één per regel
            <textarea rows={4} value={namen} onChange={(e) => setNamen(e.target.value)} />
          </label>
          <div className="vk-twee">
            <label className="vk-veld">
              Plaatsen
              <input type="number" inputMode="numeric" min={1} max={30} value={plaatsen} onChange={(e) => setPlaatsen(Number(e.target.value))} />
            </label>
            <label className="vk-veld">
              Comité
              <select value={orgaan} onChange={(e) => setOrgaan(e.target.value)}>
                <option value="">Geen</option>
                {organen.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.kort}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      <label className="vk-veld">
        Uitleg (mag leeg)
        <textarea rows={3} value={uitleg} onChange={(e) => setUitleg(e.target.value)} maxLength={4000} />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || t.trim().length < 3} onClick={() => bewaar({ t, soort, uitleg, plaatsen, orgaan, kandidaten: namen.split('\n').map((n) => ({ n: n.trim() })).filter((k) => k.n) })}>
        Bewaren
      </button>
    </Blad>
  )
}

function Hand({ p, stemmen, bezig, melding, dicht, bewaar }: { p: PuntBeeld; stemmen: number; bezig: boolean; melding: React.ReactNode; dicht: () => void; bewaar: (v: Record<string, number>) => void }) {
  const velden = p.soort === 'personen' ? [['bulletins', 'Stembrieven'], ['blanco', 'Blanco'], ['tegen', 'Niemand van hen'], ...p.kandidaten.map((k) => [k.id, k.n])] : [['voor', '👍 Voor'], ['tegen', '👎 Tegen'], ['onthouding', '✋ Onthouding']]
  const [v, setV] = useState<Record<string, string>>({})
  return (
    <Blad titel={p.t} ploeg={`${stemmen} stemmen in de zaal`} onDicht={dicht}>
      <div className="av-tel">
        {velden.map(([k, t]) => (
          <label key={k}>
            <span>{t}</span>
            <input inputMode="numeric" value={v[k!] ?? ''} placeholder="0" onChange={(e) => setV({ ...v, [k!]: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
          </label>
        ))}
      </div>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || !Object.values(v).some(Number)} onClick={() => bewaar(Object.fromEntries(velden.map(([k]) => [k!, Number(v[k!] ?? 0)])))}>
        Uitslag vastleggen
      </button>
    </Blad>
  )
}

function Voorstel({ bezig, melding, dicht, stuur }: { bezig: boolean; melding: React.ReactNode; dicht: () => void; stuur: (t: string) => void }) {
  const [t, setT] = useState('')
  return (
    <Blad titel="Punt voorstellen" onDicht={dicht}>
      <label className="vk-veld">
        Waarover?
        <textarea rows={3} value={t} onChange={(e) => setT(e.target.value)} maxLength={300} autoFocus />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || t.trim().length < 5} onClick={() => stuur(t)}>
        Versturen
      </button>
    </Blad>
  )
}

function Boetes({ namen, bezig, melding, dicht, stuur }: { namen: string[]; bezig: boolean; melding: React.ReactNode; dicht: () => void; stuur: (b: string) => void }) {
  const [b, setB] = useState('')
  return (
    <Blad titel="Afwezige clubs" ploeg={`${namen.length}`} onDicht={dicht}>
      <ul className="av-namen">
        {namen.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <label className="vk-veld">
        Bedrag per club in euro
        <input inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || !(Number(b.replace(',', '.')) > 0) || !namen.length} onClick={() => stuur(b)}>
        {namen.length} boetes opleggen
      </button>
    </Blad>
  )
}
