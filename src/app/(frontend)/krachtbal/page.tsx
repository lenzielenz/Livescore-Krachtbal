import { Brain, Building2, CalendarDays, CalendarHeart } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { BalKiezer } from './BalKiezer'
import { Veld } from './Veld'
import { Worpen } from './Worpen'
import './krachtbal.css'

export const metadata: Metadata = {
  title: 'Zo speel je krachtbal: de sport uitgelegd',
  description: 'Krachtbal in twee minuten: twee ploegen van vier, drie worpen, en de bal op de grond in het doelgebied. Bekijk het op het veld en test je kennis.',
  alternates: { canonical: '/krachtbal' },
}

// De sport uitgelegd aan wie ze niet kent (lib/spel-uitleg.ts). Hoe het platform werkt, staat op /uitleg.
export default function KrachtbalPage() {
  return (
    <>
      <SiteHeader />
      <div className="site kb">
        <h1 className="page-title">Zo speel je krachtbal</h1>
        <Veld />
        <Worpen />
        <BalKiezer />
        <nav className="kb-verder" aria-label="Verder">
          <Link href="/krachtbal/quiz" className="hoofd">
            <Brain aria-hidden />
            Test je kennis
          </Link>
          <Link href="/clubs">
            <Building2 aria-hidden />
            Vind een club
          </Link>
          <Link href="/live">
            <CalendarDays aria-hidden />
            Kom kijken
          </Link>
          <Link href="/agenda">
            <CalendarHeart aria-hidden />
            Kom proberen
          </Link>
        </nav>
      </div>
    </>
  )
}
