import Link from 'next/link'

import Ic from '@/components/Ic'
import { KaartenOpladen } from '@/components/KaartenOpladen'
import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { attestenLijst } from '@/lib/attest-server'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { FederatieAlleen } from '../FederatieAlleen'
import { AttestenNakijken } from './AttestenNakijken'
import '../federatie-tools.css'
import '../../wedstrijdblad.css'
import './attesten.css'

export const dynamic = 'force-dynamic'

// Medische attesten ter nakijken (lib/attest.ts): wat het systeem niet vanzelf kon goedkeuren — een blanco
// attest (het lid nog te zoeken), een foto zonder QR, een onduidelijk vakje. Goedkeuren zet de keuring van het
// lid; afkeuren met een reden. Het lid, de ouders en de club krijgen telkens een melding.
export default async function AttestenPage({ searchParams }: { searchParams: Promise<{ toon?: string }> }) {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Medische attesten" />
  const toon = (await searchParams).toon === 'afgekeurd' ? 'afgekeurd' : 'nakijken'
  const payload = await getPayloadClient()
  const lijst = await attestenLijst(payload, toon, toon === 'afgekeurd' ? 50 : 200)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <h1 className="page-title"><Ic>🩺</Ic> Medische kaarten</h1>

        {toon === 'nakijken' && (
          <section className="wb-card" style={{ marginBottom: 18 }}>
            <h2><Ic>📷</Ic> Kaarten opladen</h2>
            <p className="wb-sub">Meer tegelijk mag, ook een PDF. Zonder leesbare QR-code komt een kaart bij Ter nakijken.</p>
            <KaartenOpladen />
          </section>
        )}

        <h2 style={{ margin: '0 0 6px' }}>{toon === 'nakijken' ? `Ter nakijken (${lijst.length})` : 'Recent afgekeurd'}</h2>
        <div className="wb-btn-row" style={{ margin: '0 0 14px' }}>
          {toon === 'nakijken' ? (
            <Link className="wb-btn" href="/beheer/attesten?toon=afgekeurd">
              Recent afgekeurd
            </Link>
          ) : (
            <Link className="wb-btn" href="/beheer/attesten">
              Ter nakijken
            </Link>
          )}
          <a className="wb-btn" href="/api/attest/blanco" target="_blank" rel="noopener">
            <Ic>🖨️</Ic> Blanco kaart
          </a>
          <Link className="wb-btn" href="/beheer/leden">
            <Ic>🖨️</Ic> Kaart van een lid (ledenregister)
          </Link>
          <Link className="wb-btn" href="/attest">
            <Ic>🔗</Ic> Publieke link
          </Link>
        </div>
        {lijst.length === 0 ? (
          <p className="empty"><Ic>{toon === 'nakijken' ? 'Niets na te kijken. ✅' : 'Geen afgekeurde attesten.'}</Ic></p>
        ) : (
          <AttestenNakijken lijst={lijst} vandaag={dateStrBE()} alleenLezen={toon !== 'nakijken'} />
        )}
      </div>
    </>
  )
}
