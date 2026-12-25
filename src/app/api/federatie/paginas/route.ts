import { isFederationLevel } from '@/lib/access'
import { paginaDoen } from '@/lib/paginas-server'
import { postRoute } from '@/lib/route-uitkomst'

// Infopagina's (lib/paginas-server.ts), enkel de federatie:
//   POST { actie: 'bewaar', slug?, titel, kort, icoon, tekst, zichtbaar }   zonder slug = een nieuwe pagina
//        { actie: 'weg', slug }                                             eigen pagina weg, standaardpagina terug
export const POST = postRoute(async ({ payload, user, b }) =>
  isFederationLevel(user) ? paginaDoen(payload, b) : { ok: false, status: 403, error: 'Enkel de federatie.' },
)
