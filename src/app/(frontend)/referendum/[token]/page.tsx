import type { Metadata } from 'next'

import { SiteHeader } from '@/components/SiteHeader'
import { Stemmen } from '../Stemmen'
import '../referendum.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Speler van het jaar — krachtbal.live', robots: { index: false, follow: false }, referrer: 'no-referrer' }

// De persoonlijke stemlink uit het bericht: stemmen zonder in te loggen.
export default async function StembriefPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Speler van het jaar</h1>
        <Stemmen token={token} />
      </div>
    </>
  )
}
