'use client'

import { useState } from 'react'

/** Een nieuwsbrief in een kader dat zo hoog is als de brief. Zonder scripts erin (sandbox, en de route verbiedt ze). */
export function BriefKader({ src, titel }: { src: string; titel: string }) {
  const [h, setH] = useState(700)
  return (
    <iframe
      src={src}
      title={titel}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
      className="rd-kader"
      style={{ height: h }}
      onLoad={(e) => {
        const d = e.currentTarget.contentDocument
        if (!d?.body) return
        // Een link in de brief opent in een nieuw tabblad, niet in het kader.
        for (const a of d.querySelectorAll('a')) a.target = '_blank'
        setH(d.body.scrollHeight)
      }}
    />
  )
}
