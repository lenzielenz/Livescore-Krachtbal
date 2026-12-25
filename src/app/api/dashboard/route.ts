import { leesTegels, teBewaren } from '@/lib/dashboard'
import { mijnCatalogus } from '@/lib/dashboard-server'
import { blokkenVoor } from '@/lib/platform-server'
import { postRoute } from '@/lib/route-uitkomst'

// Mijn eigen Start. POST { tegels: [{ k, g }] } bewaart de indeling, { tegels: null } zet de standaard terug.
export const POST = postRoute(async ({ payload, user, b }) => {
  let data = null
  if (b.tegels !== null) {
    const { keuzes } = await mijnCatalogus(payload, user, await blokkenVoor(user))
    const tegels = leesTegels(b.tegels, keuzes)
    if (!tegels) return null
    data = teBewaren(tegels, keuzes, (user as { dashboard?: unknown }).dashboard)
  }
  await payload.update({ collection: 'users', id: user.id, data: { dashboard: data }, depth: 0, overrideAccess: true })
  return { ok: true }
})
