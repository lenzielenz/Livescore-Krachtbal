import { isFederationLevel } from '@/lib/access'
import { clubMet } from '@/lib/club-rechten'
import { relId } from '@/lib/federatie-api'
import { postRoute } from '@/lib/route-uitkomst'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'
import { MAX_VELDEN } from '@/lib/velden'

// Hoeveel velden heeft een club? POST { clubId, velden } → { ok }. De staf van die club, de federatie, of
// wie de scheidsrechters verdeelt.
export const POST = postRoute(async ({ payload, user, b }) => {
  const clubId = relId(b.clubId)
  const velden = Number(b.velden)
  if (clubId == null || !Number.isInteger(velden) || velden < 1 || velden > MAX_VELDEN) return null
  if (clubMet(user, 'wedstrijden') !== clubId && !isFederationLevel(user) && !(await magScheidsrechtersVerdelen(payload, user))) return { ok: false, status: 403, error: 'Enkel voor je eigen club.' }
  const club = await payload.findByID({ collection: 'clubs', id: clubId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!club) return { ok: false, status: 404, error: 'Club niet gevonden.' }
  await payload.update({ collection: 'clubs', id: clubId, data: { velden }, overrideAccess: true })
  return { ok: true }
})
