'use client'

import { ArrowDown, ArrowUp, Flag, Minus, Scale, Trophy, Undo2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { formatDateTimeBE } from '@/lib/datetime'
import { reeksNaam } from '@/lib/reeksen'
import { isHoger, mogelijkeReeksen, type SlotRij, type SlotTest, type SlotVoorstel, TEST_VOORAF_DAGEN } from '@/lib/seizoen'
import type { SeizoenActie, SeizoenBeeld } from '@/lib/seizoen-server'

const GROEPEN = [
  { k: 'heren', t: 'Heren', is: (r: string) => /^(1NAH|2NAH|LH|RH.)$/.test(r) },
  { k: 'dames', t: 'Dames', is: (r: string) => /^(1NAD|LD|RD.)$/.test(r) },
  { k: 'beloften', t: 'Beloften', is: (r: string) => /B$/.test(r) && /^[12]NAH/.test(r) },
  { k: 'jeugd', t: 'Jeugd', is: (r: string) => /^U/.test(r) },
]
const TEST_LABEL: Record<SlotTest['soort'], string> = { kampioen: 'Samen bovenaan', daler: 'Samen onderaan', stijgingsduel: 'Stijgingsduel' }
/** Morgenvroeg niet: de clubs moeten het vijf dagen vooraf weten. Eerstvolgende zaterdag daarna, 15 uur. */
const voorstelDatum = () => {
  const d = new Date(Date.now() + (TEST_VOORAF_DAGEN + 1) * 86_400_000)
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T15:00`
}

export function SeizoenSlot({ begin }: { begin: SeizoenBeeld }) {
  const [b, setB] = useState(begin)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const [blad, setBlad] = useState<{ soort: 'ploeg'; reeks: string; id: number } | { soort: 'test'; reeks: string; test: SlotTest } | { soort: 'vast' } | null>(null)
  const [groep, setGroep] = useState(() => GROEPEN.find((g) => begin.reeksen.some((r) => g.is(r.reeks)))?.k ?? 'heren')
  const vast = Boolean(b.vastgelegdOp)
  const testen = b.reeksen.reduce((n, r) => n + r.testen.length, 0)
  const open = b.totaal - b.gespeeld
  const groepen = GROEPEN.filter((g) => b.reeksen.some((r) => g.is(r.reeks)))
  const huidig = groepen.find((g) => g.k === groep) ?? groepen[0]

  async function doe(a: SeizoenActie) {
    setBezig(true)
    setFout('')
    try {
      const res = await fetch('/api/federatie/seizoen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seizoen: b.seizoen, ...a }) })
      const j = (await res.json()) as { beeld?: SeizoenBeeld; error?: string }
      if (!res.ok || !j.beeld) throw new Error(j.error || 'Dat lukte niet.')
      setB(j.beeld)
      setBlad(null)
    } catch (e) {
      setFout((e as Error).message)
    } finally {
      setBezig(false)
    }
  }

  const label = `${b.seizoen.slice(0, 4)}–${b.seizoen.slice(7)}`
  const ploeg = blad?.soort === 'ploeg' ? b.reeksen.find((r) => r.reeks === blad.reeks)?.rijen.find((x) => x.teamId === blad.id) : null
  return (
    <div className="vk">
      <header className="vk-kop">
        <h1>Seizoen {label}</h1>
        {vast && (
          <Link className="vk-knop vol" href="/beheer/inschrijvingen">
            Inschrijvingen {b.volgend.slice(0, 4)}–{b.volgend.slice(7)}
          </Link>
        )}
      </header>

      <ol className="vk-stappen">
        <li className={open ? 'nu' : 'klaar'}>
          <b>
            {b.gespeeld}/{b.totaal}
          </b>
          gespeeld
        </li>
        <li className={testen ? 'nu' : open ? '' : 'klaar'}>
          <b>{testen}</b>
          {testen === 1 ? 'testmatch' : 'testmatchen'}
        </li>
        <li className={vast ? 'klaar' : !open && !testen ? 'nu' : ''}>
          <b>
            <Flag size={20} aria-hidden />
          </b>
          vastgelegd
        </li>
        <li className={b.doorgeschovenOp ? 'klaar' : vast ? 'nu' : ''}>
          <b>1 juli</b>
          nieuwe reeksen
        </li>
      </ol>
      <div className="vk-balk" aria-hidden>
        <i style={{ width: `${b.totaal ? (b.gespeeld / b.totaal) * 100 : 0}%` }} />
      </div>
      {fout && !blad && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}

      {!b.reeksen.length ? (
        <p className="vk-leeg">
          <span aria-hidden><Ic>🗓️</Ic></span>Nog geen wedstrijden dit seizoen
        </p>
      ) : (
        <>
          <div className="vk-chips">
            {groepen.map((g) => {
              const n = b.reeksen.filter((r) => g.is(r.reeks)).reduce((x, r) => x + r.testen.length, 0)
              return (
                <button key={g.k} type="button" className="vk-chip" aria-pressed={g.k === huidig?.k} onClick={() => setGroep(g.k)}>
                  {g.t}
                  {n > 0 && <i><Ic>⚖️</Ic> {n}</i>}
                </button>
              )
            })}
          </div>
          <div className="vk-grid">
            {b.reeksen
              .filter((r) => huidig?.is(r.reeks))
              .map((r) => (
                <Reeks key={r.reeks} r={r} b={b} vast={vast} onPloeg={(id) => setBlad({ soort: 'ploeg', reeks: r.reeks, id })} onTest={(test) => setBlad({ soort: 'test', reeks: r.reeks, test })} onTestWeg={(id) => doe({ actie: 'test-weg', id })} bezig={bezig} />
              ))}
          </div>
        </>
      )}

      {b.reeksen.length > 0 && (
        <div className="vk-knoppen sz-voet">
          {!vast && (
            <button type="button" className="vk-knop vol groot" disabled={bezig || open > 0 || testen > 0} onClick={() => setBlad({ soort: 'vast' })}>
              <Flag size={20} aria-hidden />
              {open > 0 ? `Nog ${open} te spelen` : testen > 0 ? 'Eerst de testwedstrijden' : 'Eindstand vastleggen'}
            </button>
          )}
          {vast && !b.doorgeschovenOp && (
            <button type="button" className="vk-knop groot" disabled={bezig} onClick={() => doe({ actie: 'doorschuiven' })}>
              Ploegen nu al doorschuiven
            </button>
          )}
          {vast && (
            <button type="button" className="vk-knop groot" disabled={bezig} onClick={() => doe({ actie: 'heropenen' })}>
              <Undo2 size={19} aria-hidden />
              Heropenen
            </button>
          )}
        </div>
      )}

      {blad?.soort === 'ploeg' && ploeg && <PloegBlad b={b} reeks={blad.reeks} p={ploeg} fout={fout} bezig={bezig} doe={doe} dicht={() => (setBlad(null), setFout(''))} />}
      {blad?.soort === 'test' && <TestBlad b={b} reeks={blad.reeks} test={blad.test} fout={fout} bezig={bezig} doe={doe} dicht={() => (setBlad(null), setFout(''))} />}
      {blad?.soort === 'vast' && (
        <Blad titel="Eindstand vastleggen" ploeg={label} kleur="#2fd18b" onDicht={() => (setBlad(null), setFout(''))}>
          <ul className="vk-lijst">
            <li className="vk-rij">
              <Trophy size={22} color="#f6c544" aria-hidden />
              <span className="wie">{b.reeksen.filter((r) => r.kampioen != null).length} kampioenen op de erelijst</span>
            </li>
            <li className="vk-rij">
              <ArrowUp size={22} color="#4fdc93" aria-hidden />
              <span className="wie">{b.reeksen.reduce((n, r) => n + r.stijgt.length, 0)} stijgers</span>
            </li>
            <li className="vk-rij">
              <ArrowDown size={22} color="#ff8d85" aria-hidden />
              <span className="wie">{b.reeksen.reduce((n, r) => n + r.daalt.length, 0)} dalers</span>
            </li>
          </ul>
          {fout && (
            <p className="vk-meld fout" role="alert">
              {fout}
            </p>
          )}
          <button type="button" className="pb-knop vol" disabled={bezig} onClick={() => doe({ actie: 'vastleggen' })}>
            Vastleggen en clubs verwittigen
          </button>
        </Blad>
      )}
    </div>
  )
}

function Reeks({ r, b, vast, bezig, onPloeg, onTest, onTestWeg }: { r: SlotVoorstel; b: SeizoenBeeld; vast: boolean; bezig: boolean; onPloeg: (id: number) => void; onTest: (t: SlotTest) => void; onTestWeg: (id: number) => void }) {
  const gepland = b.testen.filter((t) => t.reeks === r.reeks)
  return (
    <section className="vk-kaart">
      <header>
        <h2>
          {reeksNaam(r.reeks)}
          {r.open > 0 && <small>nog {r.open} te spelen</small>}
        </h2>
        {r.kampioen != null && !r.open && <Trophy size={22} color="#f6c544" aria-label={`Kampioen: ${b.namen[r.kampioen]}`} />}
      </header>
      {r.testen.map((t) => {
        const al = gepland.filter((g) => !g.klaar && t.ploegen.includes(g.thuis) && t.ploegen.includes(g.uit))
        return (
          <div key={t.soort} className="sz-test">
            <Scale size={20} aria-hidden />
            <span>
              <b>{TEST_LABEL[t.soort]}</b>
              {t.ploegen.map((p) => b.namen[p]).join(' – ')}
              {al.map((g) => (
                <small key={g.id}>
                  {formatDateTimeBE(g.datum)}
                  {g.plaats ? `, ${g.plaats}` : ''}
                </small>
              ))}
            </span>
            {al.length && t.ploegen.length === 2 ? (
              <button type="button" className="vk-knop klein" disabled={bezig} onClick={() => onTestWeg(al[0]!.id)}>
                Schrappen
              </button>
            ) : (
              <button type="button" className="vk-knop klein vol" disabled={bezig || vast || r.open > 0} onClick={() => onTest(t)}>
                Plannen
              </button>
            )}
          </div>
        )
      })}
      <ul className="vk-lijst sz-stand">
        {r.rijen.map((x) => {
          const op = x.naar !== r.reeks
          const omhoog = op && isHoger(x.naar, r.reeks)
          return (
            <li key={x.teamId}>
              <button type="button" className={`vk-rij${r.kampioen === x.teamId && !r.open ? ' goud' : ''}`} disabled={vast} onClick={() => onPloeg(x.teamId)}>
                <span className="nr">{x.plaats}</span>
                <span className="wie">
                  {x.naam}
                  {x.reden && !op && <small>{x.reden}</small>}
                </span>
                {op && (
                  <span className={`vk-pil ${omhoog ? 'groen' : 'rood'}${r.open ? ' sz-voorlopig' : ''}`} title={x.reden ?? undefined}>
                    {omhoog ? <ArrowUp size={14} aria-label="Stijgt" /> : <ArrowDown size={14} aria-label="Daalt" />}
                    {x.naar}
                  </span>
                )}
                <span className="sz-ptn">{x.punten}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type BladProps = { b: SeizoenBeeld; reeks: string; fout: string; bezig: boolean; doe: (a: SeizoenActie) => void; dicht: () => void }

function PloegBlad({ b, reeks, p, fout, bezig, doe, dicht }: BladProps & { p: SlotRij }) {
  const r = b.reeksen.find((x) => x.reeks === reeks)!
  const reeksen = mogelijkeReeksen(reeks)
  const mochtStijgen = p.weigert || (r.kampioen === p.teamId && isHoger(p.naar, reeks))
  return (
    <Blad titel={p.naam} ploeg={`${p.plaats}e in ${reeksNaam(reeks)}`} onDicht={dicht}>
      {reeksen.length > 1 && (
        <>
          <p className="pb-kop">Volgend seizoen</p>
          <div className="vk-chips wrap">
            {reeksen.map((x) => (
              <button key={x} type="button" className="vk-chip" aria-pressed={p.naar === x} disabled={bezig} onClick={() => doe({ actie: 'naar', ploeg: p.teamId, reeks: x })}>
                {isHoger(x, reeks) ? <ArrowUp size={16} color="#4fdc93" aria-hidden /> : isHoger(reeks, x) ? <ArrowDown size={16} color="#ff8d85" aria-hidden /> : <Minus size={16} aria-hidden />}
                {reeksNaam(x)}
              </button>
            ))}
          </div>
        </>
      )}
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <div className="pb-voet sz-kol">
        {r.kampioen !== p.teamId && (
          <button type="button" className="pb-knop" disabled={bezig} onClick={() => doe({ actie: 'kampioen', reeks, ploeg: p.teamId })}>
            <Trophy size={19} aria-hidden /> Kampioen
          </button>
        )}
        {mochtStijgen && (
          <button type="button" className="pb-knop" disabled={bezig} onClick={() => doe({ actie: 'weigert', ploeg: p.teamId, aan: !p.weigert })}>
            {p.weigert ? 'Stijgt toch' : 'Weigert te stijgen (−6)'}
          </button>
        )}
        {p.hand && (
          <button type="button" className="pb-knop" disabled={bezig} onClick={() => doe({ actie: 'naar', ploeg: p.teamId, reeks: null })}>
            <Undo2 size={19} aria-hidden /> Voorstel terugzetten
          </button>
        )}
      </div>
    </Blad>
  )
}

function TestBlad({ b, reeks, test, fout, bezig, doe, dicht }: BladProps & { test: SlotTest }) {
  const paren = useMemo(() => test.ploegen.flatMap((x, i) => test.ploegen.slice(i + 1).map((y) => [x, y] as const)).filter(([x, y]) => !b.testen.some((t) => t.reeks === reeks && [t.thuis, t.uit].includes(x) && [t.thuis, t.uit].includes(y))), [b, reeks, test])
  const [paar, setPaar] = useState(0)
  const [datum, setDatum] = useState(voorstelDatum)
  const [plaats, setPlaats] = useState('')
  const nu = paren[paar] ?? paren[0]
  return (
    <Blad titel={TEST_LABEL[test.soort]} ploeg={reeksNaam(reeks)} onDicht={dicht}>
      <div className="vk-chips wrap">
        {paren.map(([x, y], i) => (
          <button key={`${x}-${y}`} type="button" className="vk-chip" aria-pressed={i === paar} onClick={() => setPaar(i)}>
            {b.namen[x]} – {b.namen[y]}
          </button>
        ))}
      </div>
      <label className="vk-veld">
        Wanneer
        <input type="datetime-local" value={datum} onChange={(e) => setDatum(e.target.value)} />
      </label>
      <label className="vk-veld">
        Neutraal terrein
        <input value={plaats} onChange={(e) => setPlaats(e.target.value)} placeholder="Club of gemeente" maxLength={120} />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <button type="button" className="pb-knop vol" disabled={bezig || !nu || !datum} onClick={() => nu && doe({ actie: 'test', reeks, thuis: nu[0], uit: nu[1], datum: new Date(datum).toISOString(), plaats })}>
        Plannen en verwittigen
      </button>
      {test.soort === 'kampioen' && (
        <>
          <p className="pb-kop">Of zelf de kampioen kiezen</p>
          <div className="vk-chips wrap">
            {test.ploegen.map((p) => (
              <button key={p} type="button" className="vk-chip" disabled={bezig} onClick={() => doe({ actie: 'kampioen', reeks, ploeg: p })}>
                <Ic>🏆</Ic> {b.namen[p]}
              </button>
            ))}
          </div>
        </>
      )}
    </Blad>
  )
}
