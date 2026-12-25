import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { laadPaginas } from '@/lib/paginas-server'
import { getPayloadClient } from '@/lib/payload-client'
import { tekstNaarHtml } from '@/lib/tekst-html'
import { FederatieAlleen } from '../FederatieAlleen'
import { PaginaBeheer } from './PaginaBeheer'
import '../../hub/hub.css'
import '../../info/info.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: "Infopagina's — Krachtbal Live" }

export default async function PaginasBeheer() {
  if (!isFederationLevel(await getAuthUser())) return <FederatieAlleen titel="Infopagina's" />
  const paginas = await laadPaginas(await getPayloadClient(), true)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
        <h1 className="page-title">Infopagina&apos;s</h1>
        <PaginaBeheer paginas={paginas.map((p) => ({ ...p, html: tekstNaarHtml(p.tekst) }))} />
      </div>
    </>
  )
}
