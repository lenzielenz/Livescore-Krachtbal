import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { clubLidgelden, instellingen } from '@/lib/lidgeld-server'
import { getPayloadClient } from '@/lib/payload-client'
import { huidigSeizoen } from '@/lib/uitlening'
import { Lidgeld } from './Lidgeld'
import './lidgeld.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lidgeld — Krachtbal Live' }

export default async function LidgeldPage() {
  const club = clubMet(await getAuthUser(), 'geld')
  const payload = await getPayloadClient()
  const { label } = await huidigSeizoen(payload)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Lidgeld <span className="brand">{label}</span></h1>
        {club == null ? <p className="empty">Enkel voor de staf van een club.</p> : <Lidgeld rijen={await clubLidgelden(payload, club, label)} inst={await instellingen(payload, club)} />}
      </div>
    </>
  )
}
