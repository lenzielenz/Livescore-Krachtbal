import { isClubStaff } from '@/lib/access'
import { authUser, userClubId } from '@/lib/api-auth'
import { magInClub } from '@/lib/club-rechten'
import { clubTaken } from '@/lib/club-taken'
import { getPayloadClient } from '@/lib/payload-client'

// Open taken van de eigen club, compact: voedt de tellers naast de menu-items in de zijbalk van het
// clubplatform (components/fed-shell, lib/club-nav.ts). Enkel clubstaf, enkel de eigen club.
//   GET → { taken: [{ sleutel, href, aantal, dringend }], totaal }
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!isClubStaff(user)) {
    return Response.json({ error: 'Enkel de staf van een club ziet de open taken.' }, { status: 403 })
  }
  const clubId = userClubId(user)
  if (clubId == null) return Response.json({ error: 'Je account is niet aan een club gekoppeld.' }, { status: 400 })

  const taken = (await clubTaken(payload, clubId)).filter((t) => magInClub(user, t.recht))
  return Response.json({ taken, totaal: taken.reduce((n, t) => n + t.aantal, 0) })
}
