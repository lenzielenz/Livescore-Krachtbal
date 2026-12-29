import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { zakenLijst } from '@/lib/tucht-server'
import { Zaken } from '../beheer/tucht/Zaken'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tucht — Krachtbal Live' }

/** De tuchtzaken van jezelf, je kind of je club. Niemand anders ziet ze. */
export default async function MijnTuchtPage() {
  const me = await getAuthUser()
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        {me ? (
          <Zaken rijen={await zakenLijst(await getPayloadClient(), me as never, false)} fed={false} />
        ) : (
          <p className="empty">
            <Link href="/inloggen?next=/tucht">Log in</Link>
          </p>
        )}
      </div>
    </>
  )
}
