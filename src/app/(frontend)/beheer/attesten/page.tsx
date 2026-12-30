import Link from 'next/link'

import Ic from '@/components/Ic'
import { KaartenOpladen } from '@/components/KaartenOpladen'
import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { attestenLijst, attestenTeBeoordelen } from '@/lib/attest-server'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { FederatieAlleen } from '../FederatieAlleen'
import { AttestenNakijken } from './AttestenNakijken'
import '../federatie-tools.css'
import '../../wedstrijdblad.css'
import './attesten.css'

export const dynamic = 'force-dynamic'

const TABS = [
  { sleutel: 'nakijken', titel: 'Na te kijken' },
  { sleutel: 'club', titel: 'Bij de clubs' },
  { sleutel: 'afgekeurd', titel: 'Afgekeurd' },
] as const

// Medische attesten ter nakijken (lib/attest.ts): wat het systeem niet vanzelf kon goedkeuren. Goedkeuren zet de keuring
// van het lid; afkeuren met een reden. Het lid, de ouders en de club krijgen telkens een melding. Een blanco attest ligt
// eerst bij de club; blijft het daar liggen, dan kan de federatie het onder "Bij de clubs" zelf afwerken.
export default async function AttestenPage({ searchParams }: { searchParams: Promise<{ toon?: string }> }) {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Medische attesten" />
  const gevraagd = (await searchParams).toon
  const toon = TABS.find((t) => t.sleutel === gevraagd)?.sleutel ?? 'nakijken'
  const payload = await getPayloadClient()
  const [lijst, nakijken, bijClubs] = await Promise.all([attestenLijst(payload, toon, toon === 'afgekeurd' ? 50 : 200), attestenTeBeoordelen(payload), attestenTeBeoordelen(payload, 'club')])
  const aantal = { nakijken, club: bijClubs, afgekeurd: null }
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <h1 className="page-title">Medische attesten</h1>
        <div className="an-boven">
          <KaartenOpladen metDatum />
          <a className="wb-btn" href="/api/attest/blanco" target="_blank" rel="noopener">
            <Ic>🖨️</Ic> Blanco attest
          </a>
          <Link className="wb-btn" href="/beheer/leden">
            <Ic>🖨️</Ic> Attest van een lid
          </Link>
        </div>
        <nav className="an-tabs" aria-label="Welke attesten">
          {TABS.map((t) => (
            <Link key={t.sleutel} href={t.sleutel === 'nakijken' ? '/beheer/attesten' : `/beheer/attesten?toon=${t.sleutel}`} aria-current={toon === t.sleutel ? 'page' : undefined}>
              {t.titel} {aantal[t.sleutel] != null && <b>{aantal[t.sleutel]}</b>}
            </Link>
          ))}
        </nav>
        {lijst.length === 0 ? <p className="empty">Niets.</p> : <AttestenNakijken lijst={lijst} vandaag={dateStrBE()} alleenLezen={toon === 'afgekeurd'} />}
      </div>
    </>
  )
}
