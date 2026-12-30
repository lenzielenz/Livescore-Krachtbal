'use client'

import { Check, ClipboardList, HelpCircle, Undo2, UserPlus, Wand2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, useTransition } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { hoortBij, kortNaam, past, type VPloeg, type VSpeler } from '@/lib/ploegen-verdelen'
import type { Verdeling } from '@/lib/ploegen-verdelen-server'
import { post } from '@/lib/post'

const letters = (naam: string) => naam.split(/\s+/).map((d) => d[0]).slice(0, 2).join('').toUpperCase()
const STAND: Record<string, string> = { ok: '', wacht: 'Wacht op de federatie', todo: 'Nog aan te vullen', fout: 'Niet goedgekeurd' }

export function Ploegen({ ploegen, spelers, accounts, verdeelt, ik }: Verdeling) {
  const router = useRouter()
  const [naar, setNaar] = useState<Record<number, number>>({})
  const [gekozen, setGekozen] = useState<number[]>([])
  const [boven, setBoven] = useState<number | null>(null)
  const [coach, setCoach] = useState<number | null>(null)
  const [bezig, setBezig] = useState(false)
  const [ververst, start] = useTransition()
  const sluit = useCallback(() => setCoach(null), [])

  const plek = (s: VSpeler) => naar[s.id] ?? s.ploeg
  const wissels = spelers.filter((s) => plek(s) !== s.ploeg)
  const keuze = spelers.filter((s) => gekozen.includes(s.id))
  // Te oud of te jong voor hun ploeg, meestal bij een nieuw seizoen.
  const fout = verdeelt ? spelers.filter((s) => naar[s.id] == null && !gekozen.includes(s.id) && ploegen.some((p) => p.id === s.ploeg && p.verdeelt && !past(s, p).mag)) : []

  // Weggaan zonder bewaren: eerst vragen.
  const teBewaren = wissels.length > 0
  useEffect(() => {
    if (!teBewaren) return
    const vraag = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', vraag)
    return () => window.removeEventListener('beforeunload', vraag)
  }, [teBewaren])

  const verhuis = (l: VSpeler[], p: VPloeg) => {
    const kan = l.filter((s) => past(s, p).mag)
    const niet = l.filter((s) => !past(s, p).mag)
    if (niet.length) toast('error', niet.map((s) => `${kortNaam(s.naam)}: ${past(s, p).let!.toLowerCase()}`).join(', '))
    setNaar((o) => ({ ...o, ...Object.fromEntries(kan.map((s) => [s.id, p.id])) }))
    // Wie niet mee kon, blijft aangetikt: die krijgt meteen een andere ploeg.
    setGekozen(kan.length ? niet.map((s) => s.id) : [])
  }
  // Wie maar in één andere ploeg past, gaat er meteen heen; voor de rest kies je zelf.
  const zetJuist = () => {
    const l = fout.map((s) => ({ id: s.id, p: hoortBij(s, ploegen) }))
    setNaar((o) => ({ ...o, ...Object.fromEntries(l.filter((x) => x.p != null).map((x) => [x.id, x.p])) }))
    setGekozen(l.filter((x) => x.p == null).map((x) => x.id))
  }
  const bewaar = async () => {
    setBezig(true)
    let gelukt = false
    try {
      const r = await post<{ nieuwNummer: { naam: string; nr: number }[] }>('/api/club/ploegen', { actie: 'verdeel', wissels: wissels.map((s) => ({ speler: s.id, van: s.ploeg, naar: plek(s) })) })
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

  const kaart = (p: VPloeg) => {
    const hier = spelers.filter((s) => plek(s) === p.id)
    const doel = keuze.length > 0 && p.verdeelt && !keuze.every((s) => plek(s) === p.id)
    const mag = doel && keuze.some((s) => past(s, p).mag)
    return (
      <section
        key={p.id}
        id={`p${p.id}`}
        className={`pv-ploeg${boven === p.id ? ' boven' : ''}${doel ? (mag ? ' doel' : ' niet') : ''}`}
        onDragOver={(e) => {
          if (!p.verdeelt) return
          e.preventDefault()
          setBoven(p.id)
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setBoven(null)}
        onDrop={(e) => {
          e.preventDefault()
          setBoven(null)
          const ids = e.dataTransfer.getData('text/plain').split(',').map(Number)
          if (p.verdeelt) verhuis(spelers.filter((s) => ids.includes(s.id) && plek(s) !== p.id), p)
        }}
      >
        <header>
          <div>
            <h2>{p.naam}</h2>
            {p.reeks && !p.naam.startsWith(p.reeks) && <small>{p.reeks}</small>}
          </div>
          <b className="pv-tel">{hier.length}</b>
        </header>
        <div className="pv-coaches">
          {p.coaches.map((c) => (
            <span key={c.id} className="pv-coach">
              <i aria-hidden>{letters(c.naam)}</i>
              {c.id === ik ? 'Jij' : c.naam}
            </span>
          ))}
          {accounts.length > 0 ? (
            <button type="button" className={p.coaches.length ? 'pv-plus' : 'pv-plus geen'} aria-label={`Coach van ${p.naam} kiezen`} onClick={() => setCoach(p.id)}>
              <UserPlus size={17} aria-hidden />
              {!p.coaches.length && 'Kies een coach'}
            </button>
          ) : (
            !p.coaches.length && <span className="pv-geen">Nog geen coach</span>
          )}
        </div>
        <ul>
          {hier.map((s) => {
            const nieuw = plek(s) !== s.ploeg
            const l = past(s, p)
            const uitleg = [!l.mag || l.let ? l.let : '', STAND[s.toon] ?? ''].filter(Boolean).join(' · ')
            const kaartje = (
              <>
                <b>{s.nr || '–'}</b>
                <span>{kortNaam(s.naam)}</span>
                {!l.mag ? <em className="fout">{l.let}</em> : s.toon !== 'ok' && <em className={s.toon === 'wacht' ? 'wacht' : 'fout'}>{s.toon === 'wacht' ? 'Wacht' : 'Aanvullen'}</em>}
              </>
            )
            if (!p.verdeelt || !verdeelt)
              return (
                <li key={s.id} className="pv-speler" title={[s.naam, uitleg].filter(Boolean).join(' · ')}>
                  {kaartje}
                </li>
              )
            const aan = gekozen.includes(s.id)
            const tik = () => setGekozen((o) => (o.includes(s.id) ? o.filter((x) => x !== s.id) : [...o, s.id]))
            return (
              <li key={s.id}>
                {/* Geen <button>: Firefox laat een knop niet slepen. */}
                <div
                  role="button"
                  tabIndex={0}
                  draggable
                  aria-pressed={aan}
                  aria-label={[`${s.naam}, nummer ${s.nr}`, uitleg].filter(Boolean).join(', ')}
                  title={[s.naam, uitleg].filter(Boolean).join(' · ')}
                  className={`pv-speler${aan ? ' aan' : ''}${nieuw ? ' nieuw' : ''}`}
                  onClick={tik}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    tik()
                  }}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', (aan ? gekozen : [s.id]).join(','))
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                >
                  {kaartje}
                  {aan && <Check className="pv-vink" size={16} aria-hidden />}
                </div>
              </li>
            )
          })}
          {!hier.length && <li className="pv-leeg">Nog niemand</li>}
        </ul>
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
              <Link href={`/opstelling/${p.volgende.match}`} className={`db-knop ${p.volgende.stand === 'klaar' ? 'klaar' : 'aan'}`}>
                {p.volgende.stand === 'klaar' ? <Check size={18} aria-hidden /> : <ClipboardList size={18} aria-hidden />}
                Opstelling
              </Link>
            )}
          </footer>
        )}
      </section>
    )
  }

  const gekozenPloeg = ploegen.find((p) => p.id === coach)
  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">{!verdeelt && ploegen.length === 1 ? 'Mijn ploeg' : 'Ploegen'}</h1>
      </div>
      {fout.length > 0 && (
        <button type="button" className="pv-juist" onClick={zetJuist}>
          <Wand2 size={20} aria-hidden />
          <b>
            {fout.length} {fout.length === 1 ? 'speler past' : 'spelers passen'} niet meer in {fout.length === 1 ? 'zijn' : 'hun'} ploeg
          </b>
          <span>Zet juist</span>
        </button>
      )}
      <div className="pv-rooster">{ploegen.map(kaart)}</div>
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
                {ploegen
                  .filter((p) => p.verdeelt && !keuze.every((s) => plek(s) === p.id))
                  .map((p) => {
                    const mee = keuze.filter((s) => past(s, p).mag).length
                    return { p, kan: mee > 0, redenen: mee && mee < keuze.length ? `${mee} van ${keuze.length}` : [...new Set(keuze.map((s) => past(s, p).let).filter(Boolean))].join(', ') }
                  })
                  // Wat zonder opmerking past eerst, wat niet kan laatst.
                  .sort((a, b) => Number(b.kan) - Number(a.kan) || Number(Boolean(a.redenen)) - Number(Boolean(b.redenen)))
                  .map(({ p, redenen, kan }) => {
                    return (
                      <button key={p.id} type="button" disabled={!kan} onClick={() => verhuis(keuze.filter((s) => plek(s) !== p.id), p)}>
                        {p.naam}
                        {redenen && <small>{redenen}</small>}
                      </button>
                    )
                  })}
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
