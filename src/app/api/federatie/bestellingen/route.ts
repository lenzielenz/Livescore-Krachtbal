import { isFederationLevel } from '@/lib/access'
import { postRoute } from '@/lib/route-uitkomst'
import { winkelBeheer } from '@/lib/winkel-server'

// Bestellingen afwerken (lib/winkel-server.ts), enkel de federatie:
//   POST { id, actie: 'status', status } · { id, actie: 'betaald', betaald } · { id, actie: 'factuur' } · { actie: 'prijzen', prijzen }
export const POST = postRoute(async ({ payload, user, b }) =>
  isFederationLevel(user) ? winkelBeheer(payload, user, b) : { ok: false, status: 403, error: 'Enkel de federatie.' },
)
