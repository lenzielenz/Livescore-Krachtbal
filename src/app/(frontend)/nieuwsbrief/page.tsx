import { Send } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { formatDateBE } from '@/lib/datetime'
import { mailKlaar } from '@/lib/mail'
import { archief, lijsten } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import { Inschrijven } from './Inschrijven'
import '../redactie/redactie.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Nieuwsbrief — Krachtbal Live',
  description: 'Krachtbalnieuws, uitslagen en wedstrijden in je mailbox. Gratis, en uitschrijven kan altijd.',
  alternates: { canonical: '/nieuwsbrief' },
}

export default async function NieuwsbriefPage() {
  const payload = await getPayloadClient()
  const [keuzes, brieven, user] = await Promise.all([lijsten(payload), archief(payload), getAuthUser()])
  const mijn = String((user as { email?: unknown } | null)?.email ?? '')
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Nieuwsbrief</h1>
        {(mijn || mailKlaar()) ? <Inschrijven keuzes={keuzes} mijn={mijn} vast={!mailKlaar()} /> : <p className="nb-klein"><Link href="/inloggen?next=/nieuwsbrief">Log in</Link> om je in te schrijven.</p>}
        {brieven.length > 0 && (
          <div className="rd-lijst" style={{ marginTop: 22 }}>
            {brieven.map((b) => (
              <Link key={b.id} href={`/nieuwsbrief/${b.id}`}>
                <i aria-hidden>
                  <Send size={20} />
                </i>
                <span>
                  {b.onderwerp}
                  <small>{[b.van, b.op && formatDateBE(b.op, { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}</small>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
