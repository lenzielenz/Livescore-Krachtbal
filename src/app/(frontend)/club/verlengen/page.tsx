import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { clubBeeld, seizoenen } from '@/lib/verlengen'
import { Verlengen } from './Verlengen'
import '../lidgeld/lidgeld.css'
import './verlengen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Wie blijft? — Krachtbal Live' }

// Bestaande leden bevestigen dat ze blijven (lib/verlengen.ts), en wie wil de club helpen?
export default async function VerlengenPage() {
  const club = clubMet(await getAuthUser(), 'leden')
  const payload = await getPayloadClient()
  if (club == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site"><h1 className="page-title">Wie blijft?</h1><p className="empty">Enkel voor de staf van een club.</p></div>
      </>
    )
  }
  const [beeld, keuze, teams] = await Promise.all([
    clubBeeld(payload, club),
    seizoenen(payload),
    payload.find({ collection: 'teams', where: { club: { equals: club } }, select: { name: true, reeks: true }, depth: 0, limit: 300, pagination: false, overrideAccess: true }),
  ])
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Wie blijft? {beeld.vraag && <span className="brand">{beeld.vraag.seizoen}</span>}</h1>
        <Verlengen beeld={beeld} seizoenen={keuze} ploegen={Object.fromEntries(teams.docs.map((t) => [Number(t.id), t.reeks ? reeksNaam(t.reeks) : String(t.name ?? '')]))} />
      </div>
    </>
  )
}
