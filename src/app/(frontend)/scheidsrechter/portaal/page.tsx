
import { Banknote, CalendarCheck, ClipboardList, GraduationCap, Hand, QrCode, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel, userOfficialId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { personalCode, personalQrValue } from '@/lib/referee-credentials'
import { isSupportersMode } from '@/lib/score-mode'
import { portaal } from '@/lib/sr-aanduiding'
import { mijnLoopbaan } from '@/lib/sr-loopbaan-server'
import { Beschikbaarheid } from './Beschikbaarheid'
import { MijnFluiten, VrijFluiten } from './Fluiten'
import { MijnDossier } from './MijnDossier'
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
//   Dossier                      — je opleiding, brevet en evaluaties; wie jij als begeleider beoordeelt
//   Mijn QR                      — je persoonlijke QR (+ code) om een wedstrijd vrij te geven; tijdelijke QR bij ziekte
//   Vergoedingen                 — je kwitantie
// Verdelen over alle wedstrijden gebeurt op /beheer/scheidsrechters.
type PortaalTab = 'mijn' | 'beschikbaar' | 'vrij' | 'dossier' | 'qr' | 'vergoedingen'
const TAB_LABEL: Record<PortaalTab, [LucideIcon, string]> = {
  mijn: [ClipboardList, 'Mijn'],
  beschikbaar: [CalendarCheck, 'Wanneer'],
  vrij: [Hand, 'Vrij'],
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
  const loggedIn = Boolean(user && isReferee)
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
      inhoud = tab === 'mijn' ? <MijnFluiten lijst={p.mijn} /> : <VrijFluiten lijst={p.vrij} />
    }
  } else if (tab === 'beschikbaar') {
    inhoud = myOfficialId == null ? GEEN_DOSSIER : <Beschikbaarheid {...(await laadMijnBeschikbaarheid(myOfficialId))} />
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
    inhoud = (
      <section className="wb-card">
        <h2>Vergoedingen</h2>
        <p className="wb-sub">Je kwitantie bundelt al je gefloten wedstrijden van een periode: €13 per wedstrijd plus de kilometers.</p>
        <Link href="/vergoedingen" className="wb-btn wb-btn-primary">
          <Ic>💶</Ic> Kwitantie opmaken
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
        {/* Staat het platform op vrije livescore, dan geeft niemand nog een wedstrijd vrij. Zeg dat hier: de
            aanduiding en de vergoedingen blijven, het akkoord en de QR-code niet. */}
        {loggedIn && supportersMode && (
          <p className="wb-intro">
            <strong>Vrije livescore staat aan.</strong> Je QR-code is nu niet nodig om een wedstrijd te starten.
          </p>
        )}
        <nav className="ctabs sr-tabs" aria-label="Onderdelen van het portaal">
          {TABS.map((t) => {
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
