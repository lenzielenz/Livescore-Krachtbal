import { SiteHeader } from '@/components/SiteHeader'
import { clubKeuzes } from '@/lib/club-keuzes'
import { getPayloadClient } from '@/lib/payload-client'
import { Suspense } from 'react'

import { actieveDiensten } from '@/lib/oauth'
import { OAuthKnoppen } from '../inloggen/OAuthKnoppen'
import { RegisterForm } from './RegisterForm'
import '../inloggen/inloggen.css'
import '../wedstrijdblad.css'

export const dynamic = 'force-dynamic'

// Publieke supporter-registratie: een gratis account om wedstrijden mee te volgen.
export default async function RegistrerenPage() {
  const payload = await getPayloadClient()
  const clubs = await clubKeuzes(payload)

  return (
    <>
      <SiteHeader active={null} />
      <div className="site">
        <h1 className="page-title">
          <span className="brand">Registreren</span>
        </h1>
        <p className="wb-intro">Gratis. Bij geen club? Kies “alleen supporter”.</p>
        <div style={{ maxWidth: 420 }}>
          <Suspense fallback={null}>
            <OAuthKnoppen diensten={actieveDiensten()} />
          </Suspense>
        </div>
        <RegisterForm clubs={clubs} />
      </div>
    </>
  )
}
