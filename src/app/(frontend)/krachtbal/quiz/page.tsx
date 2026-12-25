import type { Metadata } from 'next'

import { SiteHeader } from '@/components/SiteHeader'
import { Quiz } from './Quiz'
import '../krachtbal.css'

export const metadata: Metadata = {
  title: 'Test je kennis: de krachtbalquiz',
  description: 'Tien vragen over de regels van krachtbal, voor beginners en voor kenners.',
  alternates: { canonical: '/krachtbal/quiz' },
}

export default function QuizPage() {
  return (
    <>
      <SiteHeader />
      <div className="site kb">
        <Quiz />
      </div>
    </>
  )
}
