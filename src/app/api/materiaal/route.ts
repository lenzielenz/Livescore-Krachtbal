import { relId } from '@/lib/federatie-api'
import { materiaalClub, materiaalDoen } from '@/lib/materiaal'
import { postRoute } from '@/lib/route-uitkomst'

// Clubmateriaal. POST { actie: 'bewaar', id?, naam, aantal } · { actie: 'weg', id }
//   · { actie: 'leen' | 'terug', id, playerId, aantal }
export const POST = postRoute(async ({ payload, user, b }) => {
  const club = await materiaalClub(payload, user)
  if (club == null) return { ok: false, status: 403, error: 'Enkel voor de staf en coaches van een club.' }
  const [id, playerId, aantal] = [relId(b.id), relId(b.playerId), Number(b.aantal)]
  if (b.actie === 'bewaar') return materiaalDoen(payload, club, { actie: 'bewaar', id, naam: String(b.naam ?? ''), aantal })
  if (b.actie === 'weg' && id != null) return materiaalDoen(payload, club, { actie: 'weg', id })
  if ((b.actie === 'leen' || b.actie === 'terug') && id != null && playerId != null) return materiaalDoen(payload, club, { actie: b.actie, id, playerId, aantal })
  return null
})
