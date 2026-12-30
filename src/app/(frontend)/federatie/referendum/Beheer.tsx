'use client'

import { BellRing, Check, ChevronDown, Link2, MailCheck, MailOpen, Send, Vote } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useEffect, useState } from 'react'

import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { formatDateTimeBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import { type Bezorging, type Competitie, type RondeStatus } from '@/lib/referendum'
import type { ClubStand } from '@/lib/referendum-server'
import { Namen } from '../../referendum/Namen'

export type Speler = { id: number; naam: string; club: string; competitie: Competitie; email: string; stand: Bezorging; toegekomen: string | null; geopend: string | null; gestemd: string | null; herinner: boolean }
export type Prijs = { titel: string; rijen: { id: number; naam: string; club: string; punten: number }[] }
export type RondeBeeld = { id: number; seizoen: string; status: RondeStatus; tot: string | null; voorbij: boolean; vandaag: string; straks: string; /** De clubs kregen al een tijdje geen bericht meer. */ herinner: boolean; mail: boolean }

const STAPPEN: [string, RondeStatus[]][] = [['Namen', ['voorbereiding', 'doorgeven']], ['Stemmen', ['open']], ['Uitslag', ['gesloten', 'gepubliceerd']]]
const spelers = (n: number) => `${n} speler${n === 1 ? '' : 's'}`

export function Stappen({ status }: { status: RondeStatus }) {
  const nu = STAPPEN.findIndex(([, s]) => s.includes(status))
  const klaar = (i: number) => i < nu || status === 'gepubliceerd'
  return (
    <ol className="rf-stappen">
      {STAPPEN.map(([naam], i) => (
        <li key={naam} className={klaar(i) ? 'klaar' : i === nu ? 'nu' : ''} aria-current={i === nu ? 'step' : undefined}><b>{klaar(i) ? <Check size={16} strokeWidth={3} aria-hidden /> : i + 1}</b>{naam}</li>
      ))}
    </ol>
  )
}

/** Stap 1a: de clubs vragen hun namen door te geven. */
export function Vraag({ seizoen, vandaag, straks }: { seizoen: string; vandaag: string; straks: string }) {
  const [bezig, doe] = useActie('/api/federatie/referendum')
  const vraag = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    void doe({ actie: 'vraag', ...f }, 'De clubs kregen een bericht')
  }
  return (
    <form className="rf-kaart rf-vraag" onSubmit={vraag}>
      <label>Seizoen<input name="seizoen" defaultValue={seizoen} required pattern="\d{4}-\d{4}" /></label>
      <label>Namen per club<input name="aantal" type="number" min={1} max={20} defaultValue={4} required /></label>
      <label>Doorgeven tot en met<input name="tot" type="date" min={vandaag} defaultValue={straks} required /></label>
      <label>Belofte: jonger dan<input name="maxLeeftijdBelofte" type="number" min={10} max={40} defaultValue={21} required /></label>
      <fieldset>
        <legend>Wie stemt</legend>
        <label><input type="radio" name="stemmers" value="doorgegeven" defaultChecked />De doorgegeven spelers</label>
        <label><input type="radio" name="stemmers" value="reeks" />Iedereen uit 1ste nationale</label>
      </fieldset>
      <button className="rf-knop" disabled={bezig}><Send size={18} aria-hidden /> Vraag de clubs</button>
    </form>
  )
}

/** Stap 1b: wie gaf al door? Pas als de namen er zijn, start het stemmen. */
export function Clubs({ ronde, clubs }: { ronde: RondeBeeld; clubs: ClubStand[] }) {
  const router = useRouter()
  const [bezig, doe] = useActie('/api/federatie/referendum')
  const [open, setOpen] = useState<number | null>(null)
  const [tot, setTot] = useState(ronde.straks)
  const wacht = clubs.filter((c) => !c.klaar)
  const teHerinneren = ronde.herinner ? wacht.filter((c) => c.staf).length : 0
  const start = () => {
    const zin = [
      wacht.length ? `${wacht.length} van de ${clubs.length} clubs ${wacht.length === 1 ? 'gaf' : 'gaven'} nog niet alles door. Daarna komen er geen namen meer bij.` : '',
      ronde.mail ? 'Elke stemmer krijgt meteen zijn persoonlijke link.' : 'Mail staat niet aan: enkel wie een account heeft, krijgt het bericht. De anderen geef je zelf hun link.',
      'Het stemmen starten?',
    ]
    if (!confirm(zin.filter(Boolean).join('\n\n'))) return
    void doe({ actie: 'start', rondeId: ronde.id, tot }, 'Het stemmen is gestart')
  }
  return (
    <>
      <div className="rf-kaart rf-start">
        <p className="rf-groot"><b>{clubs.length - wacht.length}</b> van {clubs.length} clubs gaven door{ronde.tot && <small>tot en met {ronde.tot}</small>}</p>
        {teHerinneren > 0 && <button type="button" className="rf-knop" disabled={bezig} onClick={() => void doe({ actie: 'herinner-clubs', rondeId: ronde.id }, 'Herinnering verstuurd')}><BellRing size={18} aria-hidden /> Herinner {teHerinneren === 1 ? '1 club' : `${teHerinneren} clubs`}</button>}
        <div className="rf-starten">
          <label>Stemmen tot en met<input type="date" min={ronde.vandaag} value={tot} onChange={(e) => setTot(e.target.value)} /></label>
          <button type="button" className={`rf-knop${wacht.length ? ' rf-sec' : ''}`} disabled={bezig || !tot || wacht.length === clubs.length} onClick={start}><Vote size={18} aria-hidden /> Start het stemmen</button>
        </div>
      </div>
      <ul className="rf-clublijst">
        {[...wacht, ...clubs.filter((c) => c.klaar)].map((c) => (
          <li key={c.id}>
            <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
              <span><strong>{c.naam}</strong>{!c.klaar && !c.staf && <small className="let">Geen account: vul zelf in</small>}</span>
              {c.competities.map((x) => <em key={x} className={c.namen[x]!.length ? 'goed' : ''}>{x === 'heren' ? 'Heren' : 'Dames'} <b>{c.namen[x]!.length}</b></em>)}
              <ChevronDown size={18} aria-hidden />
            </button>
            {open === c.id && <Namen club={c.id} klaar={() => router.refresh()} />}
          </li>
        ))}
      </ul>
    </>
  )
}

const TIK: { key: 'toegekomen' | 'geopend' | 'gestemd'; naam: string; Icoon: typeof Vote }[] = [
  { key: 'toegekomen', naam: 'Toegekomen', Icoon: MailCheck },
  { key: 'geopend', naam: 'Geopend', Icoon: MailOpen },
  { key: 'gestemd', naam: 'Gestemd', Icoon: Vote },
]
const VOLGORDE: Bezorging[] = ['terug', 'niet', 'verstuurd', 'toegekomen', 'geopend', 'gestemd']

/** Stap 2: elke stemmer, met hoe ver zijn bericht staat. Wie aandacht vraagt, staat bovenaan. */
export function Volgen({ ronde, lijst, mail }: { ronde: RondeBeeld; lijst: Speler[]; mail: boolean }) {
  const router = useRouter()
  const [bezig, doe] = useActie('/api/federatie/referendum')
  const [wie, setWie] = useState<Competitie | null>(null)
  const [zoek, setZoek] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  // Bijblijven terwijl de spelers stemmen, enkel als het scherm echt open staat.
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && router.refresh(), 30_000)
    return () => clearInterval(t)
  }, [router])

  const z = zoek.trim().toLowerCase()
  const toon = lijst
    .filter((s) => (!wie || s.competitie === wie) && (!z || `${s.naam} ${s.club}`.toLowerCase().includes(z)))
    .sort((a, b) => VOLGORDE.indexOf(a.stand) - VOLGORDE.indexOf(b.stand))
  const herinner = lijst.filter((s) => s.herinner).length
  const beide = new Set(lijst.map((s) => s.competitie)).size > 1
  const gestemd = lijst.filter((s) => s.gestemd).length
  const alles = gestemd === lijst.length
  const sluitVol = ronde.voorbij || alles

  const link = async (id: number) => {
    try {
      const { link: url } = await post<{ link: string }>('/api/federatie/referendum', { actie: 'link', deelnemer: id })
      if (navigator.share) await navigator.share({ title: 'Stem voor de speler van het jaar', url })
      else {
        await navigator.clipboard.writeText(url)
        toast('success', 'Link gekopieerd')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('error', (e as Error).message || 'Kopiëren lukte niet')
    }
  }

  return (
    <>
      <div className="rf-tel">
        {TIK.map(({ key, naam, Icoon }) => {
          const n = lijst.filter((s) => s[key]).length
          return <div key={key} className={n === lijst.length ? 'goed' : ''}><Icoon size={20} aria-hidden /><b>{n}<small>/{lijst.length}</small></b>{naam}</div>
        })}
      </div>
      <div className="rf-doen">
        {herinner > 0 && !ronde.voorbij && <button type="button" className={`rf-knop${sluitVol ? ' rf-sec' : ''}`} disabled={bezig} onClick={() => confirm(`Een herinnering sturen naar ${spelers(herinner)}?`) && void doe({ actie: 'herinner', rondeId: ronde.id }, 'Herinnering verstuurd')}><BellRing size={18} aria-hidden /> Herinner {spelers(herinner)}</button>}
        <button type="button" className={`rf-knop${sluitVol ? '' : ' rf-sec'}`} disabled={bezig} onClick={() => confirm(alles ? 'Het stemmen sluiten?' : `${spelers(lijst.length - gestemd)} ${lijst.length - gestemd === 1 ? 'stemde' : 'stemden'} nog niet. Toch sluiten?`) && void doe({ actie: 'sluit', rondeId: ronde.id }, 'Het stemmen is gesloten')}>Sluit het stemmen</button>
        {ronde.tot && <small>{ronde.voorbij ? 'Stemmen is voorbij' : `Stemmen tot en met ${ronde.tot}`}</small>}
      </div>
      {!mail && <p className="rf-let">Mail staat niet aan op deze site. Deel de link met wie het bericht niet in de app krijgt.</p>}
      <div className="rf-filter">
        {beide && ([null, 'heren', 'dames'] as const).map((c) => <button key={c ?? 'alle'} type="button" aria-pressed={wie === c} onClick={() => setWie(c)}>{c === null ? 'Alle' : c === 'heren' ? 'Heren' : 'Dames'} {lijst.filter((s) => !c || s.competitie === c).length}</button>)}
        <input type="search" className="rf-zoek" placeholder="Zoek speler of club" aria-label="Zoek speler of club" value={zoek} onChange={(e) => setZoek(e.target.value)} />
      </div>
      <ul className="rf-volg">
        {toon.map((s) => {
          const mis = s.stand === 'terug' ? 'Mail kwam terug' : s.stand === 'niet' ? (s.email ? 'Niet verstuurd' : 'Geen e-mailadres') : null
          return (
            <li key={s.id} className={s.gestemd ? 'klaar' : ''}>
              <button type="button" aria-expanded={open === s.id} disabled={Boolean(s.gestemd)} onClick={() => setOpen(open === s.id ? null : s.id)}>
                <span><strong>{s.naam}</strong>{mis ? <small className="fout">{mis}</small> : <small>{s.club}</small>}</span>
                {TIK.map(({ key, naam, Icoon }) => <i key={key} className={s[key] ? 'ja' : ''} role="img" aria-label={`${naam}: ${s[key] ? formatDateTimeBE(s[key]!) : 'nee'}`} title={s[key] ? `${naam} ${formatDateTimeBE(s[key]!)}` : `Nog niet ${naam.toLowerCase()}`}><Icoon size={20} aria-hidden /></i>)}
              </button>
              {open === s.id && !s.gestemd && (
                <form onSubmit={(e) => { e.preventDefault(); void doe({ actie: 'stuur', deelnemer: s.id, email: new FormData(e.currentTarget).get('email') }, `Verstuurd naar ${s.naam}`).then((ok) => ok && setOpen(null)) }}>
                  {mail && <input name="email" type="email" required placeholder="E-mail" aria-label={`E-mail van ${s.naam}`} defaultValue={s.email} />}
                  {mail && <button className="rf-knop rf-sec" disabled={bezig}><Send size={17} aria-hidden /> Verstuur</button>}
                  <button type="button" className="rf-knop rf-sec" onClick={() => void link(s.id)}><Link2 size={17} aria-hidden /> Deel de link</button>
                </form>
              )}
            </li>
          )
        })}
        {!toon.length && <li className="leeg">Niemand gevonden</li>}
      </ul>
    </>
  )
}

/** Stap 3: gesloten. Bekendmaken, of nog even heropenen. */
export function Bekend({ ronde, gestemd, stemmers }: { ronde: RondeBeeld; gestemd: number; stemmers: number }) {
  const [bezig, doe] = useActie('/api/federatie/referendum')
  const [tot, setTot] = useState(ronde.straks)
  const [heropen, setHeropen] = useState(gestemd === 0)
  if (ronde.status === 'gepubliceerd') return <div className="rf-doen"><Link href="/erelijst" className="rf-knop rf-sec">Erelijst</Link></div>
  return (
    <div className="rf-kaart rf-start">
      <p className="rf-groot"><b>{gestemd}</b> van {spelers(stemmers)} {gestemd === 1 ? 'stemde' : 'stemden'}</p>
      {gestemd > 0 && <button type="button" className="rf-knop" disabled={bezig} onClick={() => confirm('De uitslag bekendmaken? De winnaars komen meteen in de Erelijst.') && void doe({ actie: 'publiceren', rondeId: ronde.id }, 'De uitslag is bekend')}>Maak de uitslag bekend</button>}
      {heropen ? (
        <div className="rf-starten">
          <label>Stemmen tot en met<input type="date" min={ronde.vandaag} value={tot} onChange={(e) => setTot(e.target.value)} /></label>
          <button type="button" className={`rf-knop${gestemd ? ' rf-sec' : ''}`} disabled={bezig || !tot} onClick={() => void doe({ actie: 'heropen', rondeId: ronde.id, tot }, 'Stemmen kan weer')}>Heropen het stemmen</button>
        </div>
      ) : <button type="button" className="rf-knop rf-sec" onClick={() => setHeropen(true)}>Heropen het stemmen</button>}
    </div>
  )
}

export function Uitslag({ prijzen }: { prijzen: Prijs[] }) {
  return (
    <div className="rf-uitslag">
      {prijzen.map((p) => (
        <section key={p.titel} className="rf-kaart">
          <h2>{p.titel}</h2>
          <ol>{p.rijen.map((r) => <li key={r.id}><span><strong>{r.naam}</strong><small>{r.club}</small></span><b>{r.punten}</b></li>)}</ol>
        </section>
      ))}
    </div>
  )
}
