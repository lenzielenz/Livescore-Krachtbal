'use client'

import { CalendarPlus, Check, FileText, Gavel, Megaphone, MessageSquare, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { dateStrBE, formatDateBE, formatDateTimeBE } from '@/lib/datetime'
import { besluitTekst, INSTANTIE_LABEL, type Sanctie, type Schorsing, type Uitkomst, UITKOMST_LABEL, UITNODIGEN_WERKDAGEN } from '@/lib/tucht'
import type { ZaakBeeld } from '@/lib/tucht-server'
import { werkdagenNa } from '@/lib/werkdagen'
import '@/components/vlak.css'
import '@/components/tucht.css'

const SANCTIE: { k: Sanctie; i: string; t: string }[] = [
  { k: 'geen', i: '✅', t: 'Geen' },
  { k: 'verwittiging', i: '☝️', t: 'Verwittiging' },
  { k: 'blaam', i: '📄', t: 'Blaam' },
  { k: 'boete', i: '💶', t: 'Boete' },
  { k: 'schorsing', i: '⛔', t: 'Schorsing' },
  { k: 'uitsluiting', i: '🚫', t: 'Uit de federatie' },
]
const dagenTot = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000))

/** Eén tuchtzaak, voor de federatie en voor de betrokkene: dezelfde feiten, andere knoppen (lib/tucht-server.ts). */
export function TuchtZaak({ begin }: { begin: ZaakBeeld }) {
  const [z, setZ] = useState(begin)
  const [blad, setBlad] = useState<'uitnodigen' | 'beslissen' | 'verweer' | 'beroep' | null>(null)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const r = z.rondes.at(-1)!
  const fed = z.rol === 'fed'
  const zit = r.zittingen.at(-1)

  const doe = async (actie: string, v: Record<string, unknown> = {}) => {
    setBezig(true)
    setFout('')
    try {
      const res = await fetch('/api/tucht', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, actie, id: z.id }) })
      const j = (await res.json().catch(() => ({}))) as { zaak?: ZaakBeeld; error?: string }
      if (!res.ok || !j.zaak) throw new Error(j.error || 'Dat lukte niet.')
      setZ(j.zaak)
      setBlad(null)
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(false)
    }
  }
  const dicht = () => (setBlad(null), setFout(''))
  const melding = fout && (
    <p className="vk-meld fout" role="alert">
      {fout}
    </p>
  )
  const besluit = r.besluit

  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>
          {z.naam}
          <small>{z.club}</small>
        </h1>
        {fed && z.spelerId && (
          <Link className="vk-chip" href={`/beheer/leden/${z.spelerId}`}>
            Dossier
          </Link>
        )}
      </header>

      {z.geldig ? (
        <div className={`tz-geldig${/geschorst|uitsluiting/i.test(z.geldig) ? '' : ' licht'}`}>
          <strong>
            {z.geldig}
            {z.mist.length > 0 && <small>Mist deze speeldagen</small>}
          </strong>
          {z.mist.length > 0 && (
            <span className="tz-mist">
              {z.mist.map((d) => (
                <span key={d}>
                  <b>{Number(d.slice(8))}</b>
                  {formatDateBE(d, { month: 'short' })}
                </span>
              ))}
            </span>
          )}
        </div>
      ) : z.opgeschort ? (
        <div className="tz-geldig rust">
          <strong>
            Opgeschort door het beroep
            <small>Mag intussen spelen</small>
          </strong>
        </div>
      ) : r.tussentijds ? (
        <div className="tz-geldig">
          <strong>Geschorst tot verschijnen</strong>
        </div>
      ) : besluit ? (
        <div className="tz-geldig vrij">
          <strong>{besluitTekst(besluit)}</strong>
        </div>
      ) : null}
      {!blad && melding}

      <div className="tz-kol">
        <div className="rechts vk">
          {fed ? (
            <FedStap z={z} bezig={bezig} doe={doe} open={setBlad} />
          ) : (
            <>
              {zit && zit.verschenen == null && !besluit && (
                <div className="tz-stap">
                  <b>
                    <Ic>📅</Ic> {formatDateTimeBE(zit.op)}
                    <small>
                      {INSTANTIE_LABEL[r.instantie]} · {zit.plaats}
                      {z.minderjarig ? ' · Een ouder of iemand van de club moet mee' : ''}
                    </small>
                  </b>
                </div>
              )}
              {!besluit && (
                <button type="button" className="vk-knop vol groot" onClick={() => setBlad('verweer')}>
                  <MessageSquare size={20} aria-hidden /> {z.verweer.length ? 'Nog iets toevoegen' : 'Doe je verhaal'}
                </button>
              )}
              {z.beroepTot && (
                <div className="tz-stap">
                  <b>
                    Niet akkoord?
                    <small>
                      Nog {dagenTot(z.beroepTot)} dagen, tot en met {formatDateBE(z.beroepTot)}
                    </small>
                  </b>
                  <button type="button" className="vk-knop" onClick={() => setBlad('beroep')}>
                    <Megaphone size={20} aria-hidden /> {r.instantie === 'beroep' ? 'Naar cassatie' : 'In beroep gaan'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        <Verloop z={z} />
      </div>

      {blad === 'uitnodigen' && <Uitnodigen z={z} bezig={bezig} doe={doe} dicht={dicht} melding={melding} />}
      {blad === 'beslissen' && <Beslissen z={z} bezig={bezig} doe={doe} dicht={dicht} melding={melding} />}
      {(blad === 'verweer' || blad === 'beroep') && <Schrijven soort={blad} z={z} bezig={bezig} doe={doe} dicht={dicht} melding={melding} />}
    </div>
  )
}

type Doe = (actie: string, v?: Record<string, unknown>) => void
type BladP = { z: ZaakBeeld; bezig: boolean; doe: Doe; dicht: () => void; melding: React.ReactNode }

function FedStap({ z, bezig, doe, open }: { z: ZaakBeeld; bezig: boolean; doe: Doe; open: (b: 'uitnodigen' | 'beslissen') => void }) {
  const r = z.rondes.at(-1)!
  const zit = r.zittingen.at(-1)
  const geweest = zit ? new Date(zit.op).getTime() <= Date.now() : false
  if (z.fase === 'klaar' || z.fase === 'termijn') {
    return (
      <div className="tz-stap">
        <b>
          {z.fase === 'termijn' ? 'Beroep kan nog' : z.status === 'gesloten' ? 'Zaak gesloten' : 'Beslissing is definitief'}
          {z.beroepTot && <small>Tot en met {formatDateBE(z.beroepTot)}</small>}
        </b>
      </div>
    )
  }
  return (
    <>
      <div className="tz-stap">
        {z.fase === 'uitnodigen' && (
          <>
            <b>
              {zit?.verschenen === 'nee' ? 'Niet verschenen, geen reden' : zit ? 'Zitting uitgesteld' : 'Uitnodigen'}
              <small>
                {INSTANTIE_LABEL[r.instantie]} · behandelen voor {formatDateBE(z.tegen)}
              </small>
            </b>
            <button type="button" className="vk-knop vol groot" onClick={() => open('uitnodigen')}>
              <CalendarPlus size={20} aria-hidden /> {zit ? 'Nieuwe zitting' : 'Zitting plannen'}
            </button>
            {zit?.verschenen === 'nee' && (
              <button type="button" className="vk-knop rood" disabled={bezig} onClick={() => doe('tussentijds', { aan: !r.tussentijds })}>
                <Ic>{r.tussentijds ? 'Schorsing tot verschijnen opheffen' : '⛔ Schorsen tot verschijnen'}</Ic>
              </button>
            )}
          </>
        )}
        {z.fase === 'zitting' && zit && (
          <>
            <b>
              <Ic>📅</Ic> {formatDateTimeBE(zit.op)}
              <small>
                {zit.plaats}
                {z.minderjarig ? ' · minderjarig: met een volwassene' : ''}
              </small>
            </b>
            {geweest ? (
              <>
                <b>Kwam {z.naam.split(' ')[0]}?</b>
                <div className="vk-knoppen">
                  <button type="button" className="vk-knop vol" disabled={bezig} onClick={() => doe('verschenen', { antwoord: 'ja' })}>
                    <Check size={20} aria-hidden /> Ja
                  </button>
                  <button type="button" className="vk-knop" disabled={bezig} onClick={() => doe('verschenen', { antwoord: 'gewettigd' })}>
                    Nee, met reden
                  </button>
                  <button type="button" className="vk-knop rood" disabled={bezig} onClick={() => doe('verschenen', { antwoord: 'nee' })}>
                    <X size={20} aria-hidden /> Nee
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="vk-knop" onClick={() => open('uitnodigen')}>
                Ander moment
              </button>
            )}
          </>
        )}
        {z.fase === 'beslissen' && (
          <>
            <b>
              Beslissen
              <small>{INSTANTIE_LABEL[r.instantie]}</small>
            </b>
            <button type="button" className="vk-knop vol groot" disabled={z.betrokken} onClick={() => open('beslissen')}>
              <Gavel size={20} aria-hidden /> Beslissing
            </button>
          </>
        )}
        {z.betrokken && <p className="vk-meld">Je club is betrokken: een collega beslist.</p>}
      </div>
      {r.instantie !== 'comite' && (
        <label className="vk-rij los cw-akkoord">
          <input type="checkbox" checked={Boolean(r.waarborg)} disabled={bezig} onChange={(e) => doe('waarborg', { aan: e.target.checked })} style={{ width: 26, height: 26, accentColor: '#2fd18b' }} />
          <span className="wie">Waarborg betaald</span>
        </label>
      )}
      {z.fase !== 'beslissen' && !z.betrokken && (
        <button type="button" className="vk-knop klein" onClick={() => open('beslissen')}>
          Zonder gevolg afsluiten
        </button>
      )}
    </>
  )
}

function Verloop({ z }: { z: ZaakBeeld }) {
  const items: { op: string; i: string; kop: string; sub?: string; tekst?: string; pdf?: string }[] = [
    { op: z.ontvangen, i: '🟥', kop: 'Feiten', tekst: z.feiten },
    ...z.verweer.map((v) => ({ op: v.op, i: '💬', kop: v.door, tekst: v.tekst })),
    ...z.rondes.flatMap((r, n) => [
      ...(n > 0 ? [{ op: r.start, i: '📣', kop: r.door ? `${r.door} ${r.instantie === 'cassatie' ? 'gaat in cassatie' : 'gaat in beroep'}` : 'Opnieuw naar het comité', tekst: r.reden }] : []),
      ...r.zittingen.map((s, k) => ({
        op: s.uitgenodigd,
        i: '📅',
        kop: `Uitgenodigd voor ${formatDateTimeBE(s.op)}`,
        sub: [s.plaats, s.verschenen === 'ja' ? 'gehoord' : s.verschenen === 'nee' ? 'niet verschenen' : s.verschenen === 'gewettigd' ? 'afwezig met reden' : ''].filter(Boolean).join(' · '),
        pdf: k === r.zittingen.length - 1 ? `/api/tucht/${z.id}/pdf?ronde=${n}&soort=uitnodiging` : undefined,
      })),
      ...(r.besluit ? [{ op: r.besluit.op, i: '⚖️', kop: besluitTekst(r.besluit), sub: INSTANTIE_LABEL[r.instantie], tekst: r.besluit.motivering, pdf: `/api/tucht/${z.id}/pdf?ronde=${n}&soort=beslissing` }] : []),
    ]),
  ].sort((a, b) => a.op.localeCompare(b.op))
  return (
    <ol className="tz-lijn">
      {items.map((x, i) => (
        <li key={i}>
          <span className="bol" aria-hidden>
            <Ic>{x.i}</Ic>
          </span>
          <div className="tekst">
            <b>{x.kop}</b>
            <small>
              {formatDateBE(x.op)}
              {x.sub ? ` · ${x.sub}` : ''}
            </small>
            {x.tekst && <p>{x.tekst}</p>}
            {x.pdf && (
              <a className="vk-knop klein" href={x.pdf} target="_blank" rel="noreferrer">
                <FileText size={17} aria-hidden /> PDF
              </a>
            )}
          </div>
        </li>
      ))}
      {z.match && (
        <li>
          <span className="bol" aria-hidden>
            <Ic>🏐</Ic>
          </span>
          <div className="tekst">
            <Link className="vk-knop klein" style={{ marginTop: 0 }} href={`/match/${z.match.id}`}>
              Naar de wedstrijd
            </Link>
          </div>
        </li>
      )}
    </ol>
  )
}

function Uitnodigen({ z, bezig, doe, dicht, melding }: BladP) {
  // De eerste avond die mag: de werkdag na de wettelijke termijn, om 19.30 uur.
  const [op, setOp] = useState(() => `${dateStrBE(werkdagenNa(new Date(), UITNODIGEN_WERKDAGEN + 1))}T19:30`)
  const [plaats, setPlaats] = useState('')
  return (
    <Blad titel="Zitting plannen" ploeg={`Minstens ${UITNODIGEN_WERKDAGEN} werkdagen vooraf`} onDicht={dicht}>
      <label className="vk-veld">
        Wanneer
        <input type="datetime-local" value={op} onChange={(e) => setOp(e.target.value)} />
      </label>
      <label className="vk-veld">
        Waar
        <input value={plaats} onChange={(e) => setPlaats(e.target.value)} placeholder="Adres of videogesprek" maxLength={160} />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || !op || plaats.trim().length < 3} onClick={() => doe('uitnodigen', { op: new Date(op).toISOString(), plaats })}>
        <CalendarPlus size={20} aria-hidden /> {z.naam.split(' ')[0]} en de club uitnodigen
      </button>
    </Blad>
  )
}

function Schrijven({ soort, bezig, doe, dicht, melding }: BladP & { soort: 'verweer' | 'beroep' }) {
  const [t, setT] = useState('')
  return (
    <Blad titel={soort === 'verweer' ? 'Wat is er gebeurd?' : 'Waarom ben je niet akkoord?'} onDicht={dicht}>
      <label className="vk-veld">
        {soort === 'verweer' ? 'Het comité leest dit' : 'Stort ook de waarborg aan de federatie'}
        <textarea rows={7} value={t} onChange={(e) => setT(e.target.value)} maxLength={6000} autoFocus />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || t.trim().length < 10} onClick={() => doe(soort, soort === 'verweer' ? { tekst: t } : { reden: t })}>
        Versturen
      </button>
    </Blad>
  )
}

function Beslissen({ z, bezig, doe, dicht, melding }: BladP) {
  const r = z.rondes.at(-1)!
  const hoger = r.instantie !== 'comite'
  const enkelZonder = z.fase !== 'beslissen'
  const [uitkomst, setUitkomst] = useState<Uitkomst | null>(null)
  const [sanctie, setSanctie] = useState<Sanctie | null>(enkelZonder ? 'geen' : null)
  const [duur, setDuur] = useState<Schorsing['soort']>('speeldagen')
  const [aantal, setAantal] = useState(1)
  const [tot, setTot] = useState('')
  const [vw, setVw] = useState('')
  const [bedrag, setBedrag] = useState('')
  const [motivering, setMotivering] = useState('')
  const vraagSanctie = !enkelZonder && (!hoger || uitkomst === 'verzwaard' || uitkomst === 'verminderd')
  const klaar = motivering.trim().length >= 10 && (enkelZonder || (hoger ? uitkomst != null && (!vraagSanctie || sanctie != null) : sanctie != null)) && (sanctie !== 'boete' || Number(bedrag.replace(',', '.')) > 0) && (sanctie !== 'schorsing' || duur !== 'datum' || Boolean(tot))
  const stuur = () =>
    doe('beslissen', {
      ...(hoger ? { uitkomst: enkelZonder ? 'vernietigd' : uitkomst } : {}),
      ...(sanctie ? { sanctie } : {}),
      ...(sanctie === 'boete' ? { bedrag: Number(bedrag.replace(',', '.')) } : {}),
      ...(sanctie === 'schorsing' ? { schorsing: { soort: duur, ...(duur === 'speeldagen' ? { aantal } : {}), ...(duur === 'datum' ? { tot } : {}), ...(vw.trim() ? { voorwaardelijk: vw } : {}) } } : {}),
      motivering,
    })
  return (
    <Blad titel={enkelZonder ? 'Zonder gevolg' : 'Beslissing'} ploeg={`${z.naam} · ${INSTANTIE_LABEL[r.instantie]}`} onDicht={dicht}>
      {hoger && !enkelZonder && (
        <div className="vk-chips wrap">
          {(Object.entries(UITKOMST_LABEL) as [Uitkomst, string][])
            .filter(([k]) => k !== 'terug' || r.instantie === 'beroep')
            .map(([k, t]) => (
              <button key={k} type="button" className="vk-chip" aria-pressed={uitkomst === k} onClick={() => (setUitkomst(k), setSanctie(null))}>
                {t}
              </button>
            ))}
        </div>
      )}
      {vraagSanctie && (
        <div className="tz-sanctie">
          {SANCTIE.map((s) => (
            <button key={s.k} type="button" aria-pressed={sanctie === s.k} onClick={() => setSanctie(s.k)}>
              <span aria-hidden><Ic>{s.i}</Ic></span>
              {s.t}
            </button>
          ))}
        </div>
      )}
      {vraagSanctie && sanctie === 'boete' && (
        <label className="vk-veld">
          Bedrag in euro
          <input inputMode="decimal" value={bedrag} onChange={(e) => setBedrag(e.target.value)} />
        </label>
      )}
      {vraagSanctie && sanctie === 'schorsing' && (
        <>
          <div className="vk-chips wrap">
            {(
              [
                ['speeldagen', 'Speeldagen'],
                ['datum', 'Tot een datum'],
                ['verschijnen', 'Tot verschijnen'],
              ] as const
            ).map(([k, t]) => (
              <button key={k} type="button" className="vk-chip" aria-pressed={duur === k} onClick={() => setDuur(k)}>
                {t}
              </button>
            ))}
          </div>
          {duur === 'speeldagen' && (
            <div className="tz-teller">
              <button type="button" aria-label="Minder" disabled={aantal <= 1} onClick={() => setAantal(aantal - 1)}>
                −
              </button>
              <b>
                <span>{aantal}</span>
                {aantal === 1 ? 'speeldag' : 'speeldagen'}
              </b>
              <button type="button" aria-label="Meer" disabled={aantal >= 99} onClick={() => setAantal(aantal + 1)}>
                +
              </button>
            </div>
          )}
          {duur === 'datum' && (
            <label className="vk-veld">
              Tot en met
              <input type="date" value={tot} min={dateStrBE()} onChange={(e) => setTot(e.target.value)} />
            </label>
          )}
          {duur !== 'verschijnen' && (
            <label className="vk-veld">
              Voorwaardelijk erbij (mag leeg)
              <input value={vw} onChange={(e) => setVw(e.target.value)} placeholder="1 speeldag, proeftijd 1 jaar" maxLength={120} />
            </label>
          )}
        </>
      )}
      <label className="vk-veld">
        Motivering
        <textarea rows={4} value={motivering} onChange={(e) => setMotivering(e.target.value)} maxLength={6000} />
      </label>
      {melding}
      <button type="button" className="pb-knop vol" disabled={bezig || !klaar} onClick={stuur}>
        <Gavel size={20} aria-hidden /> Beslissen en verwittigen
      </button>
    </Blad>
  )
}
