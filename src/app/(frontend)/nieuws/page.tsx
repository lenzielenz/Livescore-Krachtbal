import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { getPayloadClient } from '@/lib/payload-client'
import './nieuws.css'
import { formatDateBE } from '@/lib/datetime'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Nieuws — Krachtbal Live',
  description: 'Clubnieuws en wedstrijdverslagen.',
}

const fmt = (v: unknown): string => {
  if (!v) return ''
  const d = new Date(String(v))
  return Number.isNaN(d.getTime()) ? '' : formatDateBE(d, { day: '2-digit', month: 'long', year: 'numeric' })
}
const imgUrl = (v: unknown): string | null => (v && typeof v === 'object' ? ((v as { url?: string }).url ?? null) : null)
const clubName = (v: unknown): string | null => (v && typeof v === 'object' ? ((v as { name?: string }).name ?? null) : null)

// Titel van het "Dag van de Sportclub"-artikel — matcht wat de seed-route/-scripts aanmaken
// (scripts/seed-dag-van-de-sportclub-news.ts, src/app/api/admin/seed-dag-van-de-sportclub).
const DAG_VAN_DE_SPORTCLUB_TITEL = 'Dag van de Sportclub: breng de krachtbalwereld naar school'

export default async function NieuwsPage() {
  const payload = await getPayloadClient()
  const res = await payload
    .find({ collection: 'news', where: { published: { equals: true } }, sort: '-publishedAt', depth: 1, limit: 50 })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))

  // Zoek het artikel op i.p.v. het ID hard te coderen — dat verschilt per omgeving (lokaal vs.
  // productie) en de lookup is toch al gratis: `res.docs` is al opgehaald hierboven.
  const dagVanDeSportclub = res.docs.find((n) => (n as { title?: unknown }).title === DAG_VAN_DE_SPORTCLUB_TITEL)
  // Het uitgelichte artikel staat al in het kaartje hierboven — niet nog eens in de grid.
  const grid = dagVanDeSportclub ? res.docs.filter((n) => n !== dagVanDeSportclub) : res.docs

  return (
    <>
      <SiteHeader />
      <div className="site">
        <div className="nw-kop">
          <h1 className="page-title"><Ic>📰</Ic> <span className="brand">Nieuws</span></h1>
          <Link href="/nieuwsbrief">Nieuwsbrief</Link>
        </div>
        {dagVanDeSportclub ? (
          <article className="nw-update">
            <div className="nw-update-meta">Nieuw op Krachtbal Live · Dag van de Sportclub</div>
            <h2>Deel je foto's van de Dag van de Sportclub!</h2>
            <p>
              Was jij of je kind er dit weekend bij op school voor de <strong>Dag van de Sportclub</strong>?
              Deel het met de hele krachtbalwereld — voeg hieronder bij het artikel een foto toe van je
              sportieveling in actie.
            </p>
            <p className="nw-update-soon">
              <Link href={`/nieuws/${dagVanDeSportclub.id}`}><strong>Naar het artikel — foto toevoegen →</strong></Link>
            </p>
          </article>
        ) : (
          <article className="nw-update">
            <div className="nw-update-meta">Nieuw op Krachtbal Live · 14 september 2026</div>
            <h2>Van wedstrijdweekend tot blijvende herinnering</h2>
            <p>
              Clubs kunnen voortaan onder <strong>Mijn Krachtbal</strong> automatisch een Instagram-weekendplan
              met al hun wedstrijden downloaden, volledig in hun eigen clubkleuren.
            </p>
            <p>
              Ook na het laatste fluitsignaal blijft de wedstrijd leven: likes, tribuneteksten en
              supporterfoto’s blijven bewaard en worden gebundeld in een wedstrijdsamenvatting.
            </p>
            <p>
              Ook nieuw: de <strong>Winfie</strong> — een deelbare eindscore met scoreverloop en winnaarskleuren.
            </p>
            <p className="nw-update-soon">
              Heb je zelf een idee, aanpassing of probleem? Geef het rechtstreeks door via onze <Link href="/ideeenbus"><strong>Ideeënbus →</strong></Link>. Je inzending blijft beschikbaar voor de beheerder en kan opgevolgd worden.
            </p>
          </article>
        )}
        {/* Er staat altijd een uitgelicht bericht hierboven, dus een lege grid is geen "nog geen
            nieuws" — dan tonen we gewoon niets extra. */}
        {grid.length > 0 && (
          <div className="nw-grid">
            {grid.map((n) => {
              const id = n.id as number
              const url = imgUrl((n as { coverImage?: unknown }).coverImage)
              const club = clubName((n as { club?: unknown }).club)
              const date = fmt((n as { publishedAt?: unknown }).publishedAt) || fmt((n as { createdAt?: unknown }).createdAt)
              return (
                <Link key={id} href={`/nieuws/${id}`} className="nw-card">
                  {url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="nw-card-img" src={url} alt="" loading="lazy" />
                  ) : (
                    <div className="nw-card-img nw-card-noimg" aria-hidden><Ic>📰</Ic></div>
                  )}
                  <div className="nw-card-body">
                    <div className="nw-card-meta">{[club, date].filter(Boolean).join(' · ')}</div>
                    <h2 className="nw-card-title">{String((n as { title?: unknown }).title ?? '')}</h2>
                    {Boolean((n as { excerpt?: unknown }).excerpt) && <p className="nw-card-excerpt">{String((n as { excerpt?: unknown }).excerpt)}</p>}
                    <span className="nw-card-more">Lees meer</span>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
