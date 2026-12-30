import type { Metadata } from 'next'

import { SiteHeader } from '@/components/SiteHeader'
import { laadAgenda } from '@/lib/agenda-server'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'
import { tekstNaarHtml } from '@/lib/tekst-html'
import { Agenda } from './Agenda'
import '../hub/hub.css'
import '../info/info.css'
import '../documenten/documenten.css'
import './agenda.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Agenda — Krachtbal Live',
  description: 'Instaptornooien voor U8, U10 en U12, opleidingen voor trainers en scheidsrechters, en activiteiten van de clubs.',
  alternates: { canonical: '/agenda' },
}

export default async function AgendaPage() {
  const user = await getAuthUser()
  const vandaag = dateStrBE()
  const items = await laadAgenda(await getPayloadClient(), user, vandaag)
  const r = user ? redactieVan(user, 'bestuur') : null
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Agenda items={items.map((a) => ({ ...a, html: a.info ? tekstNaarHtml(a.info) : '' }))} vandaag={vandaag} ik={{ naam: String((user as { name?: unknown } | null)?.name ?? ''), in: user != null, fed: Boolean(r?.fed), club: r?.club != null }} />
      </div>
    </>
  )
}
