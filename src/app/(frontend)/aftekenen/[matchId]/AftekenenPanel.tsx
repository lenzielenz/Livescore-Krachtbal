'use client'

import { Check, ClipboardList, PenLine, Send, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { formatDateTimeBE } from '@/lib/datetime'
import type { Ondertekenaar } from '@/lib/wedstrijdblad-toegang'
import { type OfficialFunctie, officialFieldStatus } from '@/lib/officials-rules'
import type { Reeks } from '@/lib/reeksen'
import Ic from '@/components/Ic'
import { TekenBlad } from './TekenBlad'
import { type Gekozen, type KantSpelers, OfficialsBlad, SpeeldeBlad } from './VoorafBladen'

export type Who = Ondertekenaar

/** Wat er vóór het indienen nog moet: de verplichte officials, en na een wedstrijd op papier wie speelde. Null = niet nodig. */
export type Vooraf = {
  speelde: { kanten: KantSpelers[]; gekozen: Gekozen } | null
  officials: { velden: OfficialFunctie[]; namen: Record<string, string>; reeks: Reeks; ploegen: { home: string; away: string } } | null
}

export type SignatureData = {
  naam?: string | null
  handtekening?: string | null
  akkoord?: boolean | null
  tijdstip?: string | null
}

const ORDER: Who[] = ['kapiteinThuis', 'kapiteinUit', 'scheidsrechter']
const LABEL: Record<Who, string> = { kapiteinThuis: 'Kapitein thuis', kapiteinUit: 'Kapitein uit', scheidsrechter: 'Scheidsrechter' }

function formatTijdstip(value?: string | null): string | null {
  const d = new Date(value ?? NaN)
  return Number.isNaN(d.getTime()) ? null : formatDateTimeBE(d, { dateStyle: 'short', timeStyle: 'short' })
}

export function AftekenenPanel({
  matchId,
  initialStatus,
  afgelopen = true,
  signatures,
  uitslag,
  kleuren,
  defaultNames,
  nietNodig = [],
  mag = ORDER,
  vooraf = { speelde: null, officials: null },
  test = false,
}: {
  matchId: string
  initialStatus: string
  /** Pas na het eindsignaal (of een forfait) kan er afgetekend worden. */
  afgelopen?: boolean
  signatures?: Partial<Record<Who, SignatureData>>
  /** De uitslag waarvoor getekend wordt. */
  uitslag: { thuis: string; uit: string; stand: string }
  kleuren?: { thuis: string; uit: string }
  /** Vooraf gekende namen per ondertekenaar (kapiteins/SR uit de wedstrijd). */
  defaultNames?: Partial<Record<Who, string | undefined>>
  /** Wie niet hoeft te tekenen (afwezige ploeg bij forfait). */
  nietNodig?: Who[]
  /** Wie op dit toestel kan tekenen; de anderen doen het op hun eigen toestel of op dat van de scheidsrechter. */
  mag?: Who[]
  vooraf?: Vooraf
  /** Met testspelers (lib/testspelers.ts): er is geen wedstrijdblad en er gaat niets naar de federatie. */
  test?: boolean
}) {
  const router = useRouter()
  const [status, setStatus] = useState(initialStatus)
  const [msg, setMsg] = useState<{ ok: boolean; tekst: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Who | 'speelde' | 'officials' | null>(null)
  const [speelde, setSpeelde] = useState(vooraf.speelde && { gekozen: vooraf.speelde.gekozen, klaar: false })
  const [officials, setOfficials] = useState(vooraf.officials?.namen ?? {})
  const nodig = ORDER.filter((w) => !nietNodig.includes(w))
  const [getekend, setGetekend] = useState<Partial<Record<Who, SignatureData>>>(() =>
    Object.fromEntries(ORDER.filter((w) => signatures?.[w]?.akkoord).map((w) => [w, signatures?.[w]])),
  )
  const volgende = nodig.find((w) => !getekend[w]) ?? null
  const hier = nodig.filter((w) => mag.includes(w))
  const hierVolgende = hier.find((w) => !getekend[w]) ?? null
  const ingediend = status === 'ingediend'
  // De scheidsrechter doet alles op dit scherm; wie enkel voor zijn ploeg tekent, ziet wat er nog openstaat.
  const leidt = mag.includes('scheidsrechter')
  const teGaan = vooraf.officials?.velden.filter((k) => officialFieldStatus(k, officials) !== 'ok').length ?? 0
  const stappen = [
    ...(speelde ? [{ key: 'speelde' as const, titel: 'Wie speelde?', klaar: speelde.klaar, info: speelde.klaar ? `${speelde.gekozen.home.length} + ${speelde.gekozen.away.length} spelers` : 'Duid aan', icoon: <Users size={19} /> }] : []),
    ...(vooraf.officials ? [{ key: 'officials' as const, titel: 'Officials', klaar: teGaan === 0, info: teGaan ? `Nog ${teGaan} ${teGaan === 1 ? 'naam' : 'namen'}` : 'Volledig', icoon: <ClipboardList size={19} /> }] : []),
  ]
  const eerst = stappen.filter((s) => !s.klaar)
  const ploegVan = (w: Who) => (w === 'kapiteinThuis' ? uitslag.thuis : w === 'kapiteinUit' ? uitslag.uit : undefined)
  const kleurVan = (w: Who) => (w === 'kapiteinThuis' ? kleuren?.thuis : w === 'kapiteinUit' ? kleuren?.uit : undefined)

  /** Bewaar één handtekening en ga door naar de volgende; geeft de fout terug als het niet lukt. */
  const bewaar = async (w: Who, naam: string, handtekening: string): Promise<string | null> => {
    const r = await fetch(test ? `/api/match/${matchId}/action` : `/api/matchsheet/${matchId}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(test ? { action: 'testteken', who: w, naam, beeld: handtekening } : { who: w, naam, handtekening, akkoord: true }),
    }).catch(() => null)
    const j = ((await r?.json().catch(() => null)) ?? {}) as { error?: string; naam?: string; ingediend?: boolean; nogTeDoen?: string | null }
    if (!r?.ok) return j.error ?? 'Geen verbinding. Probeer opnieuw.'
    const nieuw = { ...getekend, [w]: { naam: j.naam || naam, handtekening, akkoord: true, tijdstip: new Date().toISOString() } }
    setGetekend(nieuw)
    setOpen(hier.find((x) => !nieuw[x]) ?? null)
    // De laatste handtekening dient automatisch in (sign-route): het blad is dan bij de federatie en beide clubs.
    if (j.ingediend) {
      setStatus('ingediend')
      router.refresh()
    } else if (j.nogTeDoen && !eerst.length) setMsg({ ok: false, tekst: `Nog niet ingediend: ${j.nogTeDoen}` })
    return null
  }

  const submit = async () => {
    setBusy(true)
    setMsg(null)
    const res = await fetch(`/api/matchsheet/${matchId}/submit`, { method: 'POST' }).catch(() => null)
    const json = ((await res?.json().catch(() => null)) ?? {}) as { ok?: boolean; status?: string; error?: string }
    if (res?.ok && json.ok) {
      setStatus(json.status ?? 'ingediend')
      router.refresh()
    } else setMsg({ ok: false, tekst: json.error || (res ? 'Indienen mislukt.' : 'Geen verbinding. Probeer opnieuw.') })
    setBusy(false)
  }

  if (!afgelopen && !ingediend) return null
  return (
    <section className="aft-tekenen" aria-label="Aftekenen">
      {(ingediend || (test && !volgende)) && (
        <p className="aft-klaar">
          <Check size={26} aria-hidden />
          <span>
            {test ? 'Afgetekend' : 'Afgetekend en ingediend'}
            <small>{test ? 'Dit was een test: er is niets doorgestuurd.' : 'De federatie en beide clubs hebben het blad.'}</small>
          </span>
        </p>
      )}
      <ul className="aft-wie">
        {!ingediend &&
          stappen.map((s) => (
            <li key={s.key} className={s.klaar ? 'ja' : ''}>
              <button type="button" disabled={!leidt} onClick={() => setOpen(s.key)}>
                <i aria-hidden><Ic>{s.klaar ? <Check size={20} /> : s.icoon}</Ic></i>
                <span>
                  <b>{s.titel}</b>
                  <small>{s.info}</small>
                </span>
                {(leidt || !s.klaar) && <em>{!leidt ? 'Wacht' : s.klaar ? 'Wijzig' : 'Vul in'}</em>}
              </button>
            </li>
          ))}
        {nodig.map((w) => {
          const s = getekend[w]
          return (
            <li key={w} className={s ? 'ja' : ''}>
              <button type="button" disabled={Boolean(s) || ingediend || !mag.includes(w)} onClick={() => setOpen(w)}>
                <i aria-hidden style={s ? undefined : { background: kleurVan(w) }}>
                  {s ? <Check size={20} /> : <PenLine size={18} />}
                </i>
                <span>
                  <b>{LABEL[w]}</b>
                  <small>{[s?.naam || defaultNames?.[w], !s && ploegVan(w), s && formatTijdstip(s.tijdstip)].filter(Boolean).join(' · ')}</small>
                </span>
                {s?.handtekening ? <img src={s.handtekening} alt={`Handtekening ${LABEL[w]}`} /> : <em>{mag.includes(w) ? 'Teken' : 'Wacht'}</em>}
              </button>
            </li>
          )
        })}
      </ul>
      {leidt && eerst[0] && !ingediend && (
        <button type="button" className="aft-groot" onClick={() => setOpen(eerst[0].key)}>
          <Ic>{eerst[0].icoon}</Ic> {eerst[0].titel}
        </button>
      )}
      {hierVolgende && !(leidt && eerst.length) && !ingediend && (
        <button type="button" className="aft-groot" onClick={() => setOpen(hierVolgende)}>
          <PenLine size={22} aria-hidden /> {hier.length === 1 ? 'Teken' : hier.some((w) => getekend[w]) ? `Verder: ${LABEL[hierVolgende].toLowerCase()}` : 'Start met tekenen'}
        </button>
      )}
      {volgende && !hierVolgende && !ingediend && <p className="aft-wacht">De scheidsrechter laat tekenen op zijn toestel.</p>}
      {!volgende && !ingediend && !test && !eerst.length && leidt && (
        <button type="button" className="aft-groot" onClick={() => void submit()} disabled={busy}>
          <Send size={21} aria-hidden /> {busy ? 'Bezig…' : 'Dien in'}
        </button>
      )}
      {msg && (
        <p className={`aft-melding ${msg.ok ? 'ok' : 'fout'}`} role="status">
          {msg.tekst}
        </p>
      )}
      {open === 'speelde' && speelde && vooraf.speelde && (
        <SpeeldeBlad
          matchId={matchId}
          kanten={vooraf.speelde.kanten}
          begin={speelde.gekozen}
          onKlaar={(gekozen) => {
            setSpeelde({ gekozen, klaar: true })
            setMsg(null)
            setOpen(teGaan ? 'officials' : null)
          }}
          onDicht={() => setOpen(null)}
        />
      )}
      {open === 'officials' && vooraf.officials && (
        <OfficialsBlad
          matchId={matchId}
          reeks={vooraf.officials.reeks}
          ploegen={vooraf.officials.ploegen}
          velden={vooraf.officials.velden}
          begin={officials}
          onKlaar={(namen) => {
            setOfficials(namen)
            setMsg(null)
            setOpen(speelde && !speelde.klaar ? 'speelde' : null)
          }}
          onDicht={() => setOpen(null)}
        />
      )}
      {open && open !== 'speelde' && open !== 'officials' && !ingediend && (
        <TekenBlad
          key={open}
          wie={LABEL[open]}
          ploeg={ploegVan(open)}
          kleur={kleurVan(open)}
          stap={hier.length > 1 ? `${hier.indexOf(open) + 1} van ${hier.length}` : undefined}
          uitslag={uitslag}
          naam={defaultNames?.[open]}
          // De scheidsrechter tekent met zijn eigen account: dan vult de server zijn naam in.
          naamNodig={open !== 'scheidsrechter'}
          onTeken={(naam, beeld) => bewaar(open, naam, beeld)}
          onDicht={() => setOpen(null)}
        />
      )}
    </section>
  )
}
