import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { mailKlaar } from '@/lib/mail'
import { abonneeLijst, mijnBrieven } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'
import { Brieven } from './Brieven'
import '../../hub/hub.css'
import '../../info/info.css'
import '../../documenten/documenten.css'
import '../redactie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuwsbrief — Krachtbal Live' }

export default async function NieuwsbriefRedactie() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/redactie/nieuwsbrief')
  const r = redactieVan(user)
  if (!r) redirect('/nieuwsbrief')
  const payload = await getPayloadClient()
  const [brieven, fed, club] = await Promise.all([mijnBrieven(payload, r), r.fed ? abonneeLijst(payload, null) : null, r.club != null ? abonneeLijst(payload, r.club) : null])
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Brieven brieven={brieven} lijsten={[...(fed ? [{ van: 'federatie', naam: 'Federatie', rijen: fed }] : []), ...(club ? [{ van: 'club', naam: 'Mijn club', rijen: club }] : [])]} mail={mailKlaar()} />
      </div>
    </>
  )
}
