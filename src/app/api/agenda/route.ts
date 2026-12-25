import { agendaDoen } from '@/lib/agenda-server'
import { postRoute } from '@/lib/route-uitkomst'

// De agenda (rechten en regels: lib/agenda-server.ts).
//   POST { actie: 'bewaar', id?, van, soort, titel, dag, uur, … } · { id, actie: 'weg' | 'afgelast' | 'haalweg' }   organisator
//        { id, actie: 'inschrijf', aantallen | personen, naam, opmerking } · { id, actie: 'uitschrijf' }           club of persoon
export const POST = postRoute(({ payload, user, b }) => agendaDoen(payload, user, b))
