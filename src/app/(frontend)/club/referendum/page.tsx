import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { getPayloadClient } from '@/lib/payload-client'
import { clubsVoor, dagVoluit, lopendeRonde } from '@/lib/referendum-server'
import { Namen } from '../../referendum/Namen'
import { Stemmen } from '../../referendum/Stemmen'
import '../../referendum/referendum.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Speler van het jaar — krachtbal.live' }

// Het referendum in het clubplatform (lib/referendum.ts): vraagt de federatie namen, dan geeft de club ze hier door. Loopt
// het stemmen, dan stemt hier wie zelf meedoet.
export default async function ClubReferendumPage() {
  const payload = await getPayloadClient()
  const [user, ronde] = await Promise.all([getAuthUser(), lopendeRonde(payload)])
  const club = clubMet(user, 'leden')
  const geeftDoor = ronde?.status === 'doorgeven' && club != null && (await clubsVoor(payload, ronde)).some((c) => c.id === club)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Speler van het jaar {ronde && <span className="brand">{ronde.seizoen}</span>}</h1>
        {geeftDoor && <p className="rf-tot">Geef {ronde.aantalNamen} namen door{ronde.doorgevenTot && `, tot en met ${dagVoluit(ronde.doorgevenTot)}`}</p>}
        {geeftDoor ? <Namen /> : <Stemmen />}
      </div>
    </>
  )
}
