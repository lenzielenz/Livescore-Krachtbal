import type { Payload } from 'payload'

import type { Player, Team } from '@/payload-types'
import { AGE_CATEGORIES, type AgeCategory, categorieVoorGeboortedatum } from './age-categories'
import { geslachtVanReeks } from './balgewicht'
import { ZONDER_PLOEG } from './indeling'
import { relId } from './meldingen'
import { kanInvallen } from './ploegen-verdelen'

// Wie bij een wedstrijd mag aanvullen zonder bij die ploeg te horen: de vlinders van de club, en wie nog niet verdeeld is
// (anders staat een ploeg aan het begin van het seizoen zonder spelers). Leeftijd, geslacht en vastspelen blijven gelden.

export async function invallersVoor(payload: Payload, team: Pick<Team, 'club' | 'category' | 'reeks'>, startJaar: number): Promise<Player[]> {
  const club = relId(team.club)
  if (club == null) return []
  const res = await payload.find({
    collection: 'players',
    where: { and: [{ 'team.club': { equals: club } }, ZONDER_PLOEG, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }, { analyseOnly: { not_equals: true } }] },
    sort: 'name',
    depth: 0,
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  const g = geslachtVanReeks(team.reeks)
  const ploeg = { cat: (AGE_CATEGORIES as readonly string[]).includes(String(team.category)) ? (team.category as AgeCategory) : ('senioren' as const), voor: g === 'heren' ? ('m' as const) : g === 'dames' ? ('v' as const) : null }
  return res.docs
    .filter((p) => kanInvallen({ cat: categorieVoorGeboortedatum(p.birthDate, startJaar), geslacht: p.geslacht === 'm' || p.geslacht === 'v' ? p.geslacht : null, hogerVerbod: Boolean(p.hogerSpelenVerbod) }, ploeg))
    .sort((a, b) => Number(b.indeling === 'vlinder') - Number(a.indeling === 'vlinder'))
}
