import type { ReactNode } from 'react'

import { mijnPlatform } from '@/lib/platform-server'
import { platformMenu, platformRol, takenBronnen } from '@/lib/platform-nav'
import { FedShell } from './FedShell'

// Mijn Krachtbal: wie ingelogd is, krijgt hier het platform met de zijbalk om de pagina heen. Voor
// iedereen hetzelfde venster; je rechten bepalen welke blokken erin staan (lib/platform-nav.ts). Een
// uitgelogde bezoeker ziet de pagina zonder kader. Staat in de layouts van de luiken waar je werkt of
// iets van jezelf terugvindt (hub, profiel, club, beheer, federatie, scheidsrechter/portaal …).
export async function FedShellGate({ children }: { children: ReactNode }) {
  const { user, blokken } = await mijnPlatform()
  if (!user) return <>{children}</>
  const { name, email } = user as { name?: unknown; email?: unknown }
  const naam = typeof name === 'string' && name.trim() ? name.trim() : typeof email === 'string' ? email.split('@')[0]! : 'Gebruiker'
  return (
    <FedShell
      groepen={platformMenu(blokken)}
      blokken={blokken.map((b) => b.key)}
      naam={naam}
      rolLabel={platformRol(user, blokken)}
      takenUrls={takenBronnen(user, blokken)}
    >
      {children}
    </FedShell>
  )
}
