import { SiteHeader } from '@/components/SiteHeader'
import { magInClub } from '@/lib/club-rechten'

import { getAuthUser } from '@/lib/auth-user'
import { feedbackVoorLeider } from '@/lib/feedback'
import { getPayloadClient } from '@/lib/payload-client'
import { FeedbackGeven } from './FeedbackGeven'
import './feedback.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Feedback — Krachtbal Live' }

export default async function FeedbackPage() {
  const user = await getAuthUser()
  const { spelers, feedback } = await feedbackVoorLeider(await getPayloadClient(), user)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Feedback</h1>
        {spelers.length ? <FeedbackGeven spelers={spelers} feedback={feedback} staf={magInClub(user, 'leden')} /> : <p className="empty">Je leidt geen ploeg met spelers.</p>}
      </div>
    </>
  )
}
