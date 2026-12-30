import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import type { Where } from 'payload'

import { FedIcon } from '@/components/fed-shell/FedIcon'
import { SiteHeader } from '@/components/SiteHeader'
import { BRON_META, deadlineStand, deadlineVan, KOLOMMEN, sorteerKolom, tellingen } from '@/lib/aanvragen-bord'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { brusselsDayBoundsUtc, dateStrBE, formatDateBE, formatTimeBE } from '@/lib/datetime'
import { aanvragenLijst } from '@/lib/federatie-aanvragen'
import { federatieTaken, type Taak } from '@/lib/federatie-dashboard'
import { getPayloadClient } from '@/lib/payload-client'
import { getScoreMode } from '@/lib/score-mode'
import { ScoreModeSwitch } from './ScoreModeSwitch'
import Ic from '@/components/Ic'
import './federatie-dashboard.css'

export const dynamic = 'force-dynamic'

const naamVan = (v: unknown): string => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '') || '?'
const dagnaam = (d: Date | string) => formatDateBE(d, { weekday: 'long', day: 'numeric', month: 'long' })

type Speelt = { id: number; date: string; status?: string | null; afgelast?: boolean | null; homeTeam?: unknown; awayTeam?: unknown }
const standVan = (m: Speelt) => (m.afgelast ? 'afgelast' : m.status === 'live' ? 'live' : m.status === 'finished' ? 'gespeeld' : '')

// Het overzicht van de federatie: wat moet ik doen, en wanneer wordt er gespeeld. Elke rij is een opdracht met één zin;
// tikken brengt je waar je ze oplost. De tools zelf staan in de zijbalk (components/fed-shell, lib/federatie-nav).
export default async function FederatiePage() {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) {
    return (
      <>
        <SiteHeader active="federatie" />
        <div className="site site-breed">
          <h1 className="page-title">Federatie</h1>
          <p className="empty">
            Enkel voor de federatie. <Link href="/inloggen">Inloggen</Link>
          </p>
        </div>
      </>
    )
  }

  const payload = await getPayloadClient()
  const nu = new Date()
  const wedstrijden: Where[] = [{ analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }]
  // De eerstvolgende speeldag, vandaag inbegrepen.
  const { start } = brusselsDayBoundsUtc(dateStrBE(nu))
  const eerste = (await payload.find({ collection: 'matches', where: { and: [...wedstrijden, { date: { greater_than_equal: start } }, { afgelast: { not_equals: true } }] }, sort: 'date', depth: 0, limit: 1, select: { date: true }, overrideAccess: true }).catch(() => ({ docs: [] }))).docs[0]
  const dag = eerste ? brusselsDayBoundsUtc(dateStrBE(new Date(eerste.date))) : null
  const [scoreMode, taken, bord, speeldag] = await Promise.all([
    getScoreMode(payload),
    federatieTaken(payload),
    aanvragenLijst(payload, nu).catch(() => []),
    dag
      ? payload.find({ collection: 'matches', where: { and: [...wedstrijden, { date: { greater_than_equal: dag.start } }, { date: { less_than: dag.end } }] }, sort: 'date', depth: 1, limit: 8, overrideAccess: true }).catch(() => null)
      : null,
  ])

  const open = taken.filter((t) => t.aantal > 0)
  const nuDoen = open.filter((t) => t.dringend === 'rood')
  const straks = open.filter((t) => t.dringend !== 'rood')
  const vandaag = eerste != null && dateStrBE(new Date(eerste.date)) === dateStrBE(nu)
  const bordTel = tellingen(bord)
  const mijnId = Number((me as { id: number | string }).id)
  const mijn = sorteerKolom(
    bord.filter((a) => a.open && a.dossier?.behandelaar?.id === mijnId),
    'bezig',
    nu.getTime(),
  ).slice(0, 5)

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed fd">
        <h1 className="page-title">Overzicht federatie</h1>
        <div className="fd-kolommen">
          <div className="fd-kolom">
            {!open.length && (
              <p className="fd-klaar">
                <Ic>✓</Ic> Alles is gedaan.
              </p>
            )}
            {nuDoen.length > 0 && <Taken titel="Nu te doen" lijst={nuDoen} dringend />}
            {straks.length > 0 && <Taken titel={nuDoen.length ? 'Daarna' : 'Te doen'} lijst={straks} />}
          </div>

          <div className="fd-kolom">
            {eerste && speeldag && (
              <section>
                <h2>{vandaag ? 'Vandaag' : 'Volgende speeldag'}</h2>
                <div className="fd-vak">
                  <Link href="/beheer/wedstrijden" className="fd-dag">
                    <b>{dagnaam(eerste.date)}</b>
                    <span>{speeldag.totalDocs === 1 ? '1 wedstrijd' : `${speeldag.totalDocs} wedstrijden`}</span>
                    <ChevronRight size={19} aria-hidden />
                  </Link>
                  <ul className="fd-speelt">
                    {(speeldag.docs as unknown as Speelt[]).map((m) => (
                      <li key={m.id}>
                        <Link href={`/match/${m.id}`}>
                          <time>{formatTimeBE(m.date)}</time>
                          <span>
                            {naamVan(m.homeTeam)} – {naamVan(m.awayTeam)}
                          </span>
                          {standVan(m) && <em className={standVan(m)}>{standVan(m)}</em>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            <section>
              <h2>Aanvragen</h2>
              <div className="fd-vak">
                <div className="fd-bord">
                  {KOLOMMEN.map((k) => (
                    <Link key={k.key} href="/federatie/aanvragen">
                      <b>{bordTel[k.key]}</b>
                      <span>{k.titel}</span>
                    </Link>
                  ))}
                </div>
                {mijn.length > 0 && (
                  <ul className="fd-speelt">
                    {mijn.map((a) => {
                      const dl = deadlineStand(deadlineVan(a), nu.getTime())
                      return (
                        <li key={a.sleutel}>
                          <Link href={`/federatie/aanvragen?dossier=${encodeURIComponent(a.sleutel)}`}>
                            <Ic>{BRON_META[a.bron].icoon}</Ic>
                            <span>{a.titel}</span>
                            {dl && <em className={dl.toon}>{dl.tekst}</em>}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </section>

            <section>
              <h2>Wie tekent aan?</h2>
              <ScoreModeSwitch initial={scoreMode} />
            </section>
          </div>
        </div>
      </div>
    </>
  )
}

function Taken({ titel, lijst, dringend }: { titel: string; lijst: Taak[]; dringend?: boolean }) {
  return (
    <section>
      <h2>{titel}</h2>
      <ul className={`fd-taken${dringend ? ' dringend' : ''}`}>
        {lijst.map((t) => (
          <li key={t.sleutel}>
            <Link href={t.href}>
              <FedIcon naam={t.icoon} />
              <span>
                <b>{t.titel}</b>
                <small>{t.zin}</small>
              </span>
              <ChevronRight size={19} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
