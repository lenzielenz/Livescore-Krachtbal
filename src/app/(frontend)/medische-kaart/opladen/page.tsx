import Link from 'next/link'

import Ic from '@/components/Ic'
import { KaartenOpladen } from '@/components/KaartenOpladen'
import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Medische kaarten opladen' }

// Een stapel ingevulde medische kaarten in één keer opladen (club of federatie): de QR op elke kaart
// zegt bij welk lid ze hoort (lib/medische-kaart-server.ts → kaartenOpladen).
export default async function KaartenOpladenPagina() {
  const me = await getAuthUser()
  const mag = me && (isFederationLevel(me) || hasRole(me, 'club-beheerder', 'club-medewerker'))
  return (
    <>
      <SiteHeader active={me && isFederationLevel(me) ? 'federatie' : undefined} />
      <div className="site kq">
        <h1 className="page-title"><Ic>📷</Ic> Medische kaarten opladen</h1>
        {!me ? (
          <p className="wb-sub">
            <Link href="/inloggen?next=/medische-kaart/opladen">Log in</Link> om kaarten op te laden.
          </p>
        ) : !mag ? (
          <p className="wb-sub">Enkel voor de club en de federatie. Je eigen kaart: <Link href="/profiel">Mijn profiel</Link></p>
        ) : (
          <section className="wb-card">
            <p className="wb-sub">Kies alle foto&apos;s tegelijk. De QR-code zegt bij welk lid{isFederationLevel(me) ? '' : ' van je club'} ze horen.</p>
            <KaartenOpladen />
          </section>
        )}
      </div>
    </>
  )
}
