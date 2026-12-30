import { regelReeks } from '@/lib/beker'
import Link from 'next/link'

import Ic from '@/components/Ic'
import { FlowNietNodig } from '@/components/FlowNietNodig'
import { MatchDayNav } from '@/components/MatchDayNav'
import { SiteHeader } from '@/components/SiteHeader'
import { BlessureMelden } from '@/components/BlessureMelden'
import type { AuthedUser } from '@/lib/api-auth'
import { getAuthUser } from '@/lib/auth-user'
import { blessureKanten } from '@/lib/blessure'
import { DEFAULT_AWAY_COLOR, DEFAULT_HOME_COLOR } from '@/lib/club-colors'
import { buildMatchSheet, buildMatchState, clubColors, clubLogoFit, clubLogoUrl } from '@/lib/match-engine'
import { getOrCreateMatchSheet } from '@/lib/matchsheet-data'
import { getPayloadClient } from '@/lib/payload-client'
import { isSupportersMode } from '@/lib/score-mode'
import { readSimpleScore } from '@/lib/simple-score'
import { TEKENAARS, testData, testNaam, testSpeler } from '@/lib/testspelers'
import { testRecht } from '@/lib/testspelers-server'
import { AftekenenPanel, type SignatureData, type Vooraf } from './AftekenenPanel'
import { SpeeldeWijzigen } from './VoorafBladen'
import { KlachtIndienen, type KlachtInfo } from './KlachtIndienen'
import { TestVerloop } from '../../scorekeeper/[id]/TestVerloop'
import { hasRole, isFederationLevel, userClubId } from '@/lib/access'
import { klachtWeigering } from '@/lib/klacht'
import { TeamLogo } from '@/components/TeamLogo'
import { deelnameRijen, deelnameVoorstel, wieSpeelde } from '@/lib/deelname'
import { korteNamen } from '@/lib/korte-namen'
import { OFFICIAL_FUNCTIE_KEYS, requiredOfficials } from '@/lib/officials-rules'
import { buildMatchSheetPdfData } from '@/lib/submit'
import { scorersVan } from '@/lib/submit/pdf'
import { magOpmerkingenZien, magTekenenVoor, magWedstrijdbladZien, ONDERTEKENAARS } from '@/lib/wedstrijdblad-toegang'
import '../../wedstrijdblad.css'
import './aftekenen.css'

export const dynamic = 'force-dynamic'

export default async function AftekenenPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params
  const payload = await getPayloadClient()
  // depth 2 zodat de kapiteins (spelers) mee opgehaald worden voor de vooraf gekende namen.
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 2 }).catch(() => null)
  // Analysewedstrijden horen niet in de competitie-wedstrijdbladflow (privé, eigen analyse-database).
  if (!match || match.analyseOnly) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site">
          <p className="empty">Wedstrijd niet gevonden.</p>
          <Link href="/">← Terug</Link>
        </div>
      </>
    )
  }

  // Supportersmodus: er is geen wedstrijdblad om af te tekenen en niets in te dienen. Stop hier, vóór
  // getOrCreateMatchSheet — anders maakt het openen van deze pagina alsnog een blad aan. Wie met testspelers mag
  // aantekenen, oefent het aftekenen; dat blijft bij de test (lib/testspelers.ts).
  if (await isSupportersMode(payload)) {
    if (!(await testRecht(payload, await getAuthUser()))) return <FlowNietNodig stap="Aftekenen" matchId={matchId} wedstrijd={String(match.title ?? '')} uitleg="De eindstand staat vast zodra de wedstrijd afgelopen is." />
    const [state, data] = [await buildMatchState(payload, Number(matchId)), testData(readSimpleScore(match))]
    const kapitein = (side: 'home' | 'away') => testNaam(testSpeler(data.stand, side, data.stand[side].kapitein))
    const t = data.stand.tekens
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site aft">
          <Uitslag thuis={state.teams.home} uit={state.teams.away} stand={`${state.score.home} – ${state.score.away}`} kop="🧪 Test" />
          {match.status === 'finished' ? (
            <AftekenenPanel
              matchId={matchId}
              test
              initialStatus="concept"
              uitslag={{ thuis: state.teams.home.name, uit: state.teams.away.name, stand: `${state.score.home} – ${state.score.away}` }}
              kleuren={{ thuis: state.teams.home.colors?.primary ?? DEFAULT_HOME_COLOR, uit: state.teams.away.colors?.primary ?? DEFAULT_AWAY_COLOR }}
              defaultNames={{ kapiteinThuis: kapitein('home'), kapiteinUit: kapitein('away') }}
              signatures={Object.fromEntries(TEKENAARS.filter((w) => t[w]).map((w) => [w, { naam: t[w]!.naam, handtekening: t[w]!.beeld, akkoord: true, tijdstip: t[w]!.op }]))}
            />
          ) : (
            <Link href={`/scorekeeper/${matchId}`} className="aft-groot">
              Eerst de wedstrijd afsluiten
            </Link>
          )}
          <TestVerloop data={data} thuis={state.teams.home.name} uit={state.teams.away.name} />
          {match.status === 'finished' && (
            <div className="aft-hero-pdf">
              <Link className="wb-btn" href={`/scorekeeper/${matchId}`}>
                Terug naar de tafel
              </Link>
              <Link className="wb-btn" href="/demo" prefetch={false}>
                Nieuwe testwedstrijd
              </Link>
            </div>
          )}
        </div>
      </>
    )
  }

  const sheet = await getOrCreateMatchSheet(payload, matchId)
  const user = await getAuthUser()
  const blessureKantenLijst = await blessureKanten(payload, user as unknown as AuthedUser | null, Number(matchId))
  const forfait = ((sheet.forfait as { uitslag?: string } | undefined)?.uitslag ?? 'geen') !== 'geen'
  const afgelopen = match.status === 'finished' || forfait
  const built = await buildMatchSheet(payload, Number(matchId)).catch(() => null)

  // Vooraf gekende namen zodat niemand z'n naam hoeft te typen: kapiteins uit de wedstrijd, de
  // scheidsrechter uit het (toegewezen) wedstrijdblad.
  const naamVan = (c: unknown): string | undefined =>
    c && typeof c === 'object' ? (c as { name?: string }).name || undefined : undefined
  const refereeRes = await payload
    .find({ collection: 'matchsheets', where: { match: { equals: Number(matchId) } }, depth: 2, limit: 1 })
    .catch(() => null)
  const defaultNames = {
    kapiteinThuis: naamVan(match.homeCaptain),
    kapiteinUit: naamVan(match.awayCaptain),
    scheidsrechter: naamVan(refereeRes?.docs[0]?.assignedReferee),
  }

  // Klachten over dit blad (federatie en de staf van beide clubs zien ze; lib/klacht.ts).
  const relIdK = (v: unknown) => (v && typeof v === 'object' ? Number((v as { id?: unknown }).id) : v == null ? null : Number(v))
  const homeClubId = match.homeTeam && typeof match.homeTeam === 'object' ? relIdK((match.homeTeam as { club?: unknown }).club) : null
  const awayClubId = match.awayTeam && typeof match.awayTeam === 'object' ? relIdK((match.awayTeam as { club?: unknown }).club) : null
  const klachtenRes = await payload.find({ collection: 'klachten', where: { match: { equals: Number(matchId) } }, depth: 1, sort: '-createdAt', limit: 20, overrideAccess: true }).catch(() => ({ docs: [] }))
  const eigenClub = userClubId(user)
  const zietKlachten = isFederationLevel(user) || (hasRole(user, 'club-beheerder', 'club-medewerker') && [homeClubId, awayClubId].some((c) => c != null && String(c) === String(eigenClub)))
  const klachtLijst: KlachtInfo[] = zietKlachten
    ? klachtenRes.docs.map((k) => ({
        id: Number(k.id),
        club: k.club && typeof k.club === 'object' ? String(k.club.name ?? '') : '',
        reden: String(k.reden ?? ''),
        status: String(k.status ?? 'open'),
        beslissing: k.beslissing ? String(k.beslissing) : null,
        op: String(k.createdAt),
        voorbehoud: k.soort === 'voorbehoud',
        bekrachtigTegen: k.bekrachtigTegen ? String(k.bekrachtigTegen) : null,
        relaas: k.relaas ? String(k.relaas) : null,
        // De club van die ploeg beantwoordt een voorbehoud (de federatie kan het ook in haar naam).
        magBeantwoorden: isFederationLevel(user) || (hasRole(user, 'club-beheerder', 'club-medewerker') && relIdK(k.club) === Number(eigenClub)),
      }))
    : []
  const klachtReden = klachtWeigering(user, {
    bladStatus: String(sheet.status ?? ''),
    homeClub: homeClubId,
    awayClub: awayClubId,
    openKlachtVanClub: klachtenRes.docs.some((k) => k.status === 'open' && k.soort !== 'voorbehoud' && relIdK(k.club) === Number(eigenClub)),
  })
  const klachtMag = klachtReden == null

  // Dezelfde gegevens als de PDF: wat de kapitein hier ziet, is exact wat er op het blad staat.
  const blad = await buildMatchSheetPdfData(payload, matchId).catch(() => null)
  const magPdf = await magWedstrijdbladZien(payload, user, matchId)
  if (blad && !(await magOpmerkingenZien(payload, user, matchId))) blad.opmerkingen = undefined
  const ff = String((sheet.forfait as { uitslag?: string } | undefined)?.uitslag ?? 'geen')
  const nietNodig = [...(ff === 'thuis' || ff === 'dubbel' ? ['kapiteinThuis' as const] : []), ...(ff === 'uit' || ff === 'dubbel' ? ['kapiteinUit' as const] : [])]
  const thuis = built?.teams.home.name ?? blad?.homeTeam ?? 'Thuis'
  const uit = built?.teams.away.name ?? blad?.awayTeam ?? 'Uit'
  const score = blad?.score ?? built?.totals
  const kleur = { home: clubColors(match.homeTeam)?.primary ?? DEFAULT_HOME_COLOR, away: clubColors(match.awayTeam)?.primary ?? DEFAULT_AWAY_COLOR }
  const mag = await magTekenenVoor(payload, user, match, sheet)
  // Wie speelde, weet het systeem uit het veld en de wissels (lib/deelname.ts). Enkel na een wedstrijd op papier is het een
  // stap voor de scheidsrechter; anders kan hij het bij "Kijk het blad na" verbeteren als er een wissel vergeten werd. De
  // namen gaan enkel mee naar wie dit blad mag zien.
  const metSpelers = refereeRes?.docs[0]
  const speelde = ff === 'geen' && afgelopen && magPdf && metSpelers && sheet.status !== 'ingediend' ? await wieSpeelde(payload, matchId, metSpelers) : null
  const kanten = (['home', 'away'] as const).map((side) => {
    const rijen = deelnameRijen(side === 'home' ? metSpelers?.homeLineup : metSpelers?.awayLineup)
    const kort = korteNamen(rijen.map((r) => r.naam))
    return { side, ploeg: side === 'home' ? thuis : uit, kleur: kleur[side], spelers: rijen.map(({ id, naam, rugnummer }, i) => ({ id, naam, rugnummer, kort: kort[i] })) }
  })
  const officials = (sheet.officials ?? {}) as Record<string, string>
  const verplicht = match.reeks ? requiredOfficials(regelReeks(match)) : []
  const vooraf: Vooraf = {
    speelde: speelde && !speelde.bekend ? { kanten, gekozen: { home: deelnameVoorstel(speelde.home, kanten[0].spelers), away: deelnameVoorstel(speelde.away, kanten[1].spelers) } } : null,
    officials: magPdf && verplicht.length && match.reeks ? { velden: OFFICIAL_FUNCTIE_KEYS.filter((k) => verplicht.includes(k) || officials[k]?.trim()), namen: officials, reeks: regelReeks(match), ploegen: { home: thuis, away: uit } } : null,
  }
  const ploegBlok = (side: 'home' | 'away') => {
    const lineup = side === 'home' ? (blad?.homeLineup ?? []) : (blad?.awayLineup ?? [])
    const iemand = lineup.some((r) => r.deelgenomen)
    const scorers = blad?.goals ? scorersVan(blad.goals, side) : []
    return (
      <div className="aft-ploegblok">
        <h4>{side === 'home' ? thuis : uit}</h4>
        {lineup.length === 0 ? (
          <p className="aft-dim">Geen opstelling{blad?.forfait ? ' (forfait)' : ''}.</p>
        ) : (
          <ul className="aft-lijst">
            {lineup.map((r) => (
              <li key={`${r.rugnummer}-${r.name}`} className={iemand && !r.deelgenomen ? 'bank' : undefined}>
                <span className="aft-rug">{r.rugnummer ?? '–'}</span>
                <span className="aft-speler">
                  {r.name}
                  {r.kapitein && <span className="aft-k" title="Kapitein">K</span>}
                </span>
                {scorers.find((sc) => sc.naam === r.name)?.punten ? <span className="aft-ptn">{scorers.find((sc) => sc.naam === r.name)?.punten} ptn</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site aft">
        <MatchDayNav matchId={matchId} current="aftekenen" />

        <Uitslag
          thuis={{ name: thuis, logoUrl: clubLogoUrl(match.homeTeam), logoFit: clubLogoFit(match.homeTeam) }}
          uit={{ name: uit, logoUrl: clubLogoUrl(match.awayTeam), logoFit: clubLogoFit(match.awayTeam) }}
          stand={score ? `${score.home} – ${score.away}` : '–'}
          kop={blad?.status?.label}
          onder={blad?.forfait ? `Forfait: ${blad.forfait}` : blad?.halfScores ? `Rust ${blad.halfScores.home[0]} – ${blad.halfScores.away[0]}` : undefined}
        />

        {!afgelopen && (
          <Link href={`/scorekeeper/${matchId}`} className="aft-groot">
            Eerst de wedstrijd afsluiten
          </Link>
        )}

        {/* Kwetsuren horen op het blad: geef ze door vóór het aftekenen. */}
        {blessureKantenLijst.length > 0 && afgelopen && sheet.status !== 'ingediend' && (
          <details className="aft-blessure">
            <summary><Ic>🚑</Ic> Blessure doorgeven</summary>
            <BlessureMelden matchId={matchId} kanten={blessureKantenLijst} />
          </details>
        )}

        <AftekenenPanel
          matchId={matchId}
          initialStatus={(sheet.status as string) ?? 'concept'}
          afgelopen={afgelopen}
          uitslag={{ thuis, uit, stand: score ? `${score.home} – ${score.away}` : '–' }}
          kleuren={{ thuis: kleur.home, uit: kleur.away }}
          nietNodig={nietNodig}
          mag={mag}
          vooraf={vooraf}
          defaultNames={defaultNames}
          // Het beeld van een handtekening enkel voor wie ook het blad mag zien; een ander ziet dát er getekend is.
          signatures={Object.fromEntries(
            ONDERTEKENAARS.map((w) => {
              const s = (sheet[w] ?? {}) as SignatureData
              return [w, { naam: s.naam, akkoord: s.akkoord, tijdstip: s.tijdstip, handtekening: magPdf ? s.handtekening : null }]
            }),
          )}
        />

        {blad && (
          <details className="aft-samenvatting">
            <summary>Kijk het blad na</summary>
            <div className="aft-ploegen">
              {ploegBlok('home')}
              {ploegBlok('away')}
            </div>
            {speelde?.bekend && mag.includes('scheidsrechter') && <SpeeldeWijzigen matchId={matchId} kanten={kanten} begin={{ home: speelde.home, away: speelde.away }} />}
            {!blad.forfait && (
              <dl className="aft-tellers">
                <div><dt>Kruisjes</dt><dd>{blad.crosses ? `${blad.crosses.home} – ${blad.crosses.away}` : '–'}</dd></div>
                <div><dt>Time-outs</dt><dd>{blad.timeouts ? `${blad.timeouts.home[0] + blad.timeouts.home[1]} – ${blad.timeouts.away[0] + blad.timeouts.away[1]}` : '–'}</dd></div>
                <div><dt>Wissels</dt><dd>{blad.substitutions?.length ?? 0}</dd></div>
              </dl>
            )}
            {blad.opmerkingen && <p className="aft-opm"><strong>Opmerkingen en kwetsuren:</strong> {blad.opmerkingen}</p>}
          </details>
        )}
        {magPdf && (
          <div className="aft-hero-pdf">
            <a className="wb-btn" href={`/api/matchsheet/${matchId}/pdf`} target="_blank" rel="noreferrer"><Ic>📄</Ic> PDF</a>
            <a className="wb-btn" href={`/api/matchsheet/${matchId}/pdf?download=1`}><Ic>⬇</Ic> Download</a>
          </div>
        )}

        {sheet.status === 'ingediend' || klachtLijst.length > 0 ? (
          <KlachtIndienen matchId={matchId} klachten={klachtLijst} magIndienen={klachtMag} weigering={klachtReden} />
        ) : null}
      </div>
    </>
  )
}

type PloegKop = { name: string; logoUrl: string | null; logoFit: Parameters<typeof TeamLogo>[0]['logoFit'] }
function Uitslag({ thuis, uit, stand, kop, onder }: { thuis: PloegKop; uit: PloegKop; stand: string; kop?: string; onder?: string }) {
  const ploeg = (p: PloegKop) => (
    <div className="aft-hero-ploeg">
      <TeamLogo name={p.name} logoUrl={p.logoUrl} logoFit={p.logoFit} size={48} />
      <strong>{p.name}</strong>
    </div>
  )
  return (
    <section className="aft-hero" aria-label="Uitslag">
      {ploeg(thuis)}
      <div className="aft-hero-uitslag">
        {kop && <span className="aft-status">{kop}</span>}
        <b className="aft-hero-cijfers">{stand}</b>
        {onder && <small>{onder}</small>}
      </div>
      {ploeg(uit)}
    </section>
  )
}
