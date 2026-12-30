import { SiteHeader } from '@/components/SiteHeader'
import { attestenVanClub } from '@/lib/attest-club'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { getPayloadClient } from '@/lib/payload-client'
import { AttestenClub } from './AttestenClub'
import '../lidgeld/lidgeld.css'
import './attesten.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Medische attesten' }

// De medische attesten van de club. Met de persoonlijke QR van een lid gaat een ingescand blad rechtstreeks naar de
// federatie. Een blanco blad komt hier: de verantwoordelijke zegt van wie het is, en dan gaat het door (lib/attest-club.ts).
export default async function ClubAttestenPage() {
  const club = clubMet(await getAuthUser(), 'leden')
  if (club == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site">
          <h1 className="page-title">Medische attesten</h1>
          <p className="empty">Enkel voor de staf van een club.</p>
        </div>
      </>
    )
  }
  const payload = await getPayloadClient()
  const stand = await attestenVanClub(payload, club)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Medische attesten</h1>
        <AttestenClub club={club} {...stand} />
      </div>
    </>
  )
}
