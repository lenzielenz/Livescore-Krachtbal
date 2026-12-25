import { relId } from '@/lib/federatie-api'
import { postRoute } from '@/lib/route-uitkomst'
import { samenDoen, type SamenActie } from '@/lib/samen'

// Vervoer en taken bij een wedstrijd. POST { matchId, teamId, actie, … } (zie SamenActie in lib/samen.ts).
const lees = (b: Record<string, unknown>): SamenActie | null => {
  const [ritId, playerId, taakId] = [relId(b.ritId), relId(b.playerId), relId(b.taakId)]
  switch (b.actie) {
    case 'rit':
      return { actie: 'rit', plaatsen: Number(b.plaatsen), vertrek: String(b.vertrek ?? '') }
    case 'ritweg':
      return { actie: 'ritweg' }
    case 'mee':
      return ritId != null && playerId != null ? { actie: 'mee', ritId, playerId } : null
    case 'uitstappen':
      return playerId != null ? { actie: 'uitstappen', playerId } : null
    case 'taak':
      return { actie: 'taak', wat: String(b.wat ?? ''), aantal: Number(b.aantal) }
    case 'taakweg':
    case 'neem':
    case 'laat':
      return taakId != null ? { actie: b.actie, taakId } : null
  }
  return null
}

export const POST = postRoute(async ({ payload, user, b }) => {
  const [matchId, teamId, a] = [relId(b.matchId), relId(b.teamId), lees(b)]
  return matchId != null && teamId != null && a ? samenDoen(payload, user, matchId, teamId, a) : null
})
