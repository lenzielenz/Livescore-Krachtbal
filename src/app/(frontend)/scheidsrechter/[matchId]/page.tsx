import { regelReeks } from '@/lib/beker'
import Link from 'next/link'

import { FlowNietNodig } from '@/components/FlowNietNodig'
import { MatchDayNav } from '@/components/MatchDayNav'
import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel, userOfficialId } from '@/lib/access'
import { AftrapVerschuiven } from '@/components/AftrapVerschuiven'
import { BlessureMelden } from '@/components/BlessureMelden'
import { aftrapGeschiedenis, aftrapRechten, volgendeOpTerrein } from '@/lib/aftrap'
import { mayScoreMatch, refereeMayHandleMatch, type AuthedUser } from '@/lib/api-auth'
import { afgelastingenLijst, magAfgelasten } from '@/lib/afgelasting'
import { blessureKanten } from '@/lib/blessure'
import { buildMatchState } from '@/lib/match-engine'
import { countLineup, SELECTIE_MIN } from '@/lib/match-readiness'
import { buildRoster, getOrCreateMatchSheet } from '@/lib/matchsheet-data'
import { magWedstrijdbladZien } from '@/lib/wedstrijdblad-toegang'
import { isReleaseTime } from '@/lib/matchsheet-workflow'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { vereisteOfficialsTekst } from '@/lib/reeksen'
import { isSupportersMode } from '@/lib/score-mode'
import { DeelnameBevestigen, type DeelnameKant } from './DeelnameBevestigen'
import { Afgelasten } from './Afgelasten'
import { RapportPaneel } from './RapportPaneel'
import { RefereePanel } from './RefereePanel'
import { SpelerControle, type ControleRij } from './SpelerControle'
import { VoorbehoudPaneel, type BladRij } from './VoorbehoudPaneel'
import '../../wedstrijdblad.css'
import { formatDateTimeBE } from '@/lib/datetime'
import { formatKmTarief } from '@/lib/vergoeding'
import { kmTarief } from '@/lib/vergoeding-data'
import { aanleidingenVanBlad, rapportenVanWedstrijd } from '@/lib/sr-rapport'

export const dynamic = 'force-dynamic'

// De wedstrijdpagina van de scheidsrechter, in drie tabbladen volgens de wedstrijddag (in plaats van alles onder
// elkaar): VÓÓR (spelers controleren, materiële keuring, officials, vrijgeven, afgelasten, aftrap, forfait),
// TIJDENS (naar het aantekenen, voorbehoud en uitsluiting, blessure, noodblad) en NA (wie speelde, eindstand,
// scheidsrechtersrapport, vergoeding). Het tabblad dat bij de stand van de wedstrijd hoort, opent vanzelf; bovenaan
// staat telkens wat nog moet.
type Fase = 'voor' | 'tijdens' | 'na'
const FASEN: { k: Fase; label: string }[] = [
  { k: 'voor', label: 'Vóór de wedstrijd' },
  { k: 'tijdens', label: 'Tijdens' },
  { k: 'na', label: 'Na de wedstrijd' },
]

export default async function ScheidsrechterPage({ params, searchParams }: { params: Promise<{ matchId: string }>; searchParams: Promise<{ fase?: string }> }) {
  const { matchId } = await params
  const faseVraag = (await searchParams).fase
  const payload = await getPayloadClient()
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
  // Analysewedstrijden horen niet in de competitie-wedstrijdbladflow (privé, eigen analyse-database).
  if (!match || match.analyseOnly) {
    return (
      <>
        <SiteHeader active="scheidsrechters" />
        <div className="site">
          <p className="empty">Wedstrijd niet gevonden.</p>
          <Link href="/">← Terug</Link>
        </div>
      </>
    )
  }

  // Supportersmodus: er is geen akkoord te geven. Dit paneel liep daar zelfs vast — de startknop
  // wachtte op opstellingen en een keuring die nooit komen, en de doorlink naar het aantekenen
  // hing achter een wedstrijdbladstatus die op 'concept' bleef staan. Stop hier, vóór
  // getOrCreateMatchSheet: anders maakt het openen van deze pagina een blad aan voor een
  // wedstrijd die er geen hoort te hebben.
  if (await isSupportersMode(payload)) {
    return (
      <FlowNietNodig
        stap="Scheidsrechter"
        matchId={matchId}
        wedstrijd={String(match.title ?? '')}
        uitleg="Het platform staat op vrije livescore: er is geen wedstrijdblad vrij te geven en geen akkoord nodig om te starten."
        sectie="scheidsrechters"
      />
    )
  }

  // Deze pagina toont wie op de lijst staat, wie nog niet in orde is en het rapport. Dat is enkel voor wie bij deze
  // wedstrijd hoort: scheidsrechter, federatie, de staf en coaches van beide ploegen, hun spelers en de aantekentafel.
  const user = await getAuthUser()
  if (!(await magWedstrijdbladZien(payload, user, matchId)) && !(user && (await mayScoreMatch(payload, user as unknown as AuthedUser, matchId)))) {
    return (
      <>
        <SiteHeader active="scheidsrechters" />
        <div className="site">
          <h1 className="page-title">{String(match.title ?? 'Wedstrijd')}</h1>
          <p className="empty">Enkel voor de scheidsrechter en de twee ploegen.</p>
          {user ? <Link href={`/match/${matchId}`}>← Naar de wedstrijd</Link> : <Link href="/inloggen">Log in →</Link>}
        </div>
      </>
    )
  }

  const settings = await payload.findGlobal({ slug: 'settings', depth: 0 }).catch(() => null)
  const releaseMinutes = (settings as { releaseMinutesBefore?: number } | null)?.releaseMinutesBefore ?? 60
  const released = isReleaseTime(match.date as string, releaseMinutes, new Date())

  await getOrCreateMatchSheet(payload, matchId)
  const sheetFull = await payload.find({
    collection: 'matchsheets',
    where: { match: { equals: matchId } },
    depth: 2,
    limit: 1,
  })
  const sheet = sheetFull.docs[0]

  // Afgeleide eindstand voor de SR-eindscore-bevestiging (null als de opbouw faalt).
  const liveState = await buildMatchState(payload, Number(matchId)).catch(() => null)

  // Rol bepalen: enkel de federatie ziet de vrijgavecode (om ze door te geven aan de SR).
  const isFederation = isFederationLevel(user)
  // De controle per speler: wie staat op de lijst, is hij volgens het reglement in orde (dezelfde
  // controle als bij het opstellen), en heeft de scheidsrechter hem gecontroleerd?
  const magControleren = isFederation || (hasRole(user, 'scheidsrechter') && (await refereeMayHandleMatch(payload, user as unknown as AuthedUser, Number(matchId))))
  const controleVan = async (side: 'home' | 'away'): Promise<ControleRij[]> => {
    const roster = await buildRoster(payload, matchId, side).catch(() => null)
    const perId = new Map((roster?.players ?? []).map((p) => [p.id, p]))
    const rijen = ((side === 'home' ? sheet?.homeLineup : sheet?.awayLineup) ?? []) as { player?: unknown; rugnummer?: number | null; ibGecontroleerd?: boolean | null }[]
    return rijen.map((r) => {
      const id = Number(r.player && typeof r.player === 'object' ? (r.player as { id: number }).id : r.player)
      const p = perId.get(id)
      const naam = r.player && typeof r.player === 'object' ? String((r.player as { name?: unknown }).name ?? '') : (p?.name ?? `#${id}`)
      return {
        id,
        rugnummer: r.rugnummer ?? null,
        naam,
        // De reden (keuring, schorsing) gaat enkel de scheidsrechter aan; de anderen zien dat er iets is.
        blokkade: !p ? 'hoort niet (meer) bij deze ploeg' : p.selectability.level === 'block' ? (magControleren ? p.selectability.reasons.join(' ') : 'niet in orde') : null,
        gecontroleerd: Boolean(r.ibGecontroleerd),
      }
    })
  }
  const controle = { home: await controleVan('home'), away: await controleVan('away') }
  const magAfgelastenHier = await magAfgelasten(payload, user as unknown as AuthedUser | null, Number(matchId))
  // De laatste afgelasting die nog speelt (gemeld), of anders de jongste — enkel zolang de wedstrijd afgelast is
  // of net herpland werd.
  const afgelastingen = await afgelastingenLijst(payload, { match: { equals: Number(matchId) } }, 1)
  const afgelasting = afgelastingen[0] && (match.afgelast || afgelastingen[0].status === 'herpland') ? afgelastingen[0] : null
  // Aftrap verschuiven (file, ziekte, uitloop, of vroeger als een wedstrijd ervoor wegvalt).
  const aftrapMatch = match.status === 'scheduled' && !match.afgelast ? await payload.findByID({ collection: 'matches', id: Number(matchId), depth: 1, overrideAccess: true }) : null
  const aftrapRecht = aftrapMatch ? await aftrapRechten(payload, user as unknown as AuthedUser | null, aftrapMatch as never) : null
  const aftrapVolgende = aftrapRecht?.meeschuiven && aftrapMatch ? await volgendeOpTerrein(payload, aftrapMatch as never) : []
  const aftrapLog = aftrapRecht?.wijzigen ? await aftrapGeschiedenis(payload, Number(matchId)) : []
  const blessureKantenLijst = await blessureKanten(payload, user as unknown as AuthedUser | null, Number(matchId))
  const backupRef = sheet?.backupReferee as { name?: string } | number | null | undefined
  const backupRefereeName = backupRef && typeof backupRef === 'object' ? (backupRef.name ?? null) : null

  const deelnameKanten: DeelnameKant[] = [
    { side: 'home', teamNaam: liveState?.teams.home.name ?? 'Thuis', spelers: deelnameSpelers(sheet?.homeLineup as DeelnameRij[]) },
    { side: 'away', teamNaam: liveState?.teams.away.name ?? 'Uit', spelers: deelnameSpelers(sheet?.awayLineup as DeelnameRij[]) },
  ]

  const releaseAt = new Date(new Date(match.date as string).getTime() - releaseMinutes * 60_000)

  // Welk tabblad opent: wat de scheidsrechter vroeg, anders volgens de stand van de wedstrijd.
  const status = String(liveState?.match.status ?? match.status ?? 'scheduled')
  const fase: Fase = faseVraag === 'voor' || faseVraag === 'tijdens' || faseVraag === 'na' ? faseVraag : status === 'finished' ? 'na' : status === 'live' ? 'tijdens' : 'voor'
  const blad = (sheet ?? {}) as { keuringBevestigd?: boolean; wedstrijdstart?: { akkoord?: boolean }; wedstrijdeinde?: { akkoord?: boolean }; scheidsrechter?: { akkoord?: boolean }; status?: string }
  const nietGecontroleerd = [...controle.home, ...controle.away].filter((r) => !r.gecontroleerd || r.blokkade).length
  // Per fase: wat moet er nog (een bolletje met een getal op het tabblad) — of klaar (✓).
  const teDoen: Record<Fase, string[]> = {
    voor: [
      ...(nietGecontroleerd ? [`${nietGecontroleerd} speler${nietGecontroleerd === 1 ? '' : 's'} controleren`] : []),
      ...(blad.keuringBevestigd ? [] : ['materiële keuring bevestigen']),
      ...(blad.wedstrijdstart?.akkoord ? [] : ['wedstrijd vrijgeven']),
    ],
    tijdens: status === 'live' ? ['de wedstrijd loopt: aantekenen'] : [],
    na:
      status === 'finished'
        ? [...(blad.wedstrijdeinde?.akkoord ? [] : ['eindstand bevestigen']), ...(blad.status === 'ingediend' ? [] : ['aftekenen en indienen'])]
        : [],
  }
  const klaar: Record<Fase, boolean> = {
    voor: teDoen.voor.length === 0,
    tijdens: status === 'finished',
    na: blad.status === 'ingediend',
  }

  const kmTekst = formatKmTarief(await kmTarief(payload))
  const aantalOnregelmatig = ((sheet?.voorbehoud ?? []) as unknown[]).length + ((sheet?.uitsluitingen ?? []) as unknown[]).length
  const officialVanBlad = Number(sheet?.assignedReferee && typeof sheet.assignedReferee === 'object' ? sheet.assignedReferee.id : sheet?.assignedReferee)
  const paneel = (f: Fase | 'uitzondering') => (
        <RefereePanel
          matchId={matchId}
          reeks={match.reeks ? regelReeks(match) : null}
          assignedRefereeId={
            typeof sheet?.assignedReferee === 'object'
              ? (sheet?.assignedReferee?.id ?? null)
              : ((sheet?.assignedReferee as number | null) ?? null)
          }
          initialStatus={(sheet?.status as string) ?? 'concept'}
          initialKeuring={(sheet?.keuring as Record<string, string>) ?? {}}
          initialKeuringBevestigd={Boolean(sheet?.keuringBevestigd)}
          initialOfficials={(sheet?.officials as Record<string, string>) ?? {}}
          initialVergoeding={{
            refereeKm: (sheet?.refereeKm as number) ?? '',
            vanToepassing: Boolean((sheet?.forfait as { vanToepassing?: boolean } | undefined)?.vanToepassing),
            gemeldThuis: Boolean((sheet?.forfait as { gemeldThuis?: boolean } | undefined)?.gemeldThuis),
            gemeldUit: Boolean((sheet?.forfait as { gemeldUit?: boolean } | undefined)?.gemeldUit),
            aantalAutos: (sheet?.forfait as { aantalAutos?: number } | undefined)?.aantalAutos ?? '',
            km: (sheet?.forfait as { km?: number } | undefined)?.km ?? '',
          }}
          initialForfaitUitslag={(sheet?.forfait as { uitslag?: string } | undefined)?.uitslag ?? 'geen'}
          initialStartAkkoord={Boolean((sheet?.wedstrijdstart as { akkoord?: boolean } | undefined)?.akkoord)}
          initialStartNaam={(sheet?.wedstrijdstart as { naam?: string } | undefined)?.naam ?? ''}
          initialEindeAkkoord={Boolean((sheet?.wedstrijdeinde as { akkoord?: boolean } | undefined)?.akkoord)}
          initialEindeNaam={(sheet?.wedstrijdeinde as { naam?: string } | undefined)?.naam ?? ''}
          matchFinished={liveState?.match.status === 'finished'}
          homeScore={liveState?.score.home ?? 0}
          awayScore={liveState?.score.away ?? 0}
          homeTeam={liveState?.teams.home.name ?? 'Thuis'}
          awayTeam={liveState?.teams.away.name ?? 'Uit'}
          spelersNietInOrde={[...controle.home, ...controle.away].filter((r) => !r.gecontroleerd || r.blokkade).length}
          lineupReady={{
            homeOk: countLineup(sheet?.homeLineup) >= SELECTIE_MIN,
            awayOk: countLineup(sheet?.awayLineup) >= SELECTIE_MIN,
          }}
          officialsHint={match.reeks ? vereisteOfficialsTekst(regelReeks(match)) : null}
          isFederation={isFederation}
          magPapieren={magControleren}
          magKwitantie={isFederation || (userOfficialId(user) != null && Number(userOfficialId(user)) === officialVanBlad)}
          fase={f}
          kmTariefTekst={kmTekst}
          vrijgaveCode={isFederation ? ((sheet?.vrijgaveCode as string | undefined) ?? null) : null}
          backupRefereeName={backupRefereeName}
          andereTafel={
            // Tekent een clubtafel deze lopende wedstrijd al aan? Dan geen knop "Naar aantekenen"
            // voor de scheidsrechter (er kan maar één aantekenaar zijn, zie claimHeld); de
            // federatie blijft er als noodrem wel door.
            liveState?.trust.claimActive &&
            liveState.trust.scorerId != null &&
            Number(liveState.trust.scorerId) !== Number((user as { id?: number } | null)?.id) &&
            !isFederation
              ? (liveState.trust.scorerName ?? 'Iemand anders')
              : null
          }
        />
  )

  return (
    <>
      <SiteHeader active="scheidsrechters" />
      <div className="site">
      <h1 className="page-title">
        Scheidsrechter <span className="brand">·</span> {String(match.title ?? '')}
      </h1>
      <MatchDayNav matchId={matchId} current="scheidsrechter" />

      <nav className="ctabs" aria-label="Fasen van de wedstrijd">
        {FASEN.map((f) => (
          <Link key={f.k} href={`/scheidsrechter/${matchId}?fase=${f.k}`} className={`ctab${f.k === fase ? ' actief' : ''}`} aria-current={f.k === fase ? 'page' : undefined}>
            <span className="ctab-icoon" aria-hidden>
              {klaar[f.k] ? '✓' : FASEN.indexOf(f) + 1}
            </span>
            <span className="ctab-tekst">{f.label}</span>
            {!klaar[f.k] && teDoen[f.k].length > 0 ? <span className="ctab-teller">{teDoen[f.k].length}</span> : null}
          </Link>
        ))}
      </nav>
      {teDoen[fase].length > 0 ? (
        <p className="sr-volgende">
          <strong>Nog te doen:</strong> {teDoen[fase].join(' · ')}
        </p>
      ) : (
        <p className="sr-volgende sr-klaar">✓ {fase === 'voor' ? 'Alles klaar vóór de wedstrijd.' : fase === 'tijdens' ? (status === 'finished' ? 'De wedstrijd is gespeeld.' : 'De wedstrijd is nog niet begonnen.') : 'Het blad is ingediend.'}</p>
      )}

      {/* Afgelast (terrein, weer)? Dan ligt de wedstrijd stil tot de federatie herplant. */}
      {afgelasting ? (
        <section className="wb-card" style={{ marginBottom: 16, borderColor: '#e0a23d' }}>
          <h2>⛈️ Afgelast — {afgelasting.reden}</h2>
          <p className="wb-sub">
            {afgelasting.status === 'gemeld'
              ? 'De federatie plant een nieuwe datum. Tot dan kan de wedstrijd niet starten.'
              : afgelasting.status === 'herpland' && afgelasting.nieuweDatum
                ? `Herpland op ${formatDateTimeBE(new Date(afgelasting.nieuweDatum))}.`
                : 'De afgelasting werd ingetrokken.'}
            {afgelasting.toelichting ? ` ${afgelasting.toelichting}` : ''}
          </p>
          {afgelasting.fotos.length > 0 && (
            <div className="af-fotos">
              {afgelasting.fotos.map((f) => (
                <a key={f} href={f} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f} alt="Omstandigheden" />
                </a>
              ))}
            </div>
          )}
        </section>
      ) : null}


      {fase !== 'voor' ? null : !released && !magControleren ? (
        <p className="wb-intro">
          De opstellingen worden zichtbaar vanaf{' '}
          {formatDateTimeBE(releaseAt, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}{' '}
          ({releaseMinutes} min vóór aanvang).
        </p>
      ) : (
        <div className="wb-grid" style={{ marginBottom: 16 }}>
          <SpelerControle matchId={matchId} side="home" titel={`Thuis — ${liveState?.teams.home.name ?? ''}`} rijen={controle.home} vergrendeld={!magControleren || sheet?.status === 'ingediend'} />
          <SpelerControle matchId={matchId} side="away" titel={`Uit — ${liveState?.teams.away.name ?? ''}`} rijen={controle.away} vergrendeld={!magControleren || sheet?.status === 'ingediend'} />
        </div>
      )}

      {paneel(fase)}

      {fase === 'voor' && !afgelasting && match.status === 'scheduled' && (
        <details className="sr-uitzondering">
          <summary>Loopt er iets anders? Afgelasten · aftrap verschuiven · forfait</summary>
          {magAfgelastenHier && (
            <section className="wb-card" style={{ marginBottom: 16 }}>
              <h2>Terrein of weer niet in orde?</h2>
              <p className="wb-sub">Gelast af met een paar foto&apos;s van de omstandigheden. De federatie plant een nieuwe datum.</p>
              <Afgelasten matchId={matchId} />
            </section>
          )}
          {aftrapRecht?.wijzigen && aftrapMatch?.date && (
            <AftrapVerschuiven
              matchId={Number(matchId)}
              aftrap={String(aftrapMatch.date)}
              magMeeschuiven={aftrapRecht.meeschuiven}
              volgende={aftrapVolgende.map((v) => ({
                id: v.id,
                titel: `${(v.homeTeam as { name?: string } | null)?.name ?? '?'} – ${(v.awayTeam as { name?: string } | null)?.name ?? '?'}`,
                aftrap: String(v.date),
              }))}
              geschiedenis={aftrapLog}
            />
          )}
          {magControleren && (
            paneel('uitzondering')
          )}
        </details>
      )}

      {fase === 'tijdens' && magControleren && (
        <details className="sr-uitzondering" open={aantalOnregelmatig > 0}>
          <summary>⚖️ Voorbehoud of uitsluiting{aantalOnregelmatig ? ` (${aantalOnregelmatig} genoteerd)` : ' noteren'}</summary>
        <VoorbehoudPaneel
          matchId={matchId}
          ploegen={{ thuis: liveState?.teams.home.name ?? 'Thuis', uit: liveState?.teams.away.name ?? 'Uit' }}
          spelers={{ thuis: deelnameKanten[0]!.spelers, uit: deelnameKanten[1]!.spelers }}
          begin={{ voorbehoud: (sheet?.voorbehoud ?? []) as BladRij[], uitsluitingen: (sheet?.uitsluitingen ?? []) as BladRij[] }}
          vergrendeld={
            sheet?.status === 'ingediend'
              ? 'Het blad is ingediend. Een voorbehoud volgt de club nu op bij de federatie.'
              : (sheet?.scheidsrechter as { akkoord?: boolean } | undefined)?.akkoord
                ? 'Je tekende af: daarna verandert er niets meer aan het blad (RCVK item 37).'
                : null
          }
          stand={liveState ? `${liveState.score.home}-${liveState.score.away}` : ''}
          rapportVolgtBegin={Boolean((sheet as { rapportVolgt?: boolean } | null)?.rapportVolgt)}
        />
        </details>
      )}

      {fase === 'na' && magControleren && (
        <RapportPaneel
          matchId={matchId}
          verplicht={sheet ? aanleidingenVanBlad(sheet as unknown as Parameters<typeof aanleidingenVanBlad>[0]) : []}
          rapporten={await rapportenVanWedstrijd(payload, Number(matchId)).catch(() => [])}
          standaardNaam={String((user as { name?: unknown } | null)?.name ?? '')}
        />
      )}

      {fase === 'na' && liveState?.match.status === 'finished' && (isFederation || hasRole(user, 'scheidsrechter')) && (
        <DeelnameBevestigen matchId={matchId} kanten={deelnameKanten} vergrendeld={sheet?.status === 'ingediend'} />
      )}

      {fase === 'tijdens' && liveState && liveState.match.status !== 'finished' && (
        <details className="sr-uitzondering">
          <summary>📝 Toestel uitgevallen? Noodblad</summary>
          <p className="wb-sub">
            Valt het aantekentoestel uit en kan niemand overnemen?{' '}
            <a href={`/api/matchsheet/${matchId}/pdf?nood=1`} target="_blank" rel="noreferrer">
              Druk het noodblad af
            </a>{' '}
            — vooraf ingevuld met de stand en de spelers — en noteer verder op papier. De federatie geeft de eindstand nadien in.
          </p>
        </details>
      )}

      {fase === 'tijdens' && blessureKantenLijst.length > 0 && (
        <details className="sr-uitzondering">
          <summary>🚑 Blessure doorgeven</summary>
          <BlessureMelden matchId={matchId} kanten={blessureKantenLijst} />
        </details>
      )}
      </div>
    </>
  )
}

type DeelnameRij = { player?: { id?: number; name?: string } | number; rugnummer?: number | null; deelgenomen?: boolean | null }
function deelnameSpelers(rows: DeelnameRij[] | undefined): DeelnameKant['spelers'] {
  return (rows ?? [])
    .map((r) => ({
      id: typeof r.player === 'object' ? Number(r.player?.id) : Number(r.player),
      naam: typeof r.player === 'object' ? (r.player?.name ?? '—') : `#${r.player}`,
      rugnummer: r.rugnummer ?? null,
      deelgenomen: Boolean(r.deelgenomen),
    }))
    .filter((s) => Number.isFinite(s.id))
}
