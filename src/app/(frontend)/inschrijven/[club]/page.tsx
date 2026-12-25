import Link from 'next/link'
import { notFound } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { TeamLogo } from '@/components/TeamLogo'
import { formatDateBE } from '@/lib/datetime'
import { LIDGELD_SOORTEN, SOORT_LABEL } from '@/lib/lidgeld'
import { instellingen } from '@/lib/lidgeld-server'
import { clubLogoFit, clubLogoUrl } from '@/lib/match-engine'
import { getPayloadClient } from '@/lib/payload-client'
import { emailVanaf } from '@/lib/registratie-server'
import { formatEuro } from '@/lib/vergoeding'
import { InschrijfFormulier } from './InschrijfFormulier'
import './inschrijven.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Lid worden — Krachtbal Live' }

// Publiek: lid worden van een club. De link en de QR deelt de club vanuit /club/nieuwe-leden.
export default async function InschrijvenPage({ params }: { params: Promise<{ club: string }> }) {
  const id = Number((await params).club)
  if (!Number.isInteger(id) || id < 1) notFound()
  const payload = await getPayloadClient()
  const club = await payload.findByID({ collection: 'clubs', id, depth: 1, disableErrors: true, overrideAccess: true })
  if (!club) notFound()
  const inst = await instellingen(payload, id)
  const tarieven = LIDGELD_SOORTEN.filter((s) => inst.tarieven[s])
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site lw">
        <header className="lw-kop">
          <TeamLogo name={String(club.name)} logoUrl={clubLogoUrl({ club })} logoFit={clubLogoFit({ club })} size={56} />
          <h1>Lid worden van {String(club.name)}</h1>
        </header>
        <Link href="/hub" className="lw-al">
          Al lid? <span>Bevestig hier →</span>
        </Link>
        {!inst.open ? (
          <p className="empty">Online inschrijven staat hier niet open.</p>
        ) : (
          <>
            {tarieven.length > 0 && (
              <ul className="lw-tarieven" aria-label="Lidgeld per seizoen">
                {tarieven.map((s) => (
                  <li key={s}>
                    {SOORT_LABEL(s)} <b>{formatEuro(inst.tarieven[s]!)}</b>
                  </li>
                ))}
              </ul>
            )}
            {inst.toeslagen.length > 0 && (
              <p className="lw-let">{inst.toeslagen.map((t) => `Na ${formatDateBE(`${t.na}T12:00:00Z`, { day: 'numeric', month: 'long' })}: + ${formatEuro(t.bedrag)}`).join(' · ')}</p>
            )}
            <InschrijfFormulier clubId={id} emailVanaf={await emailVanaf(payload)} />
          </>
        )}
      </div>
    </>
  )
}
