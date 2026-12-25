import { Bike, Bus, Car, Users } from 'lucide-react'

import type { Vervoer } from '@/lib/scheidsrechter-planning'

export const VERVOER_INFO: Record<Vervoer, { Icoon: typeof Car; label: string }> = {
  auto: { Icoon: Car, label: 'Auto' },
  fiets: { Icoon: Bike, label: 'Fiets' },
  openbaar: { Icoon: Bus, label: 'Bus of trein' },
  meerijden: { Icoon: Users, label: 'Rijdt mee' },
}

export function VervoerIcoon({ vervoer, size = 15 }: { vervoer: Vervoer | null; size?: number }) {
  if (!vervoer) return null
  const { Icoon, label } = VERVOER_INFO[vervoer]
  return <Icoon size={size} aria-label={label} className="srp-vervoer" />
}
