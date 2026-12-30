import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { AGE_CATEGORIES, type AgeCategory, categorieVoorGeboortedatum } from '@/lib/age-categories'
import { geslachtVanReeks } from '@/lib/balgewicht'
import { clubMet } from '@/lib/club-rechten'
import { nieuweSpelers, zonderFiche } from '@/lib/intake-server'
import { aanvragenVan } from '@/lib/lid-aanvraag'
import { instellingen } from '@/lib/lidgeld-server'
import { getPayloadClient } from '@/lib/payload-client'
import { opReeks, ploegLabels } from '@/lib/ploegen-verdelen'
import { emailVanaf } from '@/lib/registratie-server'
import { huidigSeizoen } from '@/lib/uitlening'
import { NieuweLeden } from './NieuweLeden'
import '../lidgeld/lidgeld.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuw lid — Krachtbal Live' }

// Alles voor een nieuw lid op één scherm: lid maken en speler laten worden, wie jullie club koos of zich online aanmeldde,
// het doktersdocument meegeven, het attest opladen en zien waar iedereen zit (lib/intake.ts).
export default async function NieuweLedenPage() {
  const club = clubMet(await getAuthUser(), 'leden')
  const payload = await getPayloadClient()
  if (club == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site"><h1 className="page-title">Nieuw lid</h1><p className="empty">Enkel voor de staf van een club.</p></div>
      </>
    )
  }
  const [aanvragen, spelers, inst, teams, { startJaar }, vanaf, koos, kinderen] = await Promise.all([
    aanvragenVan(payload, club),
    nieuweSpelers(payload, club),
    instellingen(payload, club),
    payload.find({ collection: 'teams', where: { and: [{ club: { equals: club } }, { analyseOnly: { not_equals: true } }] }, sort: 'category', depth: 0, limit: 200, overrideAccess: true }),
    huidigSeizoen(payload),
    emailVanaf(payload),
    zonderFiche(payload, club),
    // Om een ouder aan zijn kind te koppelen.
    payload.find({ collection: 'players', where: { and: [{ 'team.club': { equals: club } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }] }, select: { name: true, birthDate: true }, sort: 'name', depth: 0, limit: 3000, pagination: false, overrideAccess: true }),
  ])
  const op = opReeks(teams.docs.map((t) => ({ id: Number(t.id), naam: String(t.name ?? ''), reeks: t.reeks ?? null, cat: AGE_CATEGORIES.includes(t.category as AgeCategory) ? (t.category as AgeCategory) : 'senioren' })))
  const labels = ploegLabels(op)
  const ploegen = op.map((t, i) => {
    const g = geslachtVanReeks(t.reeks)
    return { id: t.id, naam: labels[i]!, cat: t.cat, voor: g === 'heren' ? ('m' as const) : g === 'dames' ? ('v' as const) : null }
  })
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Nieuw lid</h1>
        <NieuweLeden clubId={club} open={inst.open} startJaar={startJaar} emailVanaf={vanaf} spelers={spelers} ploegen={ploegen} koos={koos.filter((u) => !u.staf).map(({ id, naam, email }) => ({ id, naam, email }))} kinderen={kinderen.docs.map((p) => ({ id: Number(p.id), naam: p.name, birthDate: String(p.birthDate ?? '').slice(0, 10) }))} aanvragen={aanvragen.map((a) => ({ ...a, categorie: categorieVoorGeboortedatum(a.birthDate, startJaar) ?? '' }))} />
      </div>
    </>
  )
}
