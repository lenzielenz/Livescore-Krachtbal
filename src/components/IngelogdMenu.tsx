'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { FedIcon } from '@/components/fed-shell/FedIcon'
import Ic from '@/components/Ic'
import { tellersPerItem } from '@/lib/federatie-nav'
import type { KopMenu } from '@/lib/kop-menu'
import { bewaardeTaken, haalTaken, type TakenStand } from '@/lib/taken-client'

// Het Meer-menu van wie ingelogd is: per status zijn snelkoppelingen, met wat er nog te doen is, dan wat
// van hemzelf is, en daaronder de site. Wat waar staat: lib/kop-menu.ts.

// Zonder "Zo speel je krachtbal": wie een account heeft, kent het spel. De uitleg staat in Mijn Krachtbal.
const SITE: { href: string; label: string }[] = [
  { href: '/rangschikking', label: '📊 Klassement' },
  { href: '/nieuws', label: '📣 Nieuws' },
  { href: '/tornooi', label: '🏆 Tornooien' },
  { href: '/agenda', label: '🗓️ Agenda' },
  { href: '/pronostiek', label: '🔮 Pronostiek' },
  { href: '/clubs', label: '🏠 Clubs' },
  { href: '/recap', label: '🗞️ Weekoverzicht' },
  { href: '/erelijst', label: '🏅 Erelijst' },
  { href: '/kantine', label: '📺 Kantinescherm' },
  { href: '/info', label: 'ℹ️ Info & contact' },
]

export function IngelogdMenu({ menu, sluit }: { menu: KopMenu; sluit: () => void }) {
  const [stand, setStand] = useState<TakenStand | null>(null)
  const bronnen = menu.takenUrls.join('|')
  useEffect(() => {
    if (!bronnen) return
    const urls = bronnen.split('|')
    const oud = bewaardeTaken(urls)
    if (oud) setStand(oud.stand)
    if (!oud?.vers) void haalTaken(urls).then((s) => s && setStand(s))
  }, [bronnen])

  const tellers: Record<string, number> = stand ? tellersPerItem(menu.blokken, stand.taken) : {}
  if (stand?.aanvragen?.nieuw) tellers.aanvragen = stand.aanvragen.nieuw
  const al = new Set(menu.blokken.flatMap((b) => b.items.map((i) => i.href)))

  return (
    <>
      <div className="sh-more-group">
        <div className="sh-tegels">
          <Link href="/hub" className="sh-tegel hoofd" onClick={sluit}>
            <FedIcon naam="start" className="sh-tegel-ic" />
            <span>Mijn Krachtbal</span>
          </Link>
          <Link href="/profiel" className="sh-tegel" onClick={sluit}>
            <FedIcon naam="profiel" className="sh-tegel-ic" />
            <span className="sh-tegel-wie">
              {menu.naam}
              <small>{menu.rol}</small>
            </span>
          </Link>
        </div>
      </div>
      {menu.blokken.map((b) => (
        <div key={b.key} className="sh-more-group">
          <div className="sh-more-grouphead">{b.titel}</div>
          <div className="sh-tegels">
            {b.items.map((i) => (
              <Link key={i.key} href={i.href} className="sh-tegel" onClick={sluit}>
                <FedIcon naam={i.icon} className="sh-tegel-ic" />
                <span>{i.label}</span>
                {tellers[i.key] > 0 && <b aria-label={`${tellers[i.key]} te doen`}>{tellers[i.key] > 99 ? '99+' : tellers[i.key]}</b>}
              </Link>
            ))}
          </div>
        </div>
      ))}
      <div className="sh-more-group">
        <div className="sh-more-grouphead">De site</div>
        <div className="sh-tegels rustig">
          {SITE.filter((l) => !al.has(l.href)).map((l) => (
            <Link key={l.href} href={l.href} className="sh-more-item" onClick={sluit}>
              <Ic>{l.label}</Ic>
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
