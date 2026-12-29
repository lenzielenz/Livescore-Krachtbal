import Link from 'next/link'
import { notFound } from 'next/navigation'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { BEKERS } from '@/lib/beker'
import { laadBekerBoom, type BekerBoomPagina } from '@/lib/beker-boom-server'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { BracketZoom } from '../../[id]/BracketZoom'
import '../../tornooi.css'
import '../beker.css'
import { BoomTekening, ploegenInBoom, VakKaart } from './BoomTekening'
import { FitScherm, VolledigSchermKnop } from './FitScherm'
import { Volg } from './Volg'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const b = BEKERS.find((x) => x.code === code.toUpperCase())
  return { title: b ? `${b.naam} · Bekerboom` : 'Bekerboom' }
}

// De bekerboom van één beker, van de 1/16e finale tot de finale. Alles is afgeleid
// (lib/beker-boom.ts): wie wint, schuift vanzelf door. Twee weergaven:
//   • gewoon: in de site, met tabs naar de andere bekers en op de gsm een lijst per ronde;
//   • ?weergave=scherm: enkel de boom, schermvullend, met titelband — om te kijken of te screenshotten.
export default async function BekerBoomPagina({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ weergave?: string }>
}) {
  const { code: ruw } = await params
  const { weergave } = await searchParams
  const code = ruw.toUpperCase()
  const payload = await getPayloadClient()
  const data = await laadBekerBoom(payload, code)
  if (!data) notFound()
  const ploegen = ploegenInBoom(data)

  if (weergave === 'scherm') return <Schermweergave data={data} ploegen={ploegen} />

  const { boom, logos } = data
  const live = boom.rondes.flatMap((r) => r.vakken).filter((v) => v.status === 'live')

  return (
    <>
      <SiteHeader active="tornooi" />
      <div className="trn-page bkb-page">
        <header className="trn-top">
          <Link href="/tornooi" className="trn-basis">
            ← <span className="trn-basis-naam">Tornooien</span>
          </Link>
        </header>

        {/* Elke beker één tik verder: zo gaat iedereen meteen naar zijn eigen reeks. */}
        <nav className="bkb-tabs" aria-label="Bekers">
          {BEKERS.map((b) => (
            <Link
              key={b.code}
              href={`/tornooi/beker/${b.code}`}
              className={`bkb-tab${b.code === code ? ' actief' : ''}`}
              aria-current={b.code === code ? 'page' : undefined}
            >
              {b.naam.replace('Beker ', '')}
            </Link>
          ))}
        </nav>

        <section className="bkb-podium donker">
          <Titelband data={data} />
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
          <div className="bkb-acties">
            <Link href={`/tornooi/beker/${code}?weergave=scherm`} className="bkb-knop goud">
              <Ic>⛶</Ic> Schermvullend bekijken
            </Link>
          </div>
          <Volg ploegen={ploegen}>
            <BracketZoom>
              <BoomTekening data={data} />
            </BracketZoom>

            {/* Op een gsm is de boom te klein om te lezen: daar dezelfde vakken als lijst per ronde,
                zonder de byes en de lege vakken. */}
            <section className="bkb-lijst" aria-label="Wedstrijden per ronde">
              {boom.rondes.map((r) => {
                const zichtbaar = r.vakken.filter(
                  (v) => v.status !== 'leeg' && v.status !== 'vrij' && (v.thuis || v.uit),
                )
                if (!zichtbaar.length) return null
                return (
                  <div key={r.ronde} className="bkb-lijst-ronde">
                    <h3 className="bkb-lijst-titel">{r.label}</h3>
                    {zichtbaar.map((v) => (
                      <VakKaart key={`${v.ronde}-${v.plaats}`} v={v} logos={logos} />
                    ))}
                  </div>
                )
              })}
            </section>
          </Volg>
        </section>

        <p className="bkb-bron">
          Loting en boom:{' '}
          <a href="https://www.krachtbal.be/bekercompetitie.php" target="_blank" rel="noreferrer">
            krachtbal.be
          </a>
          . Uitslagen uit livescore; de voorgift (+3 per reeksverschil) telt mee voor wie doorgaat.
          Tik op een ploeg om haar weg door de boom te volgen.
        </p>
      </div>
    </>
  )
}

function Titelband({ data }: { data: BekerBoomPagina }) {
  const gespeeld = data.boom.rondes
    .flatMap((r) => r.vakken)
    .filter((v) => v.status === 'gespeeld' && v.score).length
  return (
    <header className="bkb-titelband">
      <span className="bkb-titel-boven">Beker van België · {data.seizoen.replace('-', '–')}</span>
      <h1 className="bkb-titel">{data.naam.replace(/^Beker /, '')}</h1>
      <span className="bkb-titel-onder">
        <Ic>
          {data.boom.kampioen
            ? `🏆 ${data.boom.kampioen.naam} wint de beker`
            : `${gespeeld} wedstrijden gespeeld · finale ${finaleWanneer(data)}`}
        </Ic>
      </span>
    </header>
  )
}

function finaleWanneer(data: BekerBoomPagina): string {
  const f = data.boom.rondes[data.boom.rondes.length - 1]?.vakken[0]
  if (!f?.datum) return 'datum volgt'
  return f.datum.length > 10
    ? `${formatDateBE(f.datum, { day: 'numeric', month: 'long' })} ${formatTimeBE(f.datum)}`
    : `${formatDateBE(`${f.datum}T12:00:00Z`, { day: 'numeric', month: 'long' })}${f.uur ? ` ${f.uur}` : ''}`
}

// Schermvullend: geen site-kop, geen tabs, geen lijst — enkel titelband + boom, passend op het
// scherm (liggend op een gsm, een tv of een beamer in de kantine). Klaar voor een screenshot.
function Schermweergave({
  data,
  ploegen,
}: {
  data: BekerBoomPagina
  ploegen: { key: string; naam: string }[]
}) {
  return (
    <div className="bkb-scherm donker">
      <Volg ploegen={ploegen} compact>
        <FitScherm
          knoppen={
            <>
              <Link href={`/tornooi/beker/${data.code}`} className="bkb-knop">
                ← Terug
              </Link>
              <VolledigSchermKnop />
            </>
          }
        >
          <div className="bkb-poster">
            <Titelband data={data} />
            <BoomTekening data={data} />
            <footer className="bkb-poster-voet">
              <span>livescore.roodgries.be/tornooi/beker/{data.code}</span>
              <span>
                Stand van{' '}
                {formatDateBE(new Date().toISOString(), { day: 'numeric', month: 'short' })}{' '}
                {formatTimeBE(new Date().toISOString())}
              </span>
            </footer>
          </div>
        </FitScherm>
      </Volg>
    </div>
  )
}
