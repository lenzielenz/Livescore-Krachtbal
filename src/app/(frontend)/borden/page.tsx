import { SquareKanban } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { SOORT_NAAM } from '@/lib/bord'
import { bordSoorten, mijnBorden } from '@/lib/borden'
import { getPayloadClient } from '@/lib/payload-client'
import { BordMaken } from './BordMaken'
import '../hub/hub.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Borden — Krachtbal Live' }

// Alle kanbanborden waar je bij kan: van jezelf, van je club en van de federatie.
export default async function BordenPage() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/borden')
  const borden = await mijnBorden(await getPayloadClient(), user)
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Borden</h1>
        <div style={{ marginTop: 14 }}>
          <BordMaken soorten={bordSoorten(user)} />
        </div>
        <div className="db" style={{ marginTop: 14 }}>
          {borden.map((b) => (
            <div key={b.id} className="db-tegel m">
              <Link href={`/borden/${b.id}`} className="db-kaart">
                <span className="db-rij">
                  <SquareKanban size={22} aria-hidden />
                  <span>
                    {b.naam}
                    <small>{SOORT_NAAM[b.soort]}</small>
                  </span>
                </span>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
