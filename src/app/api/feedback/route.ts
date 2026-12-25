import { feedbackGeven, feedbackWissen } from '@/lib/feedback'
import { relId } from '@/lib/federatie-api'
import { postRoute } from '@/lib/route-uitkomst'

// Feedback van de coach. POST { actie: 'geef', playerId, soort: 'top' | 'werkpunt', tekst } · { actie: 'wis', id }
export const POST = postRoute(async ({ payload, user, b }) => {
  const [playerId, id] = [relId(b.playerId), relId(b.id)]
  if (b.actie === 'geef' && playerId != null) return feedbackGeven(payload, user, { playerId, soort: b.soort, tekst: b.tekst })
  if (b.actie === 'wis' && id != null) return feedbackWissen(payload, user, id)
  return null
})
