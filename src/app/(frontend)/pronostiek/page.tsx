import { LoaderPinwheel, Target } from 'lucide-react'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { formatDateBE } from '@/lib/datetime'
import { buildMatchState } from '@/lib/match-engine'
import { getPayloadClient } from '@/lib/payload-client'
import { buildPredictionLeaderboard, MAX_POINTS_PER_MATCH, PRED_POINTS, rankLeaderboard, type PredEntry } from '@/lib/prediction-score'
import { activeTokens, RAD_SEGMENTS, SPINS_PER_WEEK, TOKEN_WEEKS_VALID, type RadToken } from '@/lib/pronostiek-rad'
import { loadRadState } from '@/lib/pronostiek-rad-server'
import { countUserWeekendPredictions, LIVE_PRONOSTIEK_MAX_PER_WEEKEND, pronostiekOpen, pronostiekOpenVanaf } from '@/lib/pronostiek-weekend'
import { seasonFromDate } from '@/lib/seasons'
import { PronostiekStand } from './PronostiekStand'

export const dynamic = 'force-dynamic'

const KEREN = RAD_SEGMENTS.map((s) => s.mult)
const maal = (n: number) => `×${n.toLocaleString('nl-BE')}`

// Globale pronostiekstand van de livescore: iedereen die op de matchpagina's de uitslag voorspelt,
// samen in één klassement over het seizoen. (Apart van de club-pronostiek onder "Mijn club".)
export default async function PronostiekStandPage() {
  const payload = await getPayloadClient()
  const me = await getAuthUser()
  const myUserId = me ? Number((me as { id?: number }).id) : null

  const seizoen = seasonFromDate(new Date())
  const matchesRes = await payload
    .find({
      collection: 'matches',
      where: { and: [{ status: { equals: 'finished' } }, { seizoen: { equals: seizoen } }, competitionWhere()] },
      depth: 0,
      limit: 2000,
    })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))

  // Enkel afgehandelde wedstrijden met voorspellingen tellen mee.
  const withPreds = matchesRes.docs
    .filter((m) => !(m as { isDemo?: boolean }).isDemo && !(m as { analyseOnly?: boolean }).analyseOnly)
    .map((m) => ({
      id: m.id as number,
      preds: Array.isArray((m as { scorePredictions?: unknown }).scorePredictions) ? (m as { scorePredictions: PredEntry[] }).scorePredictions : [],
    }))
    .filter((m) => m.preds.length > 0)

  // De bonusrad-booster zit per voorspelling (PredEntry.mult); het klassement past die automatisch toe.
  const scored: { actual: { home: number; away: number }; preds: PredEntry[] }[] = []
  await Promise.all(
    withPreds.map(async (m) => {
      const st = await buildMatchState(payload, m.id).catch(() => null)
      if (st) scored.push({ actual: { home: st.score.home, away: st.score.away }, preds: m.preds })
    }),
  )

  const leaderboard = buildPredictionLeaderboard(scored)

  // Profielfoto's voor de avatars in de stand — wie er geen heeft, valt terug op initialen (zie
  // components/Avatar.tsx). Eén bulk-find i.p.v. één query per rij.
  const userIds = leaderboard.map((r) => r.userId)
  const nu = new Date()
  const [photosRes, radState, volgende, gebruikt] = await Promise.all([
    userIds.length
      ? payload.find({ collection: 'users', where: { id: { in: userIds } }, depth: 1, limit: userIds.length }).catch(() => ({ docs: [] as Record<string, unknown>[] }))
      : { docs: [] as Record<string, unknown>[] },
    loadRadState(payload),
    // De eerstvolgende wedstrijd: kan je die al voorspellen, of vanaf wanneer?
    payload
      .find({ collection: 'matches', where: { and: [{ status: { equals: 'scheduled' } }, { date: { greater_than: nu.toISOString() } }, competitionWhere()] }, sort: 'date', depth: 0, limit: 1, select: { date: true } })
      .then((r) => (r.docs[0]?.date ? String(r.docs[0].date) : null))
      .catch(() => null),
    myUserId != null ? countUserWeekendPredictions(payload, myUserId, nu.toISOString()) : 0,
  ])
  const fotos: Record<number, string | null> = {}
  for (const u of photosRes.docs) {
    const photo = (u as { photo?: unknown }).photo
    const url = photo && typeof photo === 'object' ? (photo as { url?: unknown }).url : null
    fotos[Number((u as { id: number }).id)] = typeof url === 'string' ? url : null
  }

  // Waar sta ik, en wie staat er net boven mij?
  const stand = rankLeaderboard(leaderboard)
  const ik = stand.find((r) => r.userId === myUserId) ?? null
  const boven = ik ? [...stand].reverse().find((r) => r.points > ik.points) : null

  const over = Math.max(0, LIVE_PRONOSTIEK_MAX_PER_WEEKEND - gebruikt)
  const kanNu = volgende != null && pronostiekOpen(volgende, nu)
  const voorspelZin = !volgende
    ? 'Nog geen wedstrijden'
    : !kanNu
      ? `Vanaf ${formatDateBE(pronostiekOpenVanaf(volgende), { weekday: 'short', day: 'numeric', month: 'short' })}`
      : !me
        ? `${LIVE_PRONOSTIEK_MAX_PER_WEEKEND} per week`
        : over
          ? `Nog ${over} deze week`
          : 'Alles ingevuld deze week'

  // Het bonusrad: dezelfde regels als op /pronostiek/rad.
  const canTest = isFederationLevel(me)
  type Power = { tokens?: RadToken[]; spinWeek?: string; spinsUsed?: number }
  const power = ((me as { pronostiekPower?: Power | null } | null)?.pronostiekPower ?? {}) as Power
  const boosters = activeTokens(power.tokens).length
  const eligible = canTest || radState.winners.some((w) => w.userId === myUserId)
  const gedraaid = power.spinWeek === radState.weekendStartIso ? Number(power.spinsUsed) || 0 : 0
  const beurten = canTest ? SPINS_PER_WEEK : eligible ? Math.max(0, SPINS_PER_WEEK - gedraaid) : 0
  const radZin = beurten ? `Draai ${beurten} keer` : boosters ? `${boosters} ${boosters === 1 ? 'booster' : 'boosters'} klaar` : 'Voor de weekendtop'

  return (
    <>
      <SiteHeader active="stand" />
      <div className="site stnd-pagina">
        <header className="pr-kop">
          <h1>Pronostiek</h1>
          <span>
            {seizoen}
            {stand.length > 0 && ` · ${stand.length} ${stand.length === 1 ? 'speler' : 'spelers'}`}
          </span>
        </header>

        <div className="pr-tegels">
          {ik && (
            <div className="sh-tegel hoofd pr-ik">
              <span className={`stnd-plaats${ik.rank <= 3 ? ` m${ik.rank}` : ''}`}>{ik.rank}</span>
              <span>
                {boven ? `Nog ${boven.points - ik.points} tot ${boven.name}` : 'Je staat op kop'}
                <small>{ik.exact} juist · {ik.predictions} voorspeld</small>
              </span>
              <span className="pr-ik-ptn">{ik.points} ptn</span>
            </div>
          )}
          <Link href="/" className="sh-tegel">
            <Target className="sh-tegel-ic" aria-hidden />
            <span>
              Voorspel
              <small>{voorspelZin}</small>
            </span>
          </Link>
          <Link href="/pronostiek/rad" className={`sh-tegel${beurten ? ' hoofd' : ''}`}>
            <LoaderPinwheel className="sh-tegel-ic" aria-hidden />
            <span>
              Bonusrad
              <small>{radZin}</small>
            </span>
          </Link>
        </div>

        {leaderboard.length === 0 ? <p className="empty">Nog geen punten dit seizoen</p> : <PronostiekStand rijen={leaderboard} ik={myUserId} fotos={fotos} draaiers={radState.winners.map((w) => w.userId)} />}

        <section>
          <h2 className="stnd-kop">Punten per wedstrijd</h2>
          <dl className="pr-punten">
            <div><dt>juiste uitslag</dt><dd>{PRED_POINTS.exact}</dd></div>
            <div><dt>winnaar en verschil</dt><dd>{PRED_POINTS.resultAndDiff}</dd></div>
            <div><dt>winnaar</dt><dd>{PRED_POINTS.result}</dd></div>
            <div><dt>er vlak naast</dt><dd>+{PRED_POINTS.nearMax}</dd></div>
            <div><dt>dichtst van allemaal</dt><dd>+{PRED_POINTS.closest}</dd></div>
            <div><dt>hoogstens</dt><dd>{MAX_POINTS_PER_MATCH}</dd></div>
          </dl>
          <p className="pr-zin">Voorspel voor de aftrap: tijdens de wedstrijd telt het minder.</p>
        </section>

        <section>
          <h2 className="stnd-kop">Bonusrad</h2>
          <dl className="pr-punten">
            <div><dt>beurten per week</dt><dd>{SPINS_PER_WEEK}</dd></div>
            <div><dt>keer je punten</dt><dd>{maal(Math.min(...KEREN))} – {maal(Math.max(...KEREN))}</dd></div>
            <div><dt>weken geldig</dt><dd>{TOKEN_WEEKS_VALID}</dd></div>
          </dl>
        </section>
      </div>
    </>
  )
}
