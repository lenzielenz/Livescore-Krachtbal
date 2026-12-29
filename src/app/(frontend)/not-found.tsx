import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'

// Zonder deze pagina toont Next een wit Engels scherm ("This page could not be found").
export default function NietGevonden() {
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Deze pagina bestaat niet</h1>
        <p className="page-sub">De link klopt niet meer, of er staat een typfout in het adres.</p>
        <p className="nf-knoppen">
          <Link href="/" className="btn btn-primary">Naar de wedstrijden</Link>
          <Link href="/hub" className="btn">Mijn Krachtbal</Link>
        </p>
      </div>
    </>
  )
}
