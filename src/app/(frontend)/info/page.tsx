import { CalendarHeart, FolderOpen, Mail, ScrollText, Send, ShoppingCart, Volleyball } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { PaginaIcoon } from '@/components/PaginaIcoon'
import { SiteHeader } from '@/components/SiteHeader'
import { laadPaginas } from '@/lib/paginas-server'
import { getPayloadClient } from '@/lib/payload-client'
import './info.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Info over krachtbal',
  description: 'De sport, het reglement, opleidingen, tarieven en contact met de federatie.',
  alternates: { canonical: '/info' },
}

export default async function InfoPage() {
  const paginas = await laadPaginas(await getPayloadClient())
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Info</h1>
        <div className="inf-tegels">
          <Link href="/krachtbal" className="groot">
            <Volleyball size={30} aria-hidden />
            <b>Zo speel je krachtbal</b>
            <small>Bekijk het op het veld</small>
          </Link>
          <Link href="/reglement">
            <ScrollText size={26} aria-hidden />
            <b>Reglement</b>
            <small>Alle spelregels</small>
          </Link>
          <Link href="/agenda">
            <CalendarHeart size={26} aria-hidden />
            <b>Agenda</b>
            <small>Instaptornooien en opleidingen</small>
          </Link>
          <Link href="/bestellen">
            <ShoppingCart size={26} aria-hidden />
            <b>Ballen bestellen</b>
            <small>Van 800 gram tot 4 kg</small>
          </Link>
          <Link href="/documenten">
            <FolderOpen size={26} aria-hidden />
            <b>Documenten</b>
            <small>Verslagen, formulieren, folders</small>
          </Link>
          <Link href="/contact">
            <Mail size={26} aria-hidden />
            <b>Contact</b>
            <small>Secretariaat en comités</small>
          </Link>
          <Link href="/nieuwsbrief">
            <Send size={26} aria-hidden />
            <b>Nieuwsbrief</b>
            <small>In je mailbox</small>
          </Link>
          {paginas.map((p) => (
            <Link key={p.slug} href={`/info/${p.slug}`}>
              <PaginaIcoon naam={p.icoon} />
              <b>{p.titel}</b>
              {p.kort && <small>{p.kort}</small>}
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
