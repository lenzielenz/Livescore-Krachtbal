import type { Payload } from 'payload'

import { isFederationLevel } from './access'
import { authUser, type AuthedUser } from './api-auth'
import { hasFunctionGrant } from './function-grants'
import { federatieAccounts, relId } from './meldingen'
import { getPayloadClient } from './payload-client'

// Wie verdeelt de scheidsrechters? De federatie, of wie in het comité die taak kreeg via een
// functietoekenning (/beheer/rechten → "Scheidsrechters verdelen").
export const SR_FUNCTIE = 'beheer/scheidsrechters'

export async function magScheidsrechtersVerdelen(payload: Payload, user: unknown): Promise<boolean> {
  if (!user) return false
  if (isFederationLevel(user as Parameters<typeof isFederationLevel>[0])) return true
  return hasFunctionGrant(payload, (user as { id?: number }).id, SR_FUNCTIE)
}

/** Ingang voor de routes van het verdeelscherm: payload + gebruiker, of een kant-en-klaar foutantwoord. */
export async function srToegang(
  req: Request,
): Promise<{ payload: Payload; user: AuthedUser; fout?: undefined } | { fout: Response }> {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return { fout: Response.json({ error: 'Niet ingelogd.' }, { status: 401 }) }
  if (!(await magScheidsrechtersVerdelen(payload, user))) {
    return { fout: Response.json({ error: 'Enkel de verantwoordelijke voor de scheidsrechters.' }, { status: 403 }) }
  }
  return { payload, user }
}

/** Wie moet het weten als een aangeduide scheidsrechter plots niet kan? */
export async function srVerantwoordelijken(payload: Payload): Promise<number[]> {
  const grants = await payload.find({ collection: 'function-grants', where: { functie: { equals: SR_FUNCTIE } }, depth: 0, limit: 50, overrideAccess: true })
  const personen = grants.docs.map((g) => relId(g.user)).filter((x): x is number => x != null)
  // Heeft iemand deze taak, dan hoort die het. Anders de federatie.
  return personen.length ? personen : federatieAccounts(payload)
}
