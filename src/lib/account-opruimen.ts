import type { Payload } from 'payload'

import { abonneeWissen } from './nieuwsbrief-server'
import { uitOrganen } from './organen-server'

// Wat er met een account mee weg moet vóór het account zelf verwijderd wordt. Deze collecties verwijzen
// VERPLICHT naar een gebruiker (de kolom mag niet leeg): zolang er nog één rij naar het account wijst,
// weigert de databank het verwijderen (NOT NULL / foreign key). Het zijn persoonlijke bijzaken zonder
// waarde voor het wedstrijdverslag: meldingen in de inbox, pushabonnementen, MVP-stemmen, toegekende
// functierechten.
//
// Bewust NIET hier: scheidsrechtersrapporten (sr-rapporten). Dat is een ondertekend document bij een
// wedstrijd; dat verdwijnt niet met een account. Wie er een schreef, kan zijn account niet zomaar laten
// verwijderen — zie `heeftBlijvendeStukken`.
const PERSOONLIJK: { collection: string; veld: string }[] = [
  { collection: 'meldingen', veld: 'user' },
  { collection: 'push-subscriptions', veld: 'user' },
  { collection: 'match-mvp-votes', veld: 'user' },
  { collection: 'function-grants', veld: 'user' },
  // Een rit zonder chauffeur is geen rit (de taken herstellen zichzelf, zie lib/samen.ts).
  { collection: 'match-ritten', veld: 'user' },
  { collection: 'activiteit-inschrijvingen', veld: 'user' },
  { collection: 'chat-reacties', veld: 'user' },
  { collection: 'chat-berichten', veld: 'user' },
  { collection: 'chat-leden', veld: 'user' },
  { collection: 'chat-aanwezig', veld: 'user' },
]

/** Verwijdert de persoonlijke bijzaken van een account (zie boven). Fouten per collectie worden genegeerd. */
export async function persoonlijkeBijzakenWissen(
  payload: Payload,
  userId: number | string,
): Promise<void> {
  await uitOrganen(payload, Number(userId)).catch(() => {})
  await payload
    .findByID({ collection: 'users', id: userId, depth: 0, disableErrors: true, overrideAccess: true })
    .then((u) => abonneeWissen(payload, u?.email))
    .catch(() => {})
  for (const { collection, veld } of PERSOONLIJK) {
    await payload
      .delete({
        collection: collection as never,
        where: { [veld]: { equals: userId } },
        overrideAccess: true,
      })
      .catch(() => {})
  }
}

/** Schreef dit account stukken die moeten blijven (scheidsrechtersrapporten)? Dan kan het niet weg. */
export async function heeftBlijvendeStukken(
  payload: Payload,
  userId: number | string,
): Promise<boolean> {
  const r = await payload
    .count({
      collection: 'sr-rapporten' as never,
      where: { scheidsrechter: { equals: userId } },
      overrideAccess: true,
    })
    .catch(() => ({ totalDocs: 0 }))
  return r.totalDocs > 0
}
