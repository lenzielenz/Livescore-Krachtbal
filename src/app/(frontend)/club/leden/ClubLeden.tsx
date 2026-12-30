'use client'

import { Check, ChevronDown, ChevronRight, Clock, Download, Plus, Search, Send, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { toast } from '@/components/Toaster'
import { ledenCsv } from '@/lib/club-overzicht'
import { type ClubRecht, rechtenZin } from '@/lib/club-rechten'
import { dateStrBE } from '@/lib/datetime'
import { functieZin, FUNCTIES } from '@/lib/functie-zin'
import { filterLeden, kaal, LEDEN_FILTERS, type LedenFilter, ledenStand, type LijstLid, telLeden } from '@/lib/leden-lijst'
import { keuringDagen, keuringStand } from '@/lib/leden-register'
import { clubMagBewerken, ontbreektVoorIndienen, registratieIcoon } from '@/lib/registratie'
import { NieuwLid } from '../nieuwe-leden/NieuwLid'
import { type ClubLid, type LidPloeg, registratieVan } from './leden-types'
import { LidPaneel } from './LidPaneel'
import type { Ouder } from './OuderKind'
import { OuderPaneel } from './OuderPaneel'
import { stuur } from './stuur'

type Rij = LijstLid & { lid: ClubLid; doet: string; mist: number; rechts: { tekst: string; toon: string } }

/** Hoeveel namen er tegelijk open mogen staan. Daarboven begint elke ploeg dicht. */
const OPEN_TOT = 40
/** De leden die niet spelen staan samen, niet bij een ploeg. */
const SPEELT_NIET = -1
const OUDERS = -2
const WORDT_SPELER = -3
const POULE = -4
const VLINDERS = -5
const waarSpeelt = (l: ClubLid, ploeg: Map<number, string>) => (l.indeling === 'vlinder' ? 'Vlinder' : l.indeling === 'poule' ? 'Te verdelen' : (ploeg.get(l.teamId) ?? ''))
const LEIDT = FUNCTIES.filter((f) => f.value !== 'speler' && f.value !== 'lid')

function rechts(l: ClubLid, stand: Rij['stand'], mist: number, keuring: boolean): Rij['rechts'] {
  if (stand === 'inactief') return { tekst: 'Niet actief', toon: 'stil' }
  if (l.registratieStatus === 'afgekeurd') return { tekst: 'Afgekeurd', toon: 'fout' }
  if (l.wordtSpeler) return { tekst: 'Aanvullen', toon: 'let-op' }
  if (stand === 'todo') return { tekst: `${mist} ontbreekt`, toon: 'let-op' }
  if (stand === 'klaar') return { tekst: 'Klaar', toon: 'accent' }
  if (stand === 'wacht') return { tekst: 'Bij federatie', toon: 'stil' }
  if (keuring) {
    const d = keuringDagen({ medischeKeuringOp: l.medischeKeuringOp || null }) ?? 0
    return { tekst: d < 0 ? 'Keuring verlopen' : `Keuring nog ${d} d`, toon: 'let-op' }
  }
  return stand === 'ok' ? { tekst: 'Mag spelen', toon: 'goed' } : { tekst: 'Speelt niet', toon: 'stil' }
}

export function ClubLeden({ teams, leden, ouders, emailVanaf, startJaar, beheert, kan, begin }: { teams: LidPloeg[]; leden: ClubLid[]; ouders: Ouder[]; emailVanaf: number; startJaar: number; beheert: boolean; kan: ClubRecht[]; begin: { filter: LedenFilter; lid: number | null } }) {
  const router = useRouter()
  const [zoek, setZoek] = useState('')
  const [filter, setFilter] = useState<LedenFilter>(begin.filter)
  const [functie, setFunctie] = useState<string | null>(null)
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(leden.length <= OPEN_TOT ? [...teams.map((t) => t.id), SPEELT_NIET, WORDT_SPELER, POULE, VLINDERS] : [WORDT_SPELER]))
  // De lijst waaruit een lid geopend werd, blijft staan terwijl je bewaart en doorgaat naar het volgende.
  const [paneel, setPaneel] = useState<{ ids: number[]; i: number } | { ouder: Ouder | null } | 'nieuw' | null>(begin.lid != null && leden.some((l) => l.id === begin.lid) ? { ids: [begin.lid], i: 0 } : null)
  const [bezig, setBezig] = useState(false)

  const rijen = useMemo<Rij[]>(() => {
    const ploeg = new Map(teams.map((t) => [t.id, t.naam]))
    return leden
      .map((l) => {
        const reg = registratieVan(l)
        const toon = registratieIcoon(reg, undefined, emailVanaf).toon
        const mist = ontbreektVoorIndienen(reg, undefined, emailVanaf).length
        const stand = ledenStand(toon, l.actief, mist)
        const k = keuringStand({ soortLid: l.soortLid, actief: l.actief, medischeKeuringOp: l.medischeKeuringOp || null })
        const keuring = stand === 'ok' && (k === 'verloopt' || k === 'verlopen')
        const leidt = l.functies.filter((f) => f !== 'speler' && f !== 'lid')
        const doet = [functieZin(leidt, l.functieTeams, teams).tekst, l.login && l.rechten == null ? 'Beheerder' : rechtenZin(l.rechten ?? [])].filter(Boolean).join(' · ')
        return {
          id: l.id,
          naam: l.naam,
          nr: l.shirtNumber,
          stand,
          keuring,
          functies: leidt,
          zoek: kaal(`${l.naam} ${l.wordtSpeler ? 'wordt speler' : l.soortLid === 'lid' ? 'speelt niet' : waarSpeelt(l, ploeg)} ${leidt.join(' ')} ${l.email}`),
          lid: { ...l, kanIndienen: clubMagBewerken(l.registratieStatus) && mist === 0 && toon !== 'ok' },
          doet,
          mist,
          rechts: rechts(l, stand, mist, keuring),
        }
      })
      .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
  }, [leden, teams, emailVanaf])

  const tel = useMemo(() => telLeden(rijen), [rijen])
  const perFunctie = LEIDT.map((f) => ({ ...f, n: rijen.filter((r) => r.functies.includes(f.value)).length })).filter((f) => f.n)
  const toon = useMemo(() => filterLeden(rijen, { zoek, filter, functie }), [rijen, zoek, filter, functie])
  const gefilterd = Boolean(zoek.trim()) || filter !== 'alle' || functie != null
  const groepen = [
    { team: { id: WORDT_SPELER, naam: 'Wordt speler' }, rijen: toon.filter((r) => r.lid.wordtSpeler) },
    { team: { id: POULE, naam: 'Te verdelen' }, rijen: toon.filter((r) => r.lid.soortLid !== 'lid' && r.lid.indeling === 'poule') },
    ...teams.map((t) => ({ team: { id: t.id, naam: t.naam }, rijen: toon.filter((r) => r.lid.soortLid !== 'lid' && r.lid.indeling === 'ploeg' && r.lid.teamId === t.id) })),
    { team: { id: VLINDERS, naam: 'Vlinders' }, rijen: toon.filter((r) => r.lid.soortLid !== 'lid' && r.lid.indeling === 'vlinder') },
    { team: { id: SPEELT_NIET, naam: 'Speelt niet' }, rijen: toon.filter((r) => r.lid.soortLid === 'lid' && !r.lid.wordtSpeler) },
  ].filter((g) => g.rijen.length)
  const naamVan = new Map(leden.map((l) => [l.id, l.naam]))
  const kindNamen = (o: Ouder) => o.kinderen.map((k) => naamVan.get(k)).filter(Boolean).join(', ')
  const zoekt = kaal(zoek.trim())
  const toonOuders = filter !== 'alle' || functie != null ? [] : ouders.filter((o) => !zoekt || kaal(`${o.naam} ${o.email} ${kindNamen(o)}`).includes(zoekt))
  const volgorde = groepen.flatMap((g) => g.rijen.map((r) => r.id))

  const huidig = paneel && paneel !== 'nieuw' && 'ids' in paneel ? rijen.find((r) => r.id === paneel.ids[paneel.i])?.lid : null
  const wissel = (id: number) =>
    setOpen((o) => {
      const n = new Set(o)
      if (!n.delete(id)) n.add(id)
      return n
    })
  const ga = (stap: 1 | -1) => setPaneel((p) => (p && p !== 'nieuw' && 'ids' in p ? { ...p, i: Math.min(Math.max(p.i + stap, 0), p.ids.length - 1) } : p))

  const dienAllesIn = async () => {
    const ids = toon.filter((r) => r.lid.kanIndienen).map((r) => r.id)
    if (!ids.length) return
    setBezig(true)
    let n = 0
    const niet: string[] = []
    // De server neemt er 200 per keer.
    for (let i = 0; i < ids.length; i += 200) {
      const r = await stuur('/api/club/leden', { actie: 'indienen', playerIds: ids.slice(i, i + 200) })
      if (!r.ok) {
        toast('error', String(r.data.error ?? 'Indienen mislukt.'))
        break
      }
      n += (r.data.ingediend as unknown[] | undefined)?.length ?? 0
      niet.push(...((r.data.overgeslagen as { naam: string; reden: string }[] | undefined) ?? []).map((o) => `${o.naam} (${o.reden})`))
    }
    setBezig(false)
    if (n) toast(niet.length ? 'info' : 'success', `${n} ${n === 1 ? 'lid' : 'leden'} ingediend.${niet.length ? ` Niet: ${niet.slice(0, 5).join('; ')}` : ''}`)
    router.refresh()
  }

  // Als CSV (Excel), zonder medische gegevens — zie lib/club-overzicht.ts.
  const exporteer = () => {
    const ploeg = new Map(teams.map((t) => [t.id, t.naam]))
    const csv = ledenCsv(
      toon.map(({ lid: l, doet }) => ({
        naam: l.naam,
        voornaam: l.voornaam,
        achternaam: l.achternaam,
        ploeg: l.soortLid === 'lid' ? '' : waarSpeelt(l, ploeg),
        functie: doet,
        rugnummer: l.shirtNumber || null,
        geboortedatum: l.birthDate,
        geslacht: l.geslacht,
        soortLid: l.soortLid,
        status: registratieIcoon(registratieVan(l), undefined, emailVanaf).label,
        email: l.email,
        ouderEmail: l.ouderEmail,
        ouder2Email: l.ouder2Email,
        login: Boolean(l.login),
      })),
    )
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ledenbestand-${dateStrBE()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="ll">
      <div className="ll-balk">
        <label className="ll-zoek">
          <Search size={18} aria-hidden />
          <input type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek naam, ploeg of functie" aria-label="Zoek een lid op naam, ploeg of functie" />
        </label>
        <button type="button" className="ll-nieuw" onClick={() => setPaneel('nieuw')}>
          <Plus size={19} aria-hidden /> <span>Nieuw lid</span>
        </button>
      </div>

      <div className="ll-filters" role="group" aria-label="Toon">
        {LEDEN_FILTERS.filter((f) => f.sleutel === 'alle' || tel[f.sleutel] > 0 || f.sleutel === filter).map((f) => (
          <button key={f.sleutel} type="button" aria-pressed={filter === f.sleutel} onClick={() => setFilter(filter === f.sleutel ? 'alle' : f.sleutel)}>
            <b>{tel[f.sleutel]}</b>
            <span>{f.label}</span>
          </button>
        ))}
      </div>
      {perFunctie.length > 0 && (
        <div className="ll-functies" role="group" aria-label="Toon enkel">
          {perFunctie.map((f) => (
            <button key={f.value} type="button" aria-pressed={functie === f.value} onClick={() => setFunctie(functie === f.value ? null : f.value)}>
              {f.label} <b>{f.n}</b>
            </button>
          ))}
        </div>
      )}

      {filter === 'klaar' && toon.length > 0 && (
        <button type="button" className="ll-dien" disabled={bezig} onClick={() => void dienAllesIn()}>
          <Send size={18} aria-hidden /> {bezig ? 'Bezig…' : `${toon.length === 1 ? 'Dit lid' : `Alle ${toon.length}`} indienen bij de federatie`}
        </button>
      )}

      {!groepen.length && !toonOuders.length && <p className="empty">Geen leden gevonden.</p>}
      <div className="ll-ploegen">
        {groepen.map(({ team, rijen: lijst }) => {
          const isOpen = gefilterd || open.has(team.id)
          const werk = team.id === WORDT_SPELER ? 0 : lijst.filter((r) => r.stand === 'todo').length
          return (
            <section key={team.id}>
              <h2>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  disabled={gefilterd}
                  onClick={() => wissel(team.id)}
                >
                  <span>{team.naam}</span>
                  {!gefilterd && werk > 0 && <em>{werk} aan te vullen</em>}
                  <b>{lijst.length}</b>
                  {!gefilterd && <ChevronDown size={20} aria-hidden />}
                </button>
              </h2>
              {isOpen && (
                <ul>
                  {lijst.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => setPaneel({ ids: volgorde.includes(r.id) && gefilterd ? volgorde : lijst.map((x) => x.id), i: gefilterd ? volgorde.indexOf(r.id) : lijst.indexOf(r) })}>
                        <i aria-hidden>{r.nr || '–'}</i>
                        <span>
                          <b>{r.naam}</b>
                          {(r.doet || r.lid.knipjes) && <small>{[r.doet, r.lid.knipjes].filter(Boolean).join(' · ')}</small>}
                        </span>
                        <em className={r.rechts.toon}>
                          {r.rechts.toon === 'goed' ? <Check size={18} aria-label={r.rechts.tekst} /> : r.stand === 'wacht' ? <Clock size={17} aria-label={r.rechts.tekst} /> : r.rechts.tekst}
                        </em>
                        <ChevronRight size={18} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
        {toonOuders.length > 0 && (
          <section>
            <h2>
              <button type="button" aria-expanded={gefilterd || open.has(OUDERS)} disabled={gefilterd} onClick={() => wissel(OUDERS)}>
                <span>Ouders</span>
                <b>{toonOuders.length}</b>
                {!gefilterd && <ChevronDown size={20} aria-hidden />}
              </button>
            </h2>
            {(gefilterd || open.has(OUDERS)) && (
              <ul>
                {toonOuders.map((o) => (
                  <li key={o.email}>
                    <button type="button" onClick={() => setPaneel({ ouder: o })}>
                      <i aria-hidden>
                        <Users size={16} />
                      </i>
                      <span>
                        <b>{o.naam || o.email}</b>
                        <small>Ouder van {kindNamen(o)}</small>
                      </span>
                      <ChevronRight size={18} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {toon.length > 0 && (
        <button type="button" className="cl-btn ll-export" onClick={exporteer}>
          <Download size={16} aria-hidden /> Download {toon.length === 1 ? 'dit lid' : `deze ${toon.length} leden`} voor Excel
        </button>
      )}

      {paneel === 'nieuw' && <NieuwLid ploegen={teams} startJaar={startJaar} emailVanaf={emailVanaf} onOuder={() => setPaneel({ ouder: null })} onSluit={() => setPaneel(null)} />}
      {paneel && paneel !== 'nieuw' && 'ouder' in paneel && (
        <OuderPaneel key={paneel.ouder?.email ?? 'nieuw'} ouder={paneel.ouder} leden={leden} onSoort={(s) => s === 'lid' && setPaneel('nieuw')} onSluit={() => setPaneel(null)} onBewaard={() => router.refresh()} />
      )}
      {huidig && (
        <LidPaneel
          key={huidig.id}
          lid={huidig}
          plaats={paneel && paneel !== 'nieuw' && 'ids' in paneel ? { nr: paneel.i + 1, van: paneel.ids.length } : null}
          teams={teams}
          leden={leden}
          ouders={ouders}
          startJaar={startJaar}
          emailVanaf={emailVanaf}
          beheert={beheert}
          kan={kan}
          onSluit={() => setPaneel(null)}
          onBewaard={() => router.refresh()}
          onGa={ga}
        />
      )}
    </div>
  )
}
