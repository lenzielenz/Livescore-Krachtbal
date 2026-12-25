import { Send } from 'lucide-react'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { abonneeVan } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import { LinkActie } from '../LinkActie'
import '../../redactie/redactie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuwsbrief — Krachtbal Live', robots: { index: false }, referrer: 'no-referrer' as const }

export default async function Pagina({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams
  const a = await abonneeVan(await getPayloadClient(), t)
  return (
    <>
      <SiteHeader />
      <div className="site">
        <div className="nb-mid">
          <Send size={44} aria-hidden />
          <h1 className="page-title">Nieuwsbrief</h1>
          {a ? (
            <>
              <p>
                {a.van}
                <br />
                {a.email}
              </p>
              <LinkActie t={t!} actie="bevestig" knop="Ja, schrijf me in" klaar="Je bent ingeschreven." />
            </>
          ) : (
            <>
              <p>Deze link werkt niet meer.</p>
              <Link href="/nieuwsbrief" className="nb-groot">
                Naar de nieuwsbrief
              </Link>
            </>
          )}
        </div>
      </div>
    </>
  )
}
