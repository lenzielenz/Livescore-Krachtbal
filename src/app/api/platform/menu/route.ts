import { getAuthUser } from '@/lib/auth-user'
import { kopMenu } from '@/lib/kop-menu'
import { blokkenVoor } from '@/lib/platform-server'

export const dynamic = 'force-dynamic'

// Het persoonlijke deel van het Meer-menu in de sitekop (components/SiteHeader.tsx). De kop staat ook op
// pagina's buiten het platform en is een client-component, dus haalt hij dit zelf op. Enkel ingangen van de
// gebruiker zelf; in kijkmodus die van een gewoon lid (getAuthUser).
//   GET → { menu: KopMenu | null }   (null = niet ingelogd)
export async function GET() {
  const user = await getAuthUser()
  const menu = user ? kopMenu(user, await blokkenVoor(user)) : null
  return Response.json({ menu }, { headers: { 'Cache-Control': 'private, no-store' } })
}
