import Link from 'next/link'
import { notFound } from 'next/navigation'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { TeamLogo } from '@/components/TeamLogo'
import { BEKERS } from '@/lib/beker'
import type { Deelnemer, VakUit } from '@/lib/beker-boom'
import { laadBekerBoom } from '@/lib/beker-boom-server'
import type { ClubLogoMeta } from '@/lib/club-logo-lookup'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { BracketZoom } from '../../[id]/BracketZoom'
import '../../tornooi.css'
import '../beker.css'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const b = BEKERS.find((x) => x.code === code.toUpperCase())
  return { title: b ? `${b.naam} · Bekerboom` : 'Bekerboom' }
}

// De bekerboom van één beker, zoals de federatie hem tekent: van de 1/16e finale tot de finale.
// Alles is afgeleid (lib/beker-boom.ts): wie wint, schuift vanzelf door naar het volgende vak. Een
// wedstrijd die bezig is, linkt naar haar live-pagina — dáár loopt de stand realtime mee.
export default async function BekerBoomPagina({ params }: { params: Promise<{ code: string }> }) {
  const { code: ruw } = await params
  const code = ruw.toUpperCase()
  const payload = await getPayloadClient()
  const data = await laadBekerBoom(payload, code)
  if (!data) notFound()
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
  const kolom = (r: { ronde: string; label: string; vakken: VakUit[] }, kant: string) => (
    <section key={`${kant}${r.ronde}`} className="trn-col">
      <h2 className="trn-col-title">{r.label}</h2>
      <div className="trn-col-body">
        {paren(r.vakken).map((p, i) => (
          <div className="trn-pair" key={i}>
            {p.map((v) => (
              <VakKaart key={`${v.ronde}-${v.plaats}`} v={v} logos={logos} />
            ))}
          </div>
        ))}
      </div>
    </section>
  )
  const live = boom.rondes.flatMap((r) => r.vakken).filter((v) => v.status === 'live')

  return (
    <>
      <SiteHeader active="tornooi" />
      <div className="trn-page bkb-page">
        <header className="trn-top">
          <Link href="/tornooi" className="trn-basis">
            ← <span className="trn-basis-naam">Tornooien</span>
          </Link>
          <span className="trn-home">
            <span className="brand"><Ic>🏆</Ic> {data.naam}</span> · Beker van België {data.seizoen.replace('-', '–')}
          </span>
        </header>

        {/* Elke beker één tik verder: zo gaat iedereen meteen naar zijn eigen reeks. */}
        <nav className="bkb-tabs" aria-label="Bekers">
          {BEKERS.map((b) => (
            <Link key={b.code} href={`/tornooi/beker/${b.code}`} className={`bkb-tab${b.code === code ? ' actief' : ''}`} aria-current={b.code === code ? 'page' : undefined}>
              {b.naam.replace('Beker ', '')}
            </Link>
          ))}
        </nav>

        {boom.kampioen && (
          <div className="trn-champion">
            <Ic>🏆</Ic> Bekerwinnaar: <Logo naam={boom.kampioen.naam} logos={logos} size="sm" />
            <strong>{boom.kampioen.naam}</strong>
          </div>
        )}
        {live.length > 0 && (
          <div className="bkb-live">
            <span className="trn-hub-dot" aria-hidden /> Nu bezig:{' '}
            {live.map((v, i) => (
              <span key={v.matchId ?? i}>
                {i > 0 && ' · '}
                <Link href={`/match/${v.matchId}`}>
                  {v.thuis?.naam} – {v.uit?.naam}
                </Link>
              </span>
            ))}
          </div>
        )}

        <BracketZoom>
          <main className="trn-bracket2 bkb-bracket">
            <div className="trn-side trn-side-left">{links.map((r) => kolom(r, 'l'))}</div>
            {finale && (
              <div className="trn-center">
                <h2 className="trn-col-title trn-final-title">{finale.label}</h2>
                <div className="trn-center-body">
                  {finale.vakken.map((v) => (
                    <VakKaart key="finale" v={v} logos={logos} />
                  ))}
                </div>
              </div>
            )}
            <div className="trn-side trn-side-right">{rechts.map((r) => kolom(r, 'r'))}</div>
          </main>
        </BracketZoom>

        {/* Op een gsm is de hele boom te klein om te lezen: daar dezelfde vakken als lijst per
            ronde, zonder de byes en de lege vakken. */}
        <section className="bkb-lijst" aria-label="Wedstrijden per ronde">
          {boom.rondes.map((r) => {
            const zichtbaar = r.vakken.filter((v) => v.status !== 'leeg' && v.status !== 'vrij' && (v.thuis || v.uit))
            if (!zichtbaar.length) return null
            return (
              <div key={r.ronde} className="bkb-lijst-ronde">
                <h2 className="trn-col-title">{r.label}</h2>
                {zichtbaar.map((v) => (
                  <VakKaart key={`${v.ronde}-${v.plaats}`} v={v} logos={logos} />
                ))}
              </div>
            )
          })}
        </section>

        <p className="bkb-bron">
          Loting en boom: <a href="https://www.krachtbal.be/bekercompetitie.php" target="_blank" rel="noreferrer">krachtbal.be</a>.
          Uitslagen uit livescore; de voorgift (+3 per reeksverschil) telt mee voor wie doorgaat.
        </p>
      </div>
    </>
  )
}

function Logo({ naam, logos, size = 'xs' }: { naam: string; logos: Record<string, ClubLogoMeta>; size?: 'xs' | 'sm' }) {
  const l = logos[naam]
  return l?.logoUrl ? <TeamLogo name={naam} logoUrl={l.logoUrl} logoFit={l.logoFit} size={size} /> : null
}

function wanneer(v: VakUit): string | null {
  if (!v.datum) return null
  // Echte wedstrijd: volledig tijdstip. Enkel boom: datum (+ uur uit de PDF).
  if (v.datum.length > 10) return `${formatDateBE(v.datum, { weekday: 'short', day: 'numeric', month: 'short' })} ${formatTimeBE(v.datum)}`
  const d = formatDateBE(`${v.datum}T12:00:00Z`, { weekday: 'short', day: 'numeric', month: 'short' })
  return v.uur ? `${d} ${v.uur}` : d
}

function VakKaart({ v, logos }: { v: VakUit; logos: Record<string, ClubLogoMeta> }) {
  if (v.status === 'leeg') return <div className="trn-match bkb-leeg" aria-hidden />
  const klaar = v.status === 'gespeeld'
  const Rij = ({ kant }: { kant: 'thuis' | 'uit' }) => {
    const d: Deelnemer | null = v[kant]
    const kand = v.kandidaten[kant]
    const won = v.winnaar === kant
    const verloren = klaar && v.winnaar && v.winnaar !== kant
    const vg = v.voorgift[kant]
    return (
      <div className={`trn-row ${won ? 'won' : ''} ${verloren ? 'lost' : ''}`}>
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
            <span className="bkb-kand">Winnaar {kand.length <= 2 ? kand.join(' / ') : `van ${kand.length} ploegen`}</span>
          ) : v.status === 'vrij' ? (
            <span className="bkb-kand">vrij</span>
          ) : (
            '— te bepalen —'
          )}
          {vg > 0 && <span className="bkb-voorgift" title="Voorgift">+{vg}</span>}
        </span>
        <span className="trn-row-score">{v.score ? v.score[kant] : ''}</span>
      </div>
    )
  }
  const badge =
    v.status === 'live' ? 'LIVE' : v.status === 'gespeeld' ? (v.score ? 'EINDE' : 'DOOR') : v.status === 'vrij' ? 'VRIJ' : v.status === 'te_spelen' ? 'TE SPELEN' : 'WACHT'
  const cls = v.status === 'live' ? 'live' : klaar ? 'finished' : 'pending'
  const inhoud = (
    <>
      <div className="trn-match-head">
        <span className="trn-match-label">{v.status === 'vrij' ? 'Vrij' : wanneer(v) ?? ''}</span>
        <span className={`trn-match-badge ${cls}`}>{badge}</span>
      </div>
      {v.terrein && v.status !== 'vrij' && <div className="trn-match-plan"><Ic>📍</Ic> {v.terrein}</div>}
      {v.status === 'vrij' ? (
        <Rij kant={v.thuis || v.kandidaten.thuis.length ? 'thuis' : 'uit'} />
      ) : (
        <>
          <Rij kant="thuis" />
          <Rij kant="uit" />
        </>
      )}
    </>
  )
  return v.matchId ? (
    <Link href={`/match/${v.matchId}`} className={`trn-match ${cls} bkb-vak bkb-${v.status}`}>
      {inhoud}
    </Link>
  ) : (
    <div className={`trn-match ${cls} bkb-vak bkb-${v.status}`}>{inhoud}</div>
  )
}
