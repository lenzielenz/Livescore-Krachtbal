import type { ReactNode } from 'react'

import { hasRole, isFederationLevel, userClubId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { clubNavVoor, clubRolLabel, clubShellRechten } from '@/lib/club-nav'
import { navVoor } from '@/lib/federatie-nav'
import { getPayloadClient } from '@/lib/payload-client'
import { FedShell } from './FedShell'

// Wie krijgt het werkplatform met zijbalk om de pagina heen?
//   federatie of admin                          → het federatieplatform (lib/federatie-nav.ts)
//   clubstaf, coach, trainer, jeugdverantwoordelijke → het clubplatform (lib/club-nav.ts)
//   iedereen anders — spelers, supporters, scheidsrechters, uitgelogde bezoekers, en wie in kijkmodus
//   kijkt — ziet de pagina precies zoals voorheen.
// Gebruikt in de layouts van de luiken waar de federatie of een club werkt (beheer, federatie, club,
// wedstrijdbladen, ongevallen, knipjes, bekerfinale, lid, opstelling, meldingen).
export async function FedShellGate({ children }: { children: ReactNode }) {
  const me = (await getAuthUser()) as { name?: unknown; email?: unknown; club?: unknown } | null
  if (!me) return <>{children}</>
  const naam = typeof me.name === 'string' && me.name.trim() ? me.name.trim() : typeof me.email === 'string' ? me.email.split('@')[0]! : 'Gebruiker'

  if (isFederationLevel(me)) {
    const isAdmin = hasRole(me, 'admin')
    return (
      <FedShell soort="federatie" groepen={navVoor({ isAdmin })} naam={naam} rolLabel={isAdmin ? 'Beheerder' : 'Federatie'} merkSub="Federatie" startHref="/federatie" takenUrl="/api/federatie/taken">
        {children}
      </FedShell>
    )
  }

  const rechten = clubShellRechten(me)
  if (!rechten) return <>{children}</>
  return (
    <FedShell soort="club" groepen={clubNavVoor(rechten)} naam={naam} rolLabel={clubRolLabel(me)} merkSub={await clubNaam(me)} startHref="/club" takenUrl={rechten.staf ? '/api/club/taken' : null}>
      {children}
    </FedShell>
  )
}

/** De naam van de eigen club: uit de gebruiker zelf als die al mee kwam, anders één kleine lezing. */
async function clubNaam(me: { club?: unknown }): Promise<string> {
  const club = me.club as { name?: unknown } | null | undefined
  if (club && typeof club === 'object' && typeof club.name === 'string' && club.name.trim()) return club.name.trim()
  const id = userClubId(me)
  if (id == null) return 'Mijn club'
  try {
    const payload = await getPayloadClient()
    const doc = (await payload.findByID({ collection: 'clubs', id, depth: 0, select: { name: true } })) as { name?: unknown }
    return typeof doc?.name === 'string' && doc.name.trim() ? doc.name.trim() : 'Mijn club'
  } catch {
    return 'Mijn club'
  }
}
