import { Sneeuw } from '@/components/Sneeuw'
import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import React from 'react'

import { Installeren } from '@/components/Installeren'
import { Nieuwjaar } from '@/components/Nieuwjaar'
import { ServiceWorker } from '@/components/ServiceWorker'
import { SessieVerlengen } from '@/components/SessieVerlengen'
import { TestOmgevingBand } from '@/components/TestOmgevingBand'
import { Toaster } from '@/components/Toaster'
import { isDemoOmgeving, isTestOmgeving } from '@/lib/omgeving'
import { BALK, THEMA_SCRIPT } from '@/lib/thema'
import './styles.css'
import '@/components/knoppen.css'

// Premium typografie: Sora als display-lettertype (titels, merk, scores), Inter voor tekst. De bestanden zitten in het
// project zelf: via next/font/google mislukte de build zodra Google een ander soort adres teruggaf.
const display = localFont({ src: '../../fonts/sora.woff2', weight: '100 800', variable: '--font-display', display: 'swap' })
const body = localFont({ src: '../../fonts/inter.woff2', weight: '100 900', variable: '--font-body', display: 'swap' })
const iconen = localFont({ src: '../../fonts/iconen.woff2', variable: '--font-iconen', display: 'block', preload: false, adjustFontFallback: false })

export const metadata: Metadata = {
  description: 'Live-score en wedstrijdstatistieken voor krachtbal.',
  title: 'Krachtbal Live',
  manifest: '/manifest.webmanifest',
  // iOS: open als app vanaf het beginscherm (standalone, geen browserbalk).
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Krachtbal' },
  // iOS gebruikt voor het beginscherm de PNG apple-touch-icon (geen SVG); Android pakt de PNG's
  // uit het manifest. De SVG blijft het scherpe favicon in de browser.
  icons: { icon: '/icon.svg', apple: '/apple-icon-180.png' },
  // De federatie-testomgeving hoort niet in zoekmachines (zie omgeving.ts).
  ...(isTestOmgeving() ? { title: 'Krachtbal Live · TEST', robots: { index: false, follow: false } } : {}),
  ...(isDemoOmgeving() ? { title: 'Krachtbal Live · DEMO', robots: { index: false, follow: false } } : {}),
}

export const viewport: Viewport = {
  themeColor: BALK.donker,
}

export default function RootLayout(props: { children: React.ReactNode }) {
  const { children } = props

  return (
    <html lang="nl" className={`${display.variable} ${body.variable} ${iconen.variable}`} suppressHydrationWarning>
      <head>
        {/* Vóór het tekenen, anders flitst een licht thema eerst donker. suppressHydrationWarning hierboven
            geldt enkel voor het attribuut dat dit script op <html> zet. */}
        <script dangerouslySetInnerHTML={{ __html: THEMA_SCRIPT }} />
      </head>
      <body>
        <TestOmgevingBand />
        <main>{children}</main>
        {/* Kleine voettekst met de pagina's die een app-winkel (en de wet) verwacht: het
            privacybeleid en hoe je je account verwijdert. Bewust minimaal — geen linkfabriek. */}
        <footer className="site-foot">
          <a href="/privacy">Privacybeleid</a>
          <a href="/account-verwijderen">Account verwijderen</a>
          <a href="/reglement">Reglement</a>
          <a href="/contact">Contact</a>
          <a href="/app">Android-app</a>
        </footer>
        <Toaster />
        <ServiceWorker />
        <SessieVerlengen />
        <Installeren />
        {/* Kersttijd (en vorst): sneeuw — lib/sneeuw.ts. Rond Nieuwjaar: vuurwerk — lib/nieuwjaar.ts. */}
        <Sneeuw />
        <Nieuwjaar />
      </body>
    </html>
  )
}
