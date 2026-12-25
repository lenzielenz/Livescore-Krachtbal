import { relId } from '@/lib/federatie-api'
import { postRoute } from '@/lib/route-uitkomst'
import { trainingAfgelasten, urenToevoegen, urenVerwijderen } from '@/lib/training-komt'

// Trainingsuren van mijn ploeg. POST { actie: 'nieuw', teamId, weekdag | datum, uur, plaats }
//   · { actie: 'weg', id } · { actie: 'afgelast', id, datum, weg }
export const POST = postRoute(async ({ payload, user, b }) => {
  const id = relId(b.id)
  const teamId = relId(b.teamId)
  if (b.actie === 'nieuw' && teamId != null) return urenToevoegen(payload, user, { teamId, weekdag: b.weekdag, datum: b.datum, uur: b.uur, plaats: b.plaats })
  if (b.actie === 'weg' && id != null) return urenVerwijderen(payload, user, id)
  if (b.actie === 'afgelast' && id != null) return trainingAfgelasten(payload, user, id, String(b.datum), b.weg === true)
  return null
})
