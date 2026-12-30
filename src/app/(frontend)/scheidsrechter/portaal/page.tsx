
import { Banknote, CalendarCheck, ChevronRight, ClipboardList, GraduationCap, Hand, MapPinned, QrCode, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel, userOfficialId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { personalCode, personalQrValue } from '@/lib/referee-credentials'
import { isSupportersMode } from '@/lib/score-mode'
import { seizoenStartJaar } from '@/lib/registratie'
import { LEEG_PROFIEL } from '@/lib/scheidsrechter-planning'
import { portaal } from '@/lib/sr-aanduiding'
import { laadProfielen } from '@/lib/sr-beschikbaarheid-server'
import { mijnLoopbaan } from '@/lib/sr-loopbaan-server'
import { formatEuro } from '@/lib/vergoeding'
import { buildKwitantieData } from '@/lib/vergoeding-data'
import { Beschikbaarheid } from './Beschikbaarheid'
import { MijnFluiten, VrijFluiten } from './Fluiten'
import { MijnDossier } from './MijnDossier'
import { MijnProfiel } from './MijnProfiel'
import { laadMijnBeschikbaarheid } from './laad-beschikbaarheid'
import { RefereeLogin } from './RefereeLogin'
import { RefereePortal } from './RefereePortal'
import './beschikbaarheid.css'
import './fluiten.css'
import './referee-matches.css'
import '../../wedstrijdblad.css'

export const dynamic = 'force-dynamic'

// Het scheidsrechtersportaal, in tabbladen (in plaats van alles onder elkaar):
//   Mijn wedstrijden (standaard) — jouw komende en net gespeelde wedstrijden, met "Open wedstrijdblad"
//   Beschikbaarheid              — per speelweekend aantikken wanneer je kan fluiten
//   Vrije wedstrijden            — zelf een wedstrijd zonder scheidsrechter opnemen
//   Profiel                      — hoe je komt, van waar, en hoe ver of bij welke clubs je wil fluiten
//   Dossier                      — je opleiding, brevet en evaluaties; wie jij als begeleider beoordeelt
//   Mijn QR                      — je persoonlijke QR (+ code) om een wedstrijd vrij te geven; tijdelijke QR bij ziekte
//   Vergoedingen                 — je kwitantie
// Verdelen over alle wedstrijden gebeurt op /beheer/scheidsrechters.
type PortaalTab = 'mijn' | 'beschikbaar' | 'vrij' | 'profiel' | 'dossier' | 'qr' | 'vergoedingen'
const TAB_LABEL: Record<PortaalTab, [LucideIcon, string]> = {
  mijn: [ClipboardList, 'Mijn'],
  beschikbaar: [CalendarCheck, 'Wanneer'],
  vrij: [Hand, 'Vrij'],
  profiel: [MapPinned, 'Profiel'],
  dossier: [GraduationCap, 'Dossier'],
  qr: [QrCode, 'QR'],
  vergoedingen: [Banknote, 'Geld'],
}
const TABS = Object.keys(TAB_LABEL) as PortaalTab[]

const GEEN_DOSSIER = <p className="wb-intro">Je account is nog niet gekoppeld aan een scheidsrechtersdossier. Vraag het aan de federatie.</p>

export default async function RefereePortaalPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const payload = await getPayloadClient()
  const user = await getAuthUser()

  const isReferee = hasRole(user, 'scheidsrechter') || isFederationLevel(user)
  const supportersMode = await isSupportersMode(payload)
  if (!user || !isReferee) {
    return (
      <>
        <SiteHeader active="scheidsrechters" />
        <div className="site ref-portal">
          <h1 className="page-title">
            <span className="brand">Scheidsrechter</span>
          </h1>
          <RefereeLogin />
        </div>
      </>
    )
  }
  const gevraagd = (await searchParams).tab
  if (gevraagd === 'alle') redirect('/beheer/scheidsrechters')
  const tab: PortaalTab = TABS.find((t) => t === gevraagd) ?? 'mijn'
  const officialId = userOfficialId(user)
  const myOfficialId = officialId != null ? Number(officialId) : null

  let inhoud: React.ReactNode = null
  if (tab === 'mijn' || tab === 'vrij') {
    if (myOfficialId == null) inhoud = GEEN_DOSSIER
    else {
      const p = await portaal(payload, myOfficialId)
      const profiel = tab === 'mijn' ? (await laadProfielen(payload)).get(myOfficialId) : null
      inhoud =
        tab === 'mijn' ? (
          <>
            {!profiel?.vervoer && (
              <Link href="/scheidsrechter/portaal?tab=profiel" className="fl-nu">
                <MapPinned size={22} aria-hidden />
                <span>
                  <b>Vul je profiel in</b>
                  <small>Hoe kom je, en hoe ver wil je gaan?</small>
                </span>
                <ChevronRight size={20} aria-hidden />
              </Link>
            )}
            <MijnFluiten lijst={p.mijn} />
          </>
        ) : (
          <VrijFluiten lijst={p.vrij} />
        )
    }
  } else if (tab === 'beschikbaar') {
    inhoud = myOfficialId == null ? GEEN_DOSSIER : <Beschikbaarheid {...(await laadMijnBeschikbaarheid(myOfficialId))} />
  } else if (tab === 'profiel') {
    if (myOfficialId == null) inhoud = GEEN_DOSSIER
    else {
      const [profielen, clubs] = await Promise.all([
        laadProfielen(payload),
        payload.find({ collection: 'clubs', where: { analyseOnly: { not_equals: true } }, select: { name: true, plaats: true, lat: true, lng: true }, sort: 'name', depth: 0, limit: 1000, pagination: false, overrideAccess: true }),
      ])
      // Enkel wat van hemzelf is: de interne notitie en de clubs die de verantwoordelijke uitsluit, blijven daar.
      const { vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag } = profielen.get(myOfficialId) ?? LEEG_PROFIEL
      inhoud = (
        <MijnProfiel
          begin={{ vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag }}
          clubs={clubs.docs.map((c) => ({ id: Number(c.id), naam: String(c.name ?? ''), plaats: String(c.plaats ?? ''), lat: c.lat ?? null, lng: c.lng ?? null }))}
        />
      )
    }
  } else if (tab === 'dossier') {
    inhoud = myOfficialId == null ? GEEN_DOSSIER : <MijnDossier begin={await mijnLoopbaan(payload, myOfficialId)} />
  } else if (tab === 'qr') {
    if (officialId == null) {
      inhoud = GEEN_DOSSIER
    } else {
      const official = await payload.findByID({ collection: 'officials', id: officialId, depth: 0 }).catch(() => null)
      const secret = process.env.PAYLOAD_SECRET || ''
      inhoud = (
        <RefereePortal naam={(official?.name as string) ?? (user.name as string) ?? 'Scheidsrechter'} qrValue={personalQrValue(secret, officialId)} code={personalCode(secret, officialId)} />
      )
    }
  } else {
    const start = `${seizoenStartJaar(new Date())}-08-01`
    const b = myOfficialId == null ? null : (await buildKwitantieData(payload, myOfficialId, start)).berekening
    inhoud = !b ? (
      GEEN_DOSSIER
    ) : (
      <section className="fl-geld">
        <h2>Dit seizoen</h2>
        <strong>{formatEuro(b.totaal)}</strong>
        <dl>
          <div>
            <dt>{b.aantalWedstrijden === 1 ? '1 wedstrijd' : `${b.aantalWedstrijden} wedstrijden`}</dt>
            <dd>{formatEuro(b.wedstrijdvergoeding)}</dd>
          </div>
          <div>
            <dt>{b.km} km</dt>
            <dd>{formatEuro(b.kmVergoeding)}</dd>
          </div>
        </dl>
        <Link href="/vergoedingen" className="wb-btn wb-btn-primary">
          Kwitantie opmaken
        </Link>
      </section>
    )
  }

  return (
    <>
      <SiteHeader active="scheidsrechters" />
      <div className="site ref-portal">
        <h1 className="page-title">
          Scheidsrechter <span className="brand">·</span> {String(user.name ?? '')}
        </h1>
        <nav className="ctabs sr-tabs" aria-label="Onderdelen van het portaal">
          {/* Bij vrije livescore geeft niemand een wedstrijd vrij: dan is de QR-code nergens voor nodig. */}
          {TABS.filter((t) => t !== 'qr' || !supportersMode).map((t) => {
            const Icoon = TAB_LABEL[t][0]
            return (
            <Link key={t} href={t === 'mijn' ? '/scheidsrechter/portaal' : `/scheidsrechter/portaal?tab=${t}`} className={`ctab${t === tab ? ' actief' : ''}`} aria-current={t === tab ? 'page' : undefined}>
              <span className="ctab-icoon" aria-hidden>
                <Icoon size={20} />
              </span>
              <span className="ctab-tekst">{TAB_LABEL[t][1]}</span>
            </Link>
            )
          })}
        </nav>
        {inhoud}
      </div>
    </>
  )
}
