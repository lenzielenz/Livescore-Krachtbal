'use client'

import { Check, ClipboardList, HelpCircle, Undo2, UserPlus, Wand2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type DragEvent, type ReactNode, useCallback, useEffect, useState, useTransition } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { Vlinder } from '@/components/Vlinder'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { groepen, type GroepId, hoortBij, kanInvallen, kortNaam, past, type Plek, type VPloeg, type VSpeler } from '@/lib/ploegen-verdelen'
import type { Verdeling } from '@/lib/ploegen-verdelen-server'
import { post } from '@/lib/post'

const letters = (naam: string) => naam.split(/\s+/).map((d) => d[0]).slice(0, 2).join('').toUpperCase()
const STAND: Record<string, string> = { ok: '', wacht: 'Wacht op de federatie', todo: 'Nog aan te vullen', fout: 'Niet goedgekeurd' }
const aanvullen = (s: VSpeler) => s.toon === 'todo' || s.toon === 'fout'
/** Vanaf zoveel te verdelen spelers staat er een zoekveld bij. */
const ZOEK_VANAF = 24

/**
 * Eerst de groep (heren, dames, de jeugd per leeftijd), dan wie er nog te verdelen is, dan de ploegen en de vlinders. Tik
 * spelers aan en kies onderaan waar ze heen gaan; op een computer kan je ze ook slepen. Niets is echt tot "Bewaar".
 */
export function Ploegen({ ploegen, spelers: bewaard, accounts, verdeelt, leden, ik }: Verdeling) {
  const router = useRouter()
  const [naar, setNaar] = useState<Record<number, Plek>>({})
  const [gekozen, setGekozen] = useState<number[]>([])
  const [boven, setBoven] = useState<Plek | null>(null)
  const [coach, setCoach] = useState<number | null>(null)
  const [tab, setTab] = useState<GroepId | null>(null)
  const [zoek, setZoek] = useState('')
  const [bezig, setBezig] = useState(false)
  const [ververst, start] = useTransition()
  const sluit = useCallback(() => setCoach(null), [])

  const was = new Map(bewaard.map((s) => [s.id, s.plek]))
  const spelers = bewaard.map((s) => (s.id in naar ? { ...s, plek: naar[s.id]! } : s))
  const verplaatst = (s: VSpeler) => s.plek !== was.get(s.id)
  const wissels = spelers.filter(verplaatst)
  const keuze = spelers.filter((s) => gekozen.includes(s.id))
  const bij = (s: VSpeler) => ploegen.find((p) => p.id === s.plek)
  // Te oud of te jong voor hun ploeg, meestal bij een nieuw seizoen.
  const fout = verdeelt ? spelers.filter((s) => !verplaatst(s) && bij(s)?.verdeelt && !past(s, bij(s)!).mag) : []

  // Een coach ziet zijn ploegen onder elkaar; wie verdeelt, werkt per groep.
  const alle = groepen(ploegen, spelers)
  const tabs = verdeelt && alle.length > 1
  const groep = alle.find((g) => g.id === tab) ?? alle.find((g) => g.spelers.some((s) => s.plek === 'poule')) ?? alle[0]
  const hier = tabs && groep ? groep : { ploegen, spelers }
  const poule = hier.spelers.filter((s) => s.plek === 'poule').sort((a, b) => a.naam.localeCompare(b.naam))
  const vlinders = hier.spelers.filter((s) => s.plek === 'vlinder')
  const inPloeg = hier.spelers.filter((s) => bij(s)?.verdeelt)

  // Weggaan zonder bewaren: eerst vragen.
  const teBewaren = wissels.length > 0
  useEffect(() => {
    if (!teBewaren) return
    const vraag = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', vraag)
    return () => window.removeEventListener('beforeunload', vraag)
  }, [teBewaren])

  const naarGroep = (id: GroepId) => {
    setTab(id)
    setGekozen([])
    setZoek('')
  }
  // De groep blijft staan waar je bezig bent, ook als er iemand uit verdwijnt.
  const zet = (l: [number, Plek][]) => {
    if (groep) setTab(groep.id)
    setNaar((o) => ({ ...o, ...Object.fromEntries(l) }))
  }
  const verhuis = (l: VSpeler[], doel: Plek) => {
    const p = ploegen.find((x) => x.id === doel)
    const niet = p ? l.filter((s) => !past(s, p).mag) : []
    if (p && niet.length) toast('error', niet.map((s) => `${kortNaam(s.naam)}: ${past(s, p).let!.toLowerCase()}`).join(', '))
    zet(l.filter((s) => !niet.includes(s)).map((s) => [s.id, doel]))
    // Wie niet mee kon, blijft aangetikt: die krijgt meteen een andere ploeg.
    setGekozen(niet.length < l.length ? niet.map((s) => s.id) : [])
    setZoek('')
  }
  // Wie maar in één andere ploeg past, gaat er meteen heen; de rest is weer te verdelen.
  const zetJuist = () => {
    zet(fout.map((s) => [s.id, hoortBij(s, ploegen) ?? 'poule']))
    setGekozen([])
    setTab(null)
  }
  const bewaar = async () => {
    setBezig(true)
    let gelukt = false
    try {
      const r = await post<{ nieuwNummer: { naam: string; nr: number }[] }>('/api/club/ploegen', { actie: 'verdeel', wissels: wissels.map((s) => ({ speler: s.id, van: was.get(s.id), naar: s.plek })) })
      toast('success', r.nieuwNummer.length ? `Bewaard. Nieuw rugnummer: ${r.nieuwNummer.map((x) => `${kortNaam(x.naam)} ${x.nr}`).join(', ')}` : 'Bewaard')
      gelukt = true
    } catch (err) {
      toast('error', (err as Error).message)
    }
    setBezig(false)
    // Lukte het niet, dan blijft de verdeling staan, naast wat een collega intussen wijzigde.
    start(() => {
      if (gelukt) setNaar({})
      router.refresh()
    })
  }

  const kies = (ids: number[]) => setGekozen((o) => (ids.every((id) => o.includes(id)) ? o.filter((x) => !ids.includes(x)) : [...new Set([...o, ...ids])]))
  /** Een vak waar je spelers in kan laten vallen. */
  const vak = (doel: Plek, kan: boolean) => ({
    onDragOver: (e: DragEvent) => {
      if (!kan) return
      e.preventDefault()
      setBoven(doel)
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setBoven(null),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setBoven(null)
      const ids = e.dataTransfer.getData('text/plain').split(',').map(Number)
      if (kan) verhuis(spelers.filter((s) => ids.includes(s.id) && s.plek !== doel), doel)
    },
  })

  const rij = (s: VSpeler, kan: boolean) => {
    const p = bij(s)
    const l = p ? past(s, p) : { mag: true, let: null }
    const uitleg = [l.let ?? '', STAND[s.toon] ?? ''].filter(Boolean).join(' · ')
    // In de poule en bij de vlinders: van welke ploeg hij komt, of dat hij uit een jongere reeks is.
    const extra = p ? (l.mag ? '' : l.let) : verplaatst(s) && typeof was.get(s.id) === 'number' ? ploegen.find((x) => x.id === was.get(s.id))?.naam : groep && s.cat && s.cat !== 'senioren' && s.cat !== groep.id ? s.cat : ''
    const inhoud = (
      <>
        {/* Een rugnummer hoort bij een ploeg; in de poule zegt het niets. */}
        {s.plek !== 'poule' && <b>{s.nr || ''}</b>}
        <span>
          {s.naam}
          {extra && <small className={l.mag ? '' : 'fout'}>{extra}</small>}
        </span>
        {aanvullen(s) && <i className="pv-stip" aria-hidden />}
      </>
    )
    const titel = [s.naam, uitleg].filter(Boolean).join(' · ')
    if (!kan)
      return (
        <li key={s.id} className="pv-s" title={titel}>
          {inhoud}
        </li>
      )
    const aan = gekozen.includes(s.id)
    return (
      <li key={s.id}>
        {/* Geen <button>: Firefox laat een knop niet slepen. */}
        <div
          role="button"
          tabIndex={0}
          draggable
          aria-pressed={aan}
          aria-label={[s.naam, s.nr ? `nummer ${s.nr}` : '', uitleg].filter(Boolean).join(', ')}
          title={titel}
          className={`pv-s${aan ? ' aan' : ''}${verplaatst(s) ? ' nieuw' : ''}`}
          onClick={() => kies([s.id])}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            kies([s.id])
          }}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', (aan ? gekozen : [s.id]).join(','))
            e.dataTransfer.effectAllowed = 'move'
          }}
        >
          {inhoud}
          {aan && <Check className="pv-vink" size={16} aria-hidden />}
        </div>
      </li>
    )
  }
  const lijst = (l: VSpeler[], kan: boolean): ReactNode => (l.length ? <ul>{l.map((s) => rij(s, kan))}</ul> : <p className="pv-leeg">Nog niemand</p>)

  const kaart = (p: VPloeg) => {
    const l = hier.spelers.filter((s) => s.plek === p.id)
    const mist = leden ? l.filter(aanvullen).length : 0
    const doel = p.verdeelt && keuze.some((s) => s.plek !== p.id && past(s, p).mag)
    return (
      <section key={p.id} id={`p${p.id}`} className={`pv-ploeg${boven === p.id ? ' boven' : ''}${doel ? ' doel' : ''}`} {...vak(p.id, p.verdeelt)}>
        <header>
          <h2>{p.naam}</h2>
          <b>{l.length}</b>
        </header>
        <div className="pv-onder">
          {p.coaches.length > 0 && <span>Coach {p.coaches.map((c) => (c.id === ik ? 'jij' : c.naam)).join(', ')}</span>}
          {accounts.length > 0 ? (
            <button type="button" aria-label={`Coach van ${p.naam} kiezen`} onClick={() => setCoach(p.id)}>
              <UserPlus size={16} aria-hidden />
              {!p.coaches.length && 'Coach kiezen'}
            </button>
          ) : (
            !p.coaches.length && <span>Nog geen coach</span>
          )}
          {mist > 0 && (
            <Link href="/club/leden?toon=todo">
              <i className="pv-stip" aria-hidden />
              {mist} aan te vullen
            </Link>
          )}
        </div>
        {lijst(l, p.verdeelt)}
        {p.volgende && (
          <footer>
            <div>
              <b>
                {formatDateBE(p.volgende.datum, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTimeBE(p.volgende.datum)}
              </b>
              <small>{p.volgende.thuis ? 'Thuis' : 'Uit'} tegen {p.volgende.tegen}</small>
              <span className="pv-komt">
                <i className="ja">
                  <Check size={14} aria-hidden /> {p.volgende.ja}
                  <span className="pv-sr"> komen</span>
                </i>
                <i className="nee">
                  <X size={14} aria-hidden /> {p.volgende.nee}
                  <span className="pv-sr"> komen niet</span>
                </i>
                <i>
                  <HelpCircle size={14} aria-hidden /> {p.volgende.open}
                  <span className="pv-sr"> antwoordden nog niet</span>
                </i>
              </span>
            </div>
            {p.volgende.mag && (
              <Link href={`/opstelling/${p.volgende.match}`} className={`db-knop ${p.volgende.stand === 'klaar' ? 'klaar' : ''}`}>
                {p.volgende.stand === 'klaar' ? <Check size={18} aria-hidden /> : <ClipboardList size={18} aria-hidden />}
                Opstelling
              </Link>
            )}
          </footer>
        )}
      </section>
    )
  }

  const gezocht = poule.filter((s) => s.naam.toLowerCase().includes(zoek.trim().toLowerCase()))
  // Jeugd: jongens en meisjes apart, want hun ploegen zijn dat meestal ook.
  const delen = groep && !['heren', 'dames', 'gemengd'].includes(groep.id) && gezocht.some((s) => s.geslacht === 'm') && gezocht.some((s) => s.geslacht === 'v')
    ? [
        { naam: 'Jongens', l: gezocht.filter((s) => s.geslacht !== 'v') },
        { naam: 'Meisjes', l: gezocht.filter((s) => s.geslacht === 'v') },
      ]
    : [{ naam: '', l: gezocht }]
  const alGekozen = (l: VSpeler[]) => l.length > 0 && l.every((s) => gekozen.includes(s.id))

  const doelen: { plek: Plek; naam: string; bij: string; stil?: boolean }[] = [
    ...ploegen
      .filter((p) => p.verdeelt)
      .map((p) => ({ p, weg: keuze.filter((s) => s.plek !== p.id) }))
      .map(({ p, weg }) => ({ p, mee: weg.filter((s) => (p.cat === 'senioren' ? kanInvallen(s, p) : past(s, p).mag)), weg }))
      .filter(({ mee }) => mee.length > 0)
      .map(({ p, mee, weg }) => ({ p, bij: mee.length < weg.length ? `${mee.length} van ${weg.length}` : [...new Set(mee.map((s) => past(s, p).let).filter(Boolean))].join(', '), eigen: mee.filter((s) => s.cat === p.cat).length }))
      // Wat zonder opmerking past eerst, en de eigen leeftijd voor een hogere.
      .sort((a, b) => Number(Boolean(a.bij)) - Number(Boolean(b.bij)) || b.eigen - a.eigen)
      .map(({ p, bij: tekst }) => ({ plek: p.id, naam: p.naam, bij: tekst })),
    ...(keuze.some((s) => s.plek !== 'vlinder') ? [{ plek: 'vlinder' as const, naam: 'Vlinders', bij: '', stil: true }] : []),
    ...(keuze.some((s) => s.plek !== 'poule') ? [{ plek: 'poule' as const, naam: 'Te verdelen', bij: '', stil: true }] : []),
  ]

  const gekozenPloeg = ploegen.find((p) => p.id === coach)
  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">{!verdeelt && ploegen.length === 1 ? 'Mijn ploeg' : 'Ploegen'}</h1>
        {verdeelt && !poule.length && inPloeg.length > 0 && !inPloeg.some(verplaatst) && (
          <button type="button" className="db-knop" onClick={() => zet(inPloeg.map((s) => [s.id, 'poule']))}>
            <Undo2 size={18} aria-hidden />
            Opnieuw verdelen
          </button>
        )}
      </div>
      {tabs && (
        <div className="pv-groepen" role="group" aria-label="Groep">
          {alle.map((g) => {
            const open = g.spelers.filter((s) => s.plek === 'poule').length
            return (
              <button key={g.id} type="button" aria-pressed={g.id === groep?.id} onClick={() => naarGroep(g.id)}>
                <b>{g.naam}</b>
                <small className={open ? 'open' : ''}>{open ? `${open} te verdelen` : g.spelers.length}</small>
              </button>
            )
          })}
        </div>
      )}
      {fout.length > 0 && (
        <button type="button" className="pv-juist" onClick={zetJuist}>
          <Wand2 size={20} aria-hidden />
          <b>
            {fout.length} {fout.length === 1 ? 'speler past' : 'spelers passen'} niet meer in {fout.length === 1 ? 'zijn' : 'hun'} ploeg
          </b>
          <span>Zet juist</span>
        </button>
      )}
      <div className={poule.length ? 'pv-werk met' : 'pv-werk'}>
        {poule.length > 0 && (
          <section className={`pv-poule${boven === 'poule' ? ' boven' : ''}`} {...vak('poule', verdeelt)}>
            <header>
              <h2>Te verdelen</h2>
              <b>{poule.length}</b>
              {delen.length === 1 && (
                <button type="button" onClick={() => kies(gezocht.map((s) => s.id))}>
                  {alGekozen(gezocht) ? 'Kies niemand' : 'Kies iedereen'}
                </button>
              )}
            </header>
            {(poule.length > ZOEK_VANAF || zoek !== '') && <input type="search" placeholder="Zoeken" aria-label="Zoeken" value={zoek} onChange={(e) => setZoek(e.target.value)} />}
            {delen.map((d) => (
              <div key={d.naam}>
                {d.naam && (
                  <h3>
                    {d.naam} <small>{d.l.length}</small>
                    <button type="button" onClick={() => kies(d.l.map((s) => s.id))}>
                      {alGekozen(d.l) ? 'Kies niemand' : 'Kies iedereen'}
                    </button>
                  </h3>
                )}
                {lijst(d.l, true)}
              </div>
            ))}
          </section>
        )}
        <div className="pv-rooster">
          {hier.ploegen.map(kaart)}
          {(verdeelt || vlinders.length > 0) && (
            <section className={`pv-ploeg pv-vlinders${boven === 'vlinder' ? ' boven' : ''}${verdeelt && keuze.some((s) => s.plek !== 'vlinder') ? ' doel' : ''}`} {...vak('vlinder', verdeelt)}>
              <header>
                <Vlinder size={22} />
                <h2>Vlinders</h2>
                <b>{vlinders.length}</b>
              </header>
              <div className="pv-onder">
                <span>Vullen overal aan</span>
              </div>
              {lijst(vlinders, verdeelt)}
            </section>
          )}
        </div>
      </div>
      {(keuze.length > 0 || wissels.length > 0) && (
        <div className="pv-balk" role="region" aria-label="Verdelen">
          {keuze.length > 0 ? (
            <>
              <div className="pv-balk-kop">
                <b>{keuze.length === 1 ? keuze[0]!.naam : `${keuze.length} spelers`} naar</b>
                <button type="button" aria-label="Keuze wissen" onClick={() => setGekozen([])}>
                  <X size={20} aria-hidden />
                </button>
              </div>
              <div className="pv-doelen">
                {doelen.map((d) => (
                  <button key={d.plek} type="button" className={d.stil ? 'stil' : ''} onClick={() => verhuis(keuze.filter((s) => s.plek !== d.plek), d.plek)}>
                    {d.plek === 'vlinder' && <Vlinder size={18} />}
                    <span>
                      {d.naam}
                      {d.bij && <small>{d.bij}</small>}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="pv-balk-kop">
              <b>
                {wissels.length} {wissels.length === 1 ? 'speler' : 'spelers'} verplaatst
              </b>
              <button type="button" className="db-knop" disabled={bezig || ververst} onClick={() => setNaar({})}>
                <Undo2 size={18} aria-hidden />
                Terug
              </button>
              <button type="button" className="db-knop aan" disabled={bezig || ververst} onClick={() => void bewaar()}>
                <Check size={18} aria-hidden />
                {bezig ? 'Bezig…' : 'Bewaar'}
              </button>
            </div>
          )}
        </div>
      )}
      {gekozenPloeg && <CoachKiezer ploeg={gekozenPloeg} accounts={accounts} ik={ik} sluit={sluit} />}
    </>
  )
}

function CoachKiezer({ ploeg, accounts, ik, sluit }: { ploeg: VPloeg; accounts: { id: number; naam: string }[]; ik: number; sluit: () => void }) {
  const [bezig, doe] = useActie('/api/club/ploegen')
  const [zoek, setZoek] = useState('')
  const is = (id: number) => ploeg.coaches.some((c) => c.id === id)
  const lijst = accounts.filter((a) => a.naam.toLowerCase().includes(zoek.trim().toLowerCase())).sort((a, b) => Number(is(b.id)) - Number(is(a.id)))
  return (
    <FedDialoog titel={`Coach van ${ploeg.naam}`} onClose={sluit}>
      <div className="inf-bewerk">
        {accounts.length > 8 && <input type="search" placeholder="Zoeken" aria-label="Zoeken" value={zoek} onChange={(e) => setZoek(e.target.value)} />}
        <ul className="pv-accounts">
          {lijst.slice(0, 60).map((a) => (
            <li key={a.id}>
              <button type="button" aria-pressed={is(a.id)} disabled={bezig} onClick={() => void doe({ actie: 'coach', ploeg: ploeg.id, coach: a.id, aan: !is(a.id) })}>
                <i aria-hidden>{letters(a.naam)}</i>
                <span>{a.id === ik ? `${a.naam} (jij)` : a.naam}</span>
                {is(a.id) && <Check size={20} aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
        {!lijst.length && <p className="empty">Niemand gevonden.</p>}
        <Link className="db-knop" href="/beheer/club-team">
          <UserPlus size={18} aria-hidden />
          Iemand anders toevoegen
        </Link>
      </div>
    </FedDialoog>
  )
}
