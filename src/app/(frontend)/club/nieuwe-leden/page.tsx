import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { categorieVoorGeboortedatum } from '@/lib/age-categories'
import { nieuweSpelers } from '@/lib/intake-server'
import { aanvragenVan } from '@/lib/lid-aanvraag'
import { instellingen, stafClub } from '@/lib/lidgeld-server'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { emailVanaf } from '@/lib/registratie-server'
import { huidigSeizoen } from '@/lib/uitlening'
import { NieuweLeden } from './NieuweLeden'
import '../lidgeld/lidgeld.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuwe speler — Krachtbal Live' }

// Alles voor een nieuwe speler op één scherm: inschrijven aan de balie, online aanvragen goedkeuren, het
// doktersdocument meegeven, het attest opladen en zien waar iedereen zit (lib/intake.ts).
export default async function NieuweLedenPage() {
  const club = stafClub(await getAuthUser())
  const payload = await getPayloadClient()
  if (club == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site"><h1 className="page-title">Nieuwe speler</h1><p className="empty">Enkel voor de staf van een club.</p></div>
      </>
    )
  }
  const [aanvragen, spelers, inst, teams, { startJaar }, vanaf] = await Promise.all([
    aanvragenVan(payload, club),
    nieuweSpelers(payload, club),
    instellingen(payload, club),
    payload.find({ collection: 'teams', where: { and: [{ club: { equals: club } }, { analyseOnly: { not_equals: true } }] }, sort: 'category', depth: 0, limit: 200, overrideAccess: true }),
    huidigSeizoen(payload),
    emailVanaf(payload),
  ])
  const ploegen = teams.docs.map((t) => ({ id: Number(t.id), naam: t.reeks ? reeksNaam(t.reeks) : String(t.name ?? ''), categorie: String(t.category ?? '') }))
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Nieuwe speler</h1>
        <NieuweLeden clubId={club} open={inst.open} startJaar={startJaar} emailVanaf={vanaf} spelers={spelers} ploegen={ploegen} aanvragen={aanvragen.map((a) => ({ ...a, categorie: categorieVoorGeboortedatum(a.birthDate, startJaar) ?? '' }))} />
      </div>
    </>
  )
}
