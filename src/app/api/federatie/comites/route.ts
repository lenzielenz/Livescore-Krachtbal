import { isFederationLevel } from '@/lib/access'
import { orgaanDoen } from '@/lib/organen-server'
import { postRoute } from '@/lib/route-uitkomst'

// Comités (lib/organen-server.ts), enkel de federatie: POST { actie: 'bewaar' | 'weg', code?, naam, kort, leden, publiek }
export const POST = postRoute(async ({ payload, user, b }) =>
  isFederationLevel(user) ? orgaanDoen(payload, b) : { ok: false, status: 403, error: 'Enkel de federatie.' },
)
