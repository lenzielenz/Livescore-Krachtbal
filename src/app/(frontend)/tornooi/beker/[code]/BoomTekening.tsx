import Ic from '@/components/Ic'
import Link from 'next/link'

import { TeamLogo } from '@/components/TeamLogo'
import type { Deelnemer, VakUit } from '@/lib/beker-boom'
import type { BekerBoomPagina } from '@/lib/beker-boom-server'
import type { ClubLogoMeta } from '@/lib/club-logo-lookup'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'

// De bekerboom zelf, als "podium": twee helften die naar de finale in het midden groeien, met de
// trofee en de bekerwinnaar in het centrum. Gedeeld door de gewone pagina en de schermvullende
// weergave (?weergave=scherm). Elke ploegregel draagt data-ploeg, zodat <Volg> haar weg door de
// boom kan oplichten.

type Ronde = BekerBoomPagina['boom']['rondes'][number]

export function BoomTekening({ data }: { data: BekerBoomPagina }) {
  const { boom, logos } = data
  const R = boom.rondes.length
  const finale = boom.rondes[R - 1]
  const zijRondes = boom.rondes.slice(0, R - 1)
  const helft = (n: number) => Math.ceil(n / 2)
  const links = zijRondes.map((r) => ({ ...r, vakken: r.vakken.slice(0, helft(r.vakken.length)) }))
  const rechts = zijRondes.map((r) => ({ ...r, vakken: r.vakken.slice(helft(r.vakken.length)) }))
  const paren = (vakken: VakUit[]) => {
    const out: VakUit[][] = []
    for (let i = 0; i < vakken.length; i += 2) out.push(vakken.slice(i, i + 2))
    return out
  }
  const kolom = (r: Ronde, kant: string) => (
    <section key={`${kant}${r.ronde}`} className="trn-col">
      <h2 className="trn-col-title">{r.label}</h2>
      <div className="trn-col-body">
        {paren(r.vakken).map((p, i) => (
          <div
            className={`trn-pair${p.every((v) => v.status === 'leeg') ? ' bkb-paar-leeg' : ''}`}
            key={i}
          >
            {p.map((v) => (
              <VakKaart key={`${v.ronde}-${v.plaats}`} v={v} logos={logos} />
            ))}
          </div>
        ))}
      </div>
    </section>
  )

  return (
    <main className="trn-bracket2 bkb-bracket">
      <div className="trn-side trn-side-left">{links.map((r) => kolom(r, 'l'))}</div>
      {finale && (
        <div className="trn-center bkb-centrum">
          <div className="bkb-trofee" aria-hidden>
            <Ic>🏆</Ic>
          </div>
          <h2 className="trn-col-title trn-final-title">{finale.label}</h2>
          <div className="trn-center-body">
            {finale.vakken.map((v) => (
              <VakKaart key="finale" v={v} logos={logos} />
            ))}
          </div>
          <div
            className={`bkb-winnaar${boom.kampioen ? ' bekend' : ''}`}
            data-ploeg={boom.kampioen?.key}
          >
            <span className="bkb-winnaar-lbl">Bekerwinnaar</span>
            {boom.kampioen ? (
              <span className="bkb-winnaar-naam">
                <Logo naam={boom.kampioen.naam} logos={logos} size="sm" />
                {boom.kampioen.naam}
              </span>
            ) : (
              <span className="bkb-winnaar-naam leeg">?</span>
            )}
          </div>
        </div>
      )}
      <div className="trn-side trn-side-right">{rechts.map((r) => kolom(r, 'r'))}</div>
    </main>
  )
}

/** Alle ploegen in de boom (voor "Volg je ploeg"), alfabetisch. */
export function ploegenInBoom(data: BekerBoomPagina): { key: string; naam: string }[] {
  const m = new Map<string, string>()
  for (const r of data.boom.rondes)
    for (const v of r.vakken)
      for (const d of [v.thuis, v.uit]) if (d) m.set(d.key, d.naam + (d.code ? ` (${d.code})` : ''))
  return [...m]
    .map(([key, naam]) => ({ key, naam }))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
}

function Logo({
  naam,
  logos,
  size = 'xs',
}: {
  naam: string
  logos: Record<string, ClubLogoMeta>
  size?: 'xs' | 'sm'
}) {
  const l = logos[naam]
  return l?.logoUrl ? (
    <TeamLogo name={naam} logoUrl={l.logoUrl} logoFit={l.logoFit} size={size} />
  ) : null
}

function wanneer(v: VakUit): string | null {
  if (!v.datum) return null
  if (v.datum.length > 10)
    return `${formatDateBE(v.datum, { weekday: 'short', day: 'numeric', month: 'short' })} ${formatTimeBE(v.datum)}`
  const d = formatDateBE(`${v.datum}T12:00:00Z`, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return v.uur ? `${d} ${v.uur}` : d
}

export function VakKaart({ v, logos }: { v: VakUit; logos: Record<string, ClubLogoMeta> }) {
  if (v.status === 'leeg') return <div className="trn-match bkb-leeg" aria-hidden />
  const klaar = v.status === 'gespeeld'
  const Rij = ({ kant }: { kant: 'thuis' | 'uit' }) => {
    const d: Deelnemer | null = v[kant]
    const kand = v.kandidaten[kant]
    const won = v.winnaar === kant
    const verloren = klaar && v.winnaar && v.winnaar !== kant
    const vg = v.voorgift[kant]
    return (
      <div
        className={`trn-row ${won ? 'won' : ''} ${verloren ? 'lost' : ''}`}
        data-ploeg={d?.key}
        data-mogelijk={d ? undefined : v.kandidaatKeys[kant].join(' ') || undefined}
        title={d ? 'Tik: volg deze ploeg door de boom' : undefined}
      >
        {d && (
          <span className="trn-row-logo">
            <Logo naam={d.naam} logos={logos} />
          </span>
        )}
        <span className="trn-row-name">
          {d ? (
            <>
              {d.naam}
              {d.code && <span className="bkb-code"> {d.code}</span>}
            </>
          ) : kand.length > 0 ? (
            <span className="bkb-kand">
              Winnaar {kand.length <= 2 ? kand.join(' / ') : `van ${kand.length} ploegen`}
            </span>
          ) : v.status === 'vrij' ? (
            <span className="bkb-kand">vrij</span>
          ) : (
            '— te bepalen —'
          )}
          {vg > 0 && (
            <span className="bkb-voorgift" title="Voorgift">
              +{vg}
            </span>
          )}
        </span>
        <span className="trn-row-score">
          {v.score ? v.score[kant] : won && !v.score ? '✓' : ''}
        </span>
      </div>
    )
  }
  const badge =
    v.status === 'live'
      ? 'LIVE'
      : v.status === 'gespeeld'
        ? v.score
          ? 'EINDE'
          : 'DOOR'
        : v.status === 'vrij'
          ? 'VRIJ'
          : v.status === 'te_spelen'
            ? 'TE SPELEN'
            : 'WACHT'
  const cls = v.status === 'live' ? 'live' : klaar ? 'finished' : 'pending'
  const ploegen = [v.thuis?.key, v.uit?.key].filter(Boolean).join(' ')
  // Ploegen die hier nog kunnen opduiken ("Winnaar … / …") — hun mogelijke weg vooruit.
  const mogelijk = [...v.kandidaatKeys.thuis, ...v.kandidaatKeys.uit].join(' ')
  const kop = (
    <div className="trn-match-head">
      <span className="trn-match-label">{wanneer(v) ?? ''}</span>
      <span className={`trn-match-badge ${cls}`}>{badge}</span>
    </div>
  )
  const klassen = `trn-match ${cls} bkb-vak bkb-${v.status}${v.winnaar ? ' bkb-beslist' : ''}`
  if (v.status === 'vrij') {
    // Bye: één slanke regel — de ploeg gaat zonder spelen door.
    return (
      <div className={klassen} data-ploegen={ploegen} data-mogelijk={mogelijk || undefined}>
        <Rij kant={v.thuis || v.kandidaten.thuis.length ? 'thuis' : 'uit'} />
      </div>
    )
  }
  const inhoud = (
    <>
      {v.matchId ? (
        <Link href={`/match/${v.matchId}`} className="bkb-kop-link" title="Naar de wedstrijd">
          {kop}
        </Link>
      ) : (
        kop
      )}
      {v.terrein && <div className="trn-match-plan"><Ic>📍</Ic> {v.terrein}</div>}
      <Rij kant="thuis" />
      <Rij kant="uit" />
    </>
  )
  return (
    <div className={klassen} data-ploegen={ploegen} data-mogelijk={mogelijk || undefined}>
      {inhoud}
    </div>
  )
}
