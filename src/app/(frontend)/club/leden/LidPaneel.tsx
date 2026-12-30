'use client'

import { ChevronDown, ChevronLeft, ChevronRight, FileText, IdCard, KeyRound, MessageCircle, Printer, Send } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { FunctieKeuze } from '@/components/FunctieKeuze'
import { Herstellink } from '@/components/Herstellink'
import { MedischDocument } from '@/components/MedischDocument'
import { RechtenKeuze } from '@/components/RechtenKeuze'
import { toast } from '@/components/Toaster'
import { categorieVoorGeboortedatum } from '@/lib/age-categories'
import { type ClubRecht, rechtenZin } from '@/lib/club-rechten'
import { ATTEST_ACCEPT, fotoKlaar } from '@/lib/foto-klaar'
import type { MeegegevenDocument } from '@/lib/medisch-document'
import { documentTitel, documentUrl, drukAf, stuurDoor } from '@/lib/pdf-delen'
import { ploegKeuze } from '@/lib/ploegen-verdelen'
import { clubMagBewerken, leeftijd, ontbreektVoorIndienen } from '@/lib/registratie'
import { type ClubLid, type LidPloeg, registratieVan } from './leden-types'
import { KinderKiezen, kinderenVan, type Ouder, OuderVeld } from './OuderKind'
import { stuur } from './stuur'

/** Leden van vóór de registratie hebben enkel een volledige naam: splits op de eerste spatie. */
const naamDelen = (l: ClubLid): [string, string] => {
  if (l.voornaam || l.achternaam) return [l.voornaam, l.achternaam]
  const i = l.naam.indexOf(' ')
  return i < 0 ? [l.naam, ''] : [l.naam.slice(0, i), l.naam.slice(i + 1)]
}
const gelijk = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Alles van één lid op één plaats: wat hij doet, zijn gegevens en zijn keuring. Bewaren gaat meteen naar het volgende. */
export function LidPaneel({
  lid,
  plaats,
  teams,
  leden,
  ouders,
  emailVanaf,
  startJaar,
  beheert,
  kan,
  onSluit,
  onBewaard,
  onGa,
}: {
  lid: ClubLid
  /** Waar we zitten in de lijst waaruit dit lid geopend is. */
  plaats: { nr: number; van: number } | null
  teams: LidPloeg[]
  leden: ClubLid[]
  ouders: Ouder[]
  emailVanaf: number
  startJaar: number
  /** De clubbeheerder: enkel hij geeft rechten, functies en een login. */
  beheert: boolean
  /** Welke rechten de club zelf heeft. */
  kan: ClubRecht[]
  onSluit: () => void
  onBewaard: () => void
  onGa: (stap: 1 | -1) => void
}) {
  const [voornaam, achternaam] = naamDelen(lid)
  const [begin] = useState(() => ({
    // Wie niet speelt, heeft geen ploeg nodig; 0 = nog te kiezen.
    teamId: lid.soortLid !== 'lid' ? lid.teamId : 0,
    indeling: lid.soortLid !== 'lid' ? lid.indeling : ('ploeg' as const),
    voornaam,
    achternaam,
    birthDate: lid.birthDate,
    geslacht: lid.geslacht,
    /** "wordt": een lid dat speler wordt zodra zijn gegevens er zijn (lib/registratie-server.ts). */
    soort: lid.wordtSpeler ? 'wordt' : lid.soortLid,
    shirtNumber: lid.shirtNumber ? String(lid.shirtNumber) : '',
    medischeKeuringOp: lid.medischeKeuringOp,
    email: lid.email,
    ouderEmail: lid.ouderEmail,
    ouder2Email: lid.ouder2Email,
  }))
  const [v, setV] = useState(begin)
  const [functies, setFuncties] = useState(lid.functies)
  const [ploegen, setPloegen] = useState(lid.functieTeams)
  const [rechten, setRechten] = useState(lid.rechten)
  const [link, setLink] = useState<string | null>(null)
  const [beginKinderen] = useState(() => (lid.email ? kinderenVan(lid.email, leden) : []))
  const [kinderen, setKinderen] = useState(beginKinderen)
  const [bestand, setBestand] = useState<File | null>(null)
  const [bezig, setBezig] = useState(false)
  /** Net speler geworden: zijn medisch document komt meteen mee. */
  const [nieuw, setNieuw] = useState<{ id: number; document: MeegegevenDocument } | null>(null)

  const open = clubMagBewerken(lid.registratieStatus)
  // Goedgekeurd: naam, geboortedatum en geslacht wijzigt enkel de federatie.
  const vast = lid.registratieStatus === 'goedgekeurd' || lid.vergunningsstatus === 'geldig'
  const speelt = v.soort !== 'lid'
  const speler = v.soort === 'speler'
  const jaren = leeftijd(v.birthDate || null)
  const jong = jaren == null ? Boolean(v.ouderEmail || v.ouder2Email) : jaren < 18 || Boolean(v.ouderEmail || v.ouder2Email)
  const alsLid = { soortLid: speler ? 'speler' : 'lid', wordtSpeler: v.soort === 'wordt' }
  const mist = new Set(ontbreektVoorIndienen({ ...registratieVan(lid), ...v, ...alsLid, heeftAttest: Boolean(lid.attestUrl || bestand) }, undefined, emailVanaf))

  // Zijn ploegen: eerst die van zijn leeftijd, dan één hoger. Is er maar één, dan staat die al aan.
  const keuze = ploegKeuze(teams, categorieVoorGeboortedatum(v.birthDate, startJaar), v.geslacht === 'm' || v.geslacht === 'v' ? v.geslacht : null)
  const passend = [...keuze.eerst, ...keuze.hoger]
  const nu = v.indeling === 'ploeg' ? teams.find((t) => t.id === v.teamId) : undefined
  const opties = nu && !passend.includes(nu) ? [nu, ...passend] : passend
  const ploeg = v.indeling !== 'ploeg' || opties.some((t) => t.id === v.teamId) ? v.teamId : v.birthDate && keuze.eerst.length === 1 ? keuze.eerst[0]!.id : 0
  const volwassen = jaren != null && jaren >= 18

  const functieAnders = !gelijk(functies, lid.functies) || !gelijk(ploegen, lid.functieTeams)
  const rechtAnders = rechten != null && lid.rechten != null && !gelijk(rechten, lid.rechten)
  // Staat zijn enige ploeg al aan, dan volstaat het om te bewaren.
  const gegevensAnders = (v.soort === 'wordt' && ploeg > 0) || (Object.keys(v) as (keyof typeof v)[]).some((k) => String(v[k]) !== String(begin[k]))
  const kindAnders = volwassen && !gelijk(kinderen, beginKinderen)
  const anders = functieAnders || rechtAnders || gegevensAnders || kindAnders || bestand != null

  const bewaar = async (dan: 'sluit' | 'volgende') => {
    if (!anders) return dan === 'volgende' ? onGa(1) : onSluit()
    setBezig(true)
    try {
      if (rechtAnders) {
        const r = await stuur('/api/club/team', { lidId: lid.id, rechten })
        if (!r.ok) return toast('error', String(r.data.error ?? 'De rechten zijn niet bewaard.'))
      }
      if (functieAnders) {
        const r = await stuur('/api/club/team', { lidId: lid.id, clubFuncties: functies, functieTeams: functies.includes('coach') || functies.includes('trainer') ? ploegen : [] })
        if (!r.ok) return toast('error', String(r.data.error ?? 'De functie is niet bewaard.'))
      }
      let document: MeegegevenDocument | null = null
      if (open && gegevensAnders) {
        const r = await stuur('/api/club/leden', { actie: 'opslaan', playerId: lid.id, ...v, ...alsLid, teamId: speelt ? ploeg || null : null, shirtNumber: speelt ? v.shirtNumber : '' })
        if (!r.ok) {
          if (functieAnders || rechtAnders) onBewaard()
          return toast('error', `${functieAnders || rechtAnders ? 'De gegevens zijn niet bewaard: ' : ''}${String(r.data.error ?? 'Bewaren mislukt.')}`)
        }
        document = (r.data.document ?? null) as MeegegevenDocument | null
      }
      if (kindAnders) {
        const r = await stuur('/api/club/leden', { actie: 'ouder', naam: `${v.voornaam} ${v.achternaam}`, email: v.email, kinderen })
        if (!r.ok) {
          onBewaard()
          return toast('error', `Bewaard, maar het kind is niet gekoppeld: ${String(r.data.error ?? 'fout')}`)
        }
      }
      if (open && bestand) {
        const vorm = new FormData()
        vorm.set('playerId', String(lid.id))
        vorm.set('bestand', await fotoKlaar(bestand))
        const r = await stuur('/api/club/leden/attest', vorm)
        if (!r.ok) {
          onBewaard()
          return toast('error', `Bewaard, maar het attest niet: ${String(r.data.error ?? 'fout')}`)
        }
      }
      toast('success', document ? `${v.voornaam} is nu speler.` : 'Bewaard.')
      onBewaard()
      if (document) return setNieuw({ id: lid.id, document })
      if (dan === 'volgende') onGa(1)
      else onSluit()
    } finally {
      setBezig(false)
    }
  }

  const geefLogin = async () => {
    setBezig(true)
    const r = await stuur('/api/club/leden', { actie: 'login', playerId: lid.id })
    setBezig(false)
    if (!r.ok) return toast('error', String(r.data.error ?? 'Dat lukte niet.'))
    onBewaard()
    if (r.data.gemaild) toast('success', `${v.voornaam} kreeg een mail om in te loggen.`)
    else if (r.data.link) setLink(String(r.data.link))
    else toast('success', `${v.voornaam} kan inloggen.`)
  }
  const deelLink = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Je login voor Krachtbal Live', url: link! })
      else {
        await navigator.clipboard.writeText(link!)
        toast('success', 'Link gekopieerd')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('error', 'Kopiëren lukte niet')
    }
  }

  const dienIn = async () => {
    setBezig(true)
    const r = await stuur('/api/club/leden', { actie: 'indienen', playerIds: [lid.id] })
    setBezig(false)
    const over = (r.data.overgeslagen as { reden: string }[] | undefined)?.[0]
    if (!r.ok || over) return toast('error', over?.reden ?? String(r.data.error ?? 'Indienen mislukt.'))
    toast('success', `${lid.naam} is ingediend.`)
    onBewaard()
    onSluit()
  }

  const veld = (k: 'voornaam' | 'achternaam' | 'birthDate' | 'shirtNumber' | 'medischeKeuringOp' | 'email', label: string, sleutels: string[], extra: Record<string, unknown> = {}) => {
    const leeg = sleutels.some((s) => mist.has(s))
    return (
      <label className={leeg ? 'mist' : undefined}>
        <span>
          {label}
          {leeg && <em>ontbreekt</em>}
        </span>
        <input value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} autoComplete="off" {...extra} />
      </label>
    )
  }

  const volgende = plaats && plaats.nr < plaats.van
  /** Wie we al kennen als ouder: ouders van andere leden, en volwassen leden met een adres. */
  const bekend = [
    ...ouders.map((o) => ({ naam: o.naam || o.email, email: o.email })),
    ...leden.filter((l) => l.email && (leeftijd(l.birthDate || null) ?? 0) >= 18 && !ouders.some((o) => o.email.toLowerCase() === l.email.toLowerCase())).map((l) => ({ naam: l.naam, email: l.email })),
  ]
  if (nieuw) {
    return (
      <FedDialoog titel={`${v.voornaam} is speler`} onClose={onSluit}>
        <div className="lp">
          <h3>Nu naar de dokter</h3>
          <MedischDocument lid={nieuw.id} naam={`${v.voornaam} ${v.achternaam}`} voornaam={v.voornaam} code={nieuw.document.code} gemaild={nieuw.document.gemaild} />
          <footer className="lp-voet">
            <button type="button" onClick={onSluit}>
              Klaar
            </button>
          </footer>
        </div>
      </FedDialoog>
    )
  }
  return (
    <FedDialoog titel={lid.naam} onClose={onSluit} breed>
      <div className="lp">
        {plaats && plaats.van > 1 && (
          <nav className="lp-blader" aria-label="Blader door de lijst">
            <button type="button" aria-label="Vorig lid" disabled={bezig || plaats.nr === 1} onClick={() => onGa(-1)}>
              <ChevronLeft size={20} aria-hidden />
            </button>
            <span>
              {plaats.nr} van {plaats.van}
            </span>
            <button type="button" aria-label="Volgend lid" disabled={bezig || !volgende} onClick={() => onGa(1)}>
              <ChevronRight size={20} aria-hidden />
            </button>
          </nav>
        )}

        <section>
          <h3>Functie</h3>
          <FunctieKeuze
            naam={lid.naam}
            functies={functies}
            ploegen={ploegen}
            teams={teams}
            bezig={bezig}
            speler={{ aan: speelt, vast: !open, zet: (aan) => setV((o) => ({ ...o, soort: !aan ? 'lid' : lid.soortLid === 'lid' ? 'wordt' : 'speler' })) }}
            alleenSpeler={!beheert}
            onZet={(f, p) => {
              setFuncties(f)
              setPloegen(p)
            }}
          />
        </section>

        {(functies.length > 0 || Boolean(rechten?.length)) && !lid.login && !link && <p className="lp-let">Gaat in zodra {v.voornaam || 'dit lid'} een login heeft.</p>}

        <fieldset disabled={!open || bezig}>
          <h3>
            Gegevens
            {!open && <small>Ligt bij de federatie</small>}
            {lid.registratieStatus === 'afgekeurd' && lid.afkeurReden && <small className="fout">Afgekeurd: {lid.afkeurReden}</small>}
          </h3>
          <div className="lp-velden">
            {veld('voornaam', 'Voornaam', ['voornaam'], { disabled: vast && Boolean(lid.voornaam) })}
            {veld('achternaam', 'Naam', ['naam'], { disabled: vast && Boolean(lid.achternaam) })}
            {veld('birthDate', 'Geboortedatum', ['geboortedatum'], { type: 'date', disabled: vast && Boolean(lid.birthDate) })}
            <div className={mist.has('geslacht') ? 'lp-veld mist' : 'lp-veld'} role="group" aria-label="Geslacht">
              <span>
                Geslacht
                {mist.has('geslacht') && <em>ontbreekt</em>}
              </span>
              <div className="lp-twee">
                {(['m', 'v'] as const).map((g) => (
                  <button key={g} type="button" aria-pressed={v.geslacht === g} disabled={vast && Boolean(lid.geslacht)} onClick={() => setV((o) => ({ ...o, geslacht: g }))}>
                    {g === 'm' ? 'Man' : 'Vrouw'}
                  </button>
                ))}
              </div>
            </div>
            {veld('email', 'E-mailadres', ['e-mailadres'], { type: 'email' })}
            {jong && <OuderVeld label="Ouder" waarde={v.ouderEmail} bekend={bekend} onZet={(x) => setV((o) => ({ ...o, ouderEmail: x }))} />}
            {jong && (v.ouderEmail || v.ouder2Email) && <OuderVeld label="Tweede ouder" waarde={v.ouder2Email} bekend={bekend} onZet={(x) => setV((o) => ({ ...o, ouder2Email: x }))} />}
          </div>

          {speelt && opties.length > 0 && (
            <>
              <h3>
                Ploeg
                {!ploeg && <small>Kies er één</small>}
              </h3>
              <div className="fk-tegels" role="group" aria-label="Ploeg">
                {opties.map((t) => (
                  <button key={t.id} type="button" aria-pressed={v.indeling === 'ploeg' && ploeg === t.id} onClick={() => setV((o) => ({ ...o, teamId: t.id, indeling: 'ploeg' }))}>
                    {t.naam}
                  </button>
                ))}
                {begin.indeling !== 'ploeg' && (
                  <button type="button" aria-pressed={v.indeling !== 'ploeg'} onClick={() => setV((o) => ({ ...o, teamId: begin.teamId, indeling: begin.indeling }))}>
                    {begin.indeling === 'vlinder' ? 'Vlinder' : 'Te verdelen'}
                  </button>
                )}
              </div>
              <div className="lp-velden lp-nr">{veld('shirtNumber', 'Rugnummer', [], { inputMode: 'numeric', placeholder: 'Vanzelf' })}</div>
            </>
          )}

          {speler && (
            <>
              <h3>Medische keuring</h3>
              <div className="lp-velden">
                {veld('medischeKeuringOp', 'Datum', ['keuringsdatum', 'geldige keuringsdatum'], { type: 'date' })}
                <label className={mist.has('doktersattest') ? 'mist' : undefined}>
                  <span>
                    Doktersattest
                    {mist.has('doktersattest') && <em>ontbreekt</em>}
                  </span>
                  <input type="file" accept={ATTEST_ACCEPT} onChange={(e) => setBestand(e.target.files?.[0] ?? null)} />
                </label>
              </div>
            </>
          )}
        </fieldset>

        {volwassen && v.email.trim() && (
          <section>
            <h3>Ouder van</h3>
            <KinderKiezen leden={leden} gekozen={kinderen} onZet={setKinderen} bezig={bezig} behalve={lid.id} />
          </section>
        )}

        {beheert && rechten && (
          <details className="lp-rechten">
            <summary>
              <h3>Rechten</h3>
              <span>{rechtenZin(rechten) || 'Geen'}</span>
              <ChevronDown size={20} aria-hidden />
            </summary>
            <RechtenKeuze voor={lid.naam} aan={rechten} kan={kan} bezig={bezig} onZet={(r, aan) => setRechten(aan ? [...rechten, r] : rechten.filter((x) => x !== r))} />
          </details>
        )}

        {link && (
          <button type="button" className="lp-deel" onClick={() => void deelLink()}>
            <Send size={18} aria-hidden /> Stuur {v.voornaam} de link om in te loggen
          </button>
        )}

          <div className="lp-meer">
            {(lid.login || lid.ouder) && (
              <Link href={`/berichten?met=${lid.id}`}>
                <MessageCircle size={17} aria-hidden /> Bericht
              </Link>
            )}
            {beheert && !lid.login && !link && lid.email && (
              <button type="button" disabled={bezig} onClick={() => void geefLogin()}>
                <KeyRound size={17} aria-hidden /> Geef een login
              </button>
            )}
            <Link href={`/lid/${lid.id}`}>
              <IdCard size={17} aria-hidden /> Ledenfiche
            </Link>
            {lid.attestUrl && (
              <a href={lid.attestUrl} target="_blank" rel="noopener noreferrer">
                <FileText size={17} aria-hidden /> Attest bekijken
              </a>
            )}
            {lid.soortLid !== 'lid' && (
              <>
                <button type="button" onClick={() => void stuurDoor(documentUrl(lid.id), documentTitel(v.voornaam))}>
                  <Send size={17} aria-hidden /> Medisch document doorsturen
                </button>
                <button type="button" onClick={() => drukAf(documentUrl(lid.id))}>
                  <Printer size={17} aria-hidden /> Medisch document afdrukken
                </button>
              </>
            )}
            {beheert && lid.login && <Herstellink userId={lid.login.id} email={lid.login.email} chipClassName="cl-btn" label="Nieuw wachtwoord" />}
            {beheert && lid.ouder && <Herstellink userId={lid.ouder.id} email={lid.ouder.email} chipClassName="cl-btn" label="Wachtwoord ouder" />}
          </div>

        <footer className="lp-voet">
          {open && !anders && mist.size === 0 && speler && lid.kanIndienen ? (
            <button type="button" className="hoofd" disabled={bezig} onClick={() => void dienIn()}>
              <Send size={18} aria-hidden /> Indienen bij de federatie
            </button>
          ) : (
            <button type="button" className="hoofd" disabled={bezig || !anders} onClick={() => void bewaar(volgende ? 'volgende' : 'sluit')}>
              {bezig ? 'Bezig…' : volgende ? 'Bewaar en volgende' : 'Bewaar'}
            </button>
          )}
          {volgende && anders && (
            <button type="button" disabled={bezig} onClick={() => void bewaar('sluit')}>
              Bewaar
            </button>
          )}
        </footer>
      </div>
    </FedDialoog>
  )
}
