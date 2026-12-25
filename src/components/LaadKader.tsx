'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { useInFedShell } from '@/components/fed-shell/context'
import { SiteHeader, type NavSection } from '@/components/SiteHeader'
import './laadkader.css'

// Het kader rond een laadskelet. Ga je binnen Mijn Krachtbal van het ene luik naar het andere, dan is de zijbalk
// even weg; zonder dit flitste daar telkens de publieke kop. Nu blijft het venster eruitzien als het platform.
const PLATFORM = /^\/(hub|profiel|club|beheer|federatie|berichten|borden|meldingen|lid|vergoedingen|ontwikkeling|wedstrijdbladen|ongevallen|knipjes|bekerfinale|opstelling|scheidsrechter\/portaal)(\/|$)/

export function LaadKader({ active, children }: { active: NavSection; children: ReactNode }) {
  const inShell = useInFedShell()
  const pad = usePathname()
  if (inShell || !PLATFORM.test(pad ?? '')) {
    return (
      <>
        <SiteHeader active={active} />
        {children}
      </>
    )
  }
  return (
    <div className="lk">
      <div className="lk-zij" />
      <div className="lk-rest">
        <div className="lk-top" />
        {children}
      </div>
    </div>
  )
}
