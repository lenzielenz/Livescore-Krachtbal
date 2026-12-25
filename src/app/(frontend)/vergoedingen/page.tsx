import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel, userOfficialId } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { formatKmTarief } from '@/lib/vergoeding'
import { kmTarief } from '@/lib/vergoeding-data'
import { KmTarief } from './KmTarief'
import { KwitantieForm } from './KwitantieForm'
import '../wedstrijdblad.css'

export const dynamic = 'force-dynamic'

// Scheidsrechter/federatie-only: vergoedingen bundelen officials-gegevens, geen publieke info.
// (Bewust GEEN functietoekenning hier — de onderliggende kwitantie-route beschermt tegen IDOR op
// financiële PII door enkel de scheidsrechter zélf zijn eigen kwitantie te laten ophalen; een lichte
// toekenning zou die controle moeten verzwakken om iets te betekenen, en dat is deze functie niet
// waard. Zie api/scheidsrechter/[officialId]/kwitantie/route.ts.)
export default async function VergoedingenPage() {
  const me = await getAuthUser()
  const payload = await getPayloadClient()
  if (!hasRole(me, 'scheidsrechter') && !isFederationLevel(me)) {
    return (
      <>
        <SiteHeader active="scheidsrechters" />
        <div className="site">
          <h1 className="page-title">Scheidsrechtersvergoedingen</h1>
          <p className="wb-intro">
            Enkel scheidsrechters en de federatie/admin kunnen de vergoedingen opmaken.{' '}
            <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen →</Link>
          </p>
        </div>
      </>
    )
  }
  // Een scheidsrechter maakt enkel zijn eigen kwitantie; de federatie die van iedereen.
  const eigen = Number(userOfficialId(me) ?? -1)
  const officials = await payload
    .find({ collection: 'officials', where: isFederationLevel(me) ? { type: { equals: 'scheidsrechter' } } : { id: { equals: eigen } }, limit: 200, depth: 0 })
    .catch(() => ({ docs: [] as { id: number; name: string }[] }))

  const list = officials.docs.map((o) => ({ id: o.id as number, name: o.name as string }))
  const perKm = await kmTarief(payload)

  return (
    <>
      <SiteHeader active="scheidsrechters" />
      <div className="site">
      <h1 className="page-title">Scheidsrechtersvergoedingen</h1>
      {list.length ? <KwitantieForm officials={list} kmTariefTekst={formatKmTarief(perKm)} /> : <p className="empty">Je account is nog niet gekoppeld aan een scheidsrechter. Vraag het aan de federatie.</p>}
      {isFederationLevel(me) && <div style={{ marginTop: 16 }}><KmTarief begin={perKm} /></div>}
      </div>
    </>
  )
}
