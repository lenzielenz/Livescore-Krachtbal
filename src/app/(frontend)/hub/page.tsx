import { SiteHeader } from '@/components/SiteHeader'
import { indeling } from '@/lib/dashboard'
import { mijnCatalogus } from '@/lib/dashboard-server'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnPlatform } from '@/lib/platform-server'
import { Dashboard, type Inhoud } from './Dashboard'
import { tegelInhoud } from './tegels'
import './hub.css'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Mijn Krachtbal — Krachtbal Live' }

// Start: het eigen dashboard. Wat erop kan en wat de standaard is, staat in lib/dashboard.ts; wat elke
// levende tegel toont in tegels.tsx. Ook zonder account te openen, dan met de standaard.
export default async function HubPage() {
  const { user, blokken } = await mijnPlatform()
  const payload = await getPayloadClient()
  const { keuzes, soorten } = await mijnCatalogus(payload, user, blokken)
  const { tegels, eigen } = indeling((user as { dashboard?: unknown } | null)?.dashboard, keuzes)
  const ken = new Map(keuzes.map((t) => [t.k, t]))
  const inhoud: Inhoud = Object.fromEntries(
    await Promise.all(tegels.filter((t) => !ken.get(t.k)?.href).map(async (t) => [t.k, await tegelInhoud(t.k, { payload, me: user, blokken })] as const)),
  )
  return (
    <>
      <SiteHeader />
      <div className="site hub">
        <Dashboard begin={tegels} eigen={eigen} keuzes={keuzes} inhoud={inhoud} soorten={soorten} magKiezen={user != null} />
      </div>
    </>
  )
}
