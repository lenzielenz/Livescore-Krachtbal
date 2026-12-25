import Link from 'next/link'
import { redirect } from 'next/navigation'

import { Kanban } from '@/components/Kanban'
import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { laadBord } from '@/lib/borden'
import { getPayloadClient } from '@/lib/payload-client'

export const dynamic = 'force-dynamic'

export default async function BordPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  const user = await getAuthUser()
  if (!user) redirect(`/inloggen?next=/borden/${Number.isInteger(id) ? id : ''}`)
  const bord = Number.isInteger(id) && id > 0 ? await laadBord(await getPayloadClient(), user, id) : null
  // Verwijderd (ook door jezelf, net nu), of niet van jou.
  if (!bord) redirect('/borden')
  return (
    <>
      <SiteHeader />
      <div className="site site-breed">
        <p>
          <Link href="/borden" style={{ color: 'var(--accent)', fontWeight: 700 }}>← Borden</Link>
        </p>
        <Kanban key={bord.id} begin={bord} />
      </div>
    </>
  )
}
