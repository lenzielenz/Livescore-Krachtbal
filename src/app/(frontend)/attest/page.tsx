import { IdCard, Printer } from 'lucide-react'
import Link from 'next/link'

import { AttestBezorgen } from '@/components/AttestBezorgen'
import { SiteHeader } from '@/components/SiteHeader'
import { userClubId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { clubKeuzes } from '@/lib/club-keuzes'
import { getPayloadClient } from '@/lib/payload-client'
import { huidigSeizoen } from '@/lib/uitlening'
import '@/components/attest-bezorgen.css'
import './attest.css'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Medisch attest bezorgen',
  description: 'Bezorg het medisch attest voor de krachtbalcompetitie: foto nemen of opladen, zonder in te loggen.',
}

// De algemene link voor het medisch attest — voor iedereen, zonder login. Het attest met de QR-code van het lid komt
// vanzelf bij het juiste lid en gaat naar de federatie (meteen goedgekeurd als alles juist staat). Een blanco attest gaat
// naar de club, die het bij het juiste lid voegt. ?club=12 (de link of de QR van een club) zet die club al aan.
// Zie lib/attest.ts, lib/attest-server.ts en lib/attest-club.ts.
export default async function AttestPagina({ searchParams }: { searchParams: Promise<{ club?: string }> }) {
  const payload = await getPayloadClient()
  const [seizoen, clubs, me, vraag] = await Promise.all([huidigSeizoen(payload), clubKeuzes(payload), getAuthUser(), searchParams])
  const id = Number(vraag.club) || Number(userClubId(me)) || 0
  // Een club die dubbel bestaat, staat maar één keer in de lijst: dan komt de gevraagde er gewoon bij.
  const gevraagd = id && !clubs.some((c) => c.id === id) ? await payload.findByID({ collection: 'clubs', id, depth: 0, disableErrors: true, overrideAccess: true }).catch(() => null) : null
  const keuzes = gevraagd ? [{ id, name: String(gevraagd.name ?? '') }, ...clubs] : clubs
  const club = keuzes.find((c) => c.id === id)
  return (
    <>
      <SiteHeader />
      <div className="site at">
        <header className="at-held">
          <p className="at-boven">{club ? club.name : 'Krachtbal'} · seizoen {seizoen.label}</p>
          <h1>Medisch attest bezorgen</h1>
        </header>

        <section className="at-kaart" aria-label="Attest bezorgen">
          <AttestBezorgen clubs={keuzes} club={club?.id} />
        </section>

        <section className="at-uitleg">
          <a className="at-blad" href={`/api/attest/blanco${club ? `?club=${club.id}` : ''}`} target="_blank" rel="noopener">
            <Printer size={20} aria-hidden /> Nog geen papier? Druk een blanco attest af
          </a>
          {me && (
            <Link className="at-blad" href="/profiel">
              <IdCard size={20} aria-hidden /> Attest met je eigen QR-code
            </Link>
          )}
          <details>
            <summary>Hoelang geldt een keuring?</summary>
            <p>Tot 30 juni van dit seizoen. Daarna is een nieuw attest nodig.</p>
          </details>
          <details>
            <summary>Wie ziet het attest?</summary>
            <p>Enkel de federatie, de club en het lid of zijn ouders.</p>
          </details>
        </section>
      </div>
    </>
  )
}
