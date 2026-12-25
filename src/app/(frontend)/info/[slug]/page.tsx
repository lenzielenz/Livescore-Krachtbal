import { ChevronLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import { PaginaIcoon } from '@/components/PaginaIcoon'
import { SiteHeader } from '@/components/SiteHeader'
import { laadPaginas } from '@/lib/paginas-server'
import { getPayloadClient } from '@/lib/payload-client'
import { tekstNaarHtml } from '@/lib/tekst-html'
import '../info.css'

export const dynamic = 'force-dynamic'

type Args = { params: Promise<{ slug: string }> }
const zoek = cache(async (slug: string) => (await laadPaginas(await getPayloadClient())).find((p) => p.slug === slug) ?? null)

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const p = await zoek((await params).slug)
  return p ? { title: `${p.titel} — Krachtbal Live`, description: p.kort || undefined, alternates: { canonical: `/info/${p.slug}` } } : {}
}

export default async function InfoPagina({ params }: Args) {
  const p = await zoek((await params).slug)
  if (!p) notFound()
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Link href="/info" className="inf-terug">
          <ChevronLeft size={18} aria-hidden />
          Info
        </Link>
        <div className="inf-kop">
          <PaginaIcoon naam={p.icoon} size={32} />
          <h1 className="page-title">{p.titel}</h1>
        </div>
        <div className="inf-tekst" dangerouslySetInnerHTML={{ __html: tekstNaarHtml(p.tekst) }} />
      </div>
    </>
  )
}
