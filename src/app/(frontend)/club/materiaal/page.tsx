import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { materiaalClub, materiaalVan } from '@/lib/materiaal'
import { getPayloadClient } from '@/lib/payload-client'
import { MateriaalLijst } from './MateriaalLijst'
import './materiaal.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Materiaal — Krachtbal Live' }

export default async function MateriaalPage() {
  const payload = await getPayloadClient()
  const club = await materiaalClub(payload, await getAuthUser())
  const [lijst, spelers] =
    club == null
      ? [[], { docs: [] }]
      : await Promise.all([
          materiaalVan(payload, club),
          payload.find({ collection: 'players', where: { and: [{ 'team.club': { equals: club } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }] }, select: { name: true }, sort: 'name', depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
        ])
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Materiaal</h1>
        {club == null ? <p className="empty">Enkel voor de staf en coaches van een club.</p> : <MateriaalLijst lijst={lijst} spelers={spelers.docs.map((p) => ({ id: Number(p.id), naam: String(p.name ?? '') }))} />}
      </div>
    </>
  )
}
