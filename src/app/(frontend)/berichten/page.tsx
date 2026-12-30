import { redirect } from 'next/navigation'
import { Suspense } from 'react'

import { KiesClub } from '@/components/KiesClub'
import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { hoortErbij, overzicht, schrijftPersonen } from '@/lib/berichten'
import { clubKeuzes } from '@/lib/club-keuzes'
import { getPayloadClient } from '@/lib/payload-client'
import { Berichten } from './Berichten'
import './berichten.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Berichten — krachtbal.live' }

// Berichten: links je gesprekken en wie online is, rechts het gesprek. Op een gsm één van de twee. Wie nog geen club
// koos, kiest die hier: dan leest hij meteen mee.
export default async function BerichtenPage() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/berichten')
  const payload = await getPayloadClient()
  const [gesprekken, ik, mag, personen] = await Promise.all([
    overzicht(payload, user),
    payload.find({ collection: 'chat-aanwezig', where: { user: { equals: user.id } }, depth: 0, limit: 1, overrideAccess: true }),
    hoortErbij(payload, user),
    schrijftPersonen(payload, user),
  ])
  return (
    <>
      <SiteHeader />
      {mag ? (
        <Suspense>
          <Berichten mij={Number(user.id)} begin={gesprekken} stilBegin={Boolean(ik.docs[0]?.stil)} personen={personen} />
        </Suspense>
      ) : (
        <div className="site">
          <h1 className="page-title">Berichten</h1>
          <KiesClub clubs={await clubKeuzes(payload)} />
        </div>
      )}
    </>
  )
}
