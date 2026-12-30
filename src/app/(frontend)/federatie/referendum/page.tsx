import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE, shiftDateStr } from '@/lib/datetime'
import { mailKlaar } from '@/lib/mail'
import { getPayloadClient } from '@/lib/payload-client'
import { PRIJZEN, stemmenLoopt } from '@/lib/referendum'
import { clubStanden, COMPETITIES, dagVoluit, deelnemers, leveringNakijken, rondeVan, uitslagVan } from '@/lib/referendum-server'
import { seasonFromDate } from '@/lib/seasons'
import { FederatieAlleen } from '../../beheer/FederatieAlleen'
import { Bekend, Clubs, type Prijs, type RondeBeeld, Stappen, Uitslag, Volgen, Vraag } from './Beheer'
import '../../referendum/referendum.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Speler van het jaar — krachtbal.live' }

// Het referendum leiden, stap voor stap: de clubs geven namen door, de spelers stemmen (per speler: toegekomen, geopend,
// gestemd), dan de uitslag. Op wie iemand stemde staat nergens: hier komt enkel de optelling.
export default async function ReferendumBeheerPage() {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Speler van het jaar" />

  const payload = await getPayloadClient()
  const doc = (await payload.find({ collection: 'referendum-rondes', sort: '-seizoen', depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const ronde = doc ? rondeVan(doc) : null
  const vandaag = dateStrBE()
  const straks = shiftDateStr(vandaag, 14)
  const seizoen = seasonFromDate(new Date())
  const nieuw = !ronde || ronde.status === 'voorbereiding' || (ronde.status === 'gepubliceerd' && ronde.seizoen < seizoen)

  if (ronde?.status === 'open') await leveringNakijken(payload, ronde)
  const [clubs, lijst, uitslag] = await Promise.all([
    ronde?.status === 'doorgeven' ? clubStanden(payload, ronde) : [],
    ronde?.status === 'open' ? deelnemers(payload, ronde.id) : [],
    ronde && ['open', 'gesloten', 'gepubliceerd'].includes(ronde.status) ? uitslagVan(payload, ronde) : null,
  ])
  const tot = ronde?.status === 'doorgeven' ? ronde.doorgevenTot : (ronde?.stemmenTot ?? null)
  const beeld: RondeBeeld | null = ronde && { id: ronde.id, seizoen: ronde.seizoen, status: ronde.status, tot: tot && dagVoluit(tot), voorbij: ronde.status === 'open' && !stemmenLoopt(ronde, vandaag), vandaag, straks, herinner: !ronde.gevraagdOp || Date.now() - Date.parse(ronde.gevraagdOp) > 12 * 3_600_000, mail: mailKlaar() }
  const prijzen: Prijs[] = uitslag
    ? COMPETITIES.flatMap((c) => (['jaar', 'belofte'] as const).map((s) => ({ titel: PRIJZEN[c][s], rijen: uitslag[c][s].slice(0, 10).map((r) => ({ id: r.id, naam: r.naam, club: r.clubNaam, punten: r.totaal })) }))).filter((p) => p.rijen.length)
    : []
  const nu = Date.now()

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed rf-blad">
        <h1 className="page-title">Speler van het jaar <span className="brand">{nieuw ? (ronde?.status === 'voorbereiding' ? ronde.seizoen : seizoen) : ronde.seizoen}</span></h1>
        <Stappen status={nieuw ? 'voorbereiding' : ronde.status} />
        {nieuw && <Vraag seizoen={ronde?.status === 'voorbereiding' ? ronde.seizoen : seizoen} vandaag={vandaag} straks={straks} />}
        {!nieuw && beeld && (
          <>
            {beeld.status === 'doorgeven' && <Clubs ronde={beeld} clubs={clubs} />}
            {beeld.status === 'open' && (
              <Volgen
                ronde={beeld}
                mail={mailKlaar()}
                lijst={lijst.map((d) => ({
                  id: d.deelnemer,
                  naam: d.naam,
                  club: d.clubNaam,
                  competitie: d.competitie,
                  email: d.email,
                  stand: d.stand,
                  toegekomen: d.toegekomenOp,
                  geopend: d.geopendOp,
                  gestemd: d.gestemdOp,
                  herinner: !d.gestemdOp && Boolean(d.verstuurdOp) && nu - Date.parse(d.verstuurdOp!) > 12 * 3_600_000,
                }))}
              />
            )}
            {(beeld.status === 'gesloten' || beeld.status === 'gepubliceerd') && uitslag && <Bekend ronde={beeld} gestemd={uitslag.heren.gestemd + uitslag.dames.gestemd} stemmers={uitslag.heren.stemmers + uitslag.dames.stemmers} />}
            {prijzen.length > 0 && (beeld.status === 'open' ? <details className="rf-ander"><summary>Tussenstand</summary><Uitslag prijzen={prijzen} /></details> : <Uitslag prijzen={prijzen} />)}
          </>
        )}
      </div>
    </>
  )
}
