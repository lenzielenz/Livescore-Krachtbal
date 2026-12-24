import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { samenVoor } from '@/lib/samen'
import { urenVan, wieKomtTrainen } from '@/lib/training-komt'
import { ploegenVan, wieKomt } from '@/lib/wie-komt'
import { TrainingsUren } from './TrainingsUren'
import { WieKomt, type Moment } from './WieKomt'
import './wie-komt.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Wie komt? — Krachtbal Live' }

// Voor coach, trainer en clubstaf: per komende wedstrijd en training wie er is, met vervoer en taken.
// Spelers en ouders antwoorden op /hub.
export default async function WieKomtPage() {
  const user = await getAuthUser()
  const payload = await getPayloadClient()
  const ploegen = user ? await ploegenVan(payload, user) : []
  const [wedstrijden, trainingen, samen, uren] = await Promise.all([wieKomt(payload, ploegen), wieKomtTrainen(payload, ploegen), samenVoor(payload, user, { leider: true }), urenVan(payload, ploegen.map((p) => p.id))])
  const lijst: Moment[] = [
    ...wedstrijden.map((w) => ({ sleutel: String(w.matchId), teamId: w.teamId, ploeg: w.ploeg, aftrap: w.aftrap, titel: `${w.thuis} – ${w.uit}`, spelers: w.spelers, samen: samen.find((s) => s.matchId === w.matchId && s.teamId === w.teamId), training: null })),
    ...trainingen.map((t) => ({ sleutel: `${t.urenId}|${t.datum}`, teamId: t.teamId, ploeg: t.ploeg, aftrap: t.aftrap, titel: t.plaats ? `Training, ${t.plaats}` : 'Training', spelers: t.spelers, training: { urenId: t.urenId, datum: t.datum, afgelast: t.afgelast } })),
  ].sort((a, b) => a.aftrap.localeCompare(b.aftrap))
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Wie komt?</h1>
        {!ploegen.length ? (
          <p className="empty">Je leidt geen ploeg.</p>
        ) : (
          <div className="wk">
            <TrainingsUren ploegen={ploegen.map((p) => ({ id: p.id, naam: p.reeks ? reeksNaam(p.reeks) : String(p.name ?? '') }))} uren={uren} />
            {lijst.length ? <WieKomt lijst={lijst} /> : <p className="empty">Niets gepland.</p>}
          </div>
        )}
      </div>
    </>
  )
}
