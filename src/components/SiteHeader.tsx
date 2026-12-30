'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Merk } from '@/components/Merk'
import Ic from '@/components/Ic'
import { ThemaKeuze } from '@/components/ThemaKeuze'
import { KijkmodusBalk, useKijkmodus } from '@/components/KijkmodusBalk'
import { useInFedShell } from '@/components/fed-shell/context'
import { WeatherWidget } from '@/components/WeatherWidget'
import { menuRechten } from '@/lib/menu-rechten'
import type { KopMenu } from '@/lib/kop-menu'
import { readKopMenu, readNavAuth, writeKopMenu, writeNavAuth } from '@/lib/nav-auth-cache'
import { uitloggen, zetKijkmodus } from '@/lib/sessie-client'
import './site-header.css'

// Eén gedeelde navigatie. Supporters volgen wedstrijden (primair). Al de rest zit
// onder één opgekuist "Meer"-menu, met bovenaan één uitgelichte ingang: Inloggen, of Mijn Krachtbal als je al
// ingelogd bent. Daar vindt iedereen de blokken waar hij recht op heeft (lib/platform-nav.ts).
// Wie ingelogd is, krijgt daaronder eerst wat bij zijn status hoort (IngelogdMenu, lib/kop-menu.ts).
// De `active`-prop markeert de huidige sectie.
export type NavSection = 'wedstrijden' | 'stand' | 'demo' | 'analyse' | 'training' | 'tornooi' | 'clubs' | 'scheidsrechters' | 'federatie' | null

// Pas geladen voor wie ingelogd is: een bezoeker hoeft de iconen van het platform niet te downloaden.
const laadIngelogdMenu = () => import('@/components/IngelogdMenu').then((m) => m.IngelogdMenu)
const IngelogdMenu = dynamic(laadIngelogdMenu, { ssr: false })

const PRIMARY: { href: string; label: string; key: NavSection }[] = [
  { href: '/', label: 'Wedstrijden', key: 'wedstrijden' },
]

// Het menu is bewust in twee begrijpelijke blokken verdeeld, zodat een supporter meteen weet
// waar hij moet zijn: eerst álles rond wedstrijden volgen en meespelen, daarna het leesvoer.
// "Mijn Krachtbal" staat er los bovenaan als uitgelichte hoofdingang (enkel ingelogd).
const VOLGEN: { href: string; label: string }[] = [
  { href: '/rangschikking', label: '📊 Klassement' },
  { href: '/tornooi', label: '🏆 Tornooien' },
  { href: '/pronostiek', label: '🔮 Pronostiek' },
]

// Leesvoer en uitleg. Elk item een eigen icoon (geen twee keer 📰) zodat ze uit elkaar te
// houden zijn in één oogopslag. Ideeënbus/Zo werkt het staan op de "Mijn Krachtbal"-pagina (/hub).
// Het kantinescherm staat hier wél: elke supporter mag een scherm met zijn ploegen samenstellen
// en op een tv zetten (de pagina zelf werkt voor iedereen, ook zonder account).
const ONTDEKKEN: { href: string; label: string }[] = [
  { href: '/recap', label: '🗞️ Weekoverzicht' },
  { href: '/krachtbal', label: '🏐 Zo speel je krachtbal' },
  { href: '/nieuws', label: '📣 Nieuws' },
  { href: '/agenda', label: '🗓️ Agenda' },
  { href: '/clubs', label: '🏠 Clubs' },
  { href: '/erelijst', label: '🏅 Erelijst' },
  { href: '/kantine', label: '📺 Kantinescherm' },
  { href: '/info', label: 'ℹ️ Info & contact' },
]

// Het Meer-menu licht op zodra je op een van deze secties zit. Het vroegere "Coach"-luik
// (Analyse, Training) staat niet meer in het menu; die pagina's zelf bestaan nog wel.
const MENU_SECTIONS: NavSection[] = ['stand', 'tornooi', 'clubs', 'scheidsrechters', 'federatie']

// Binnen het federatieplatform (zijbalk + topbalk) is deze header overbodig: de shell neemt
// navigatie, meldingen en account over. De wrapper houdt de hooks (en netwerkcalls) van de
// eigenlijke header volledig uit beeld zodra we in de shell staan.
export function SiteHeader({ active = null }: { active?: NavSection }) {
  const inShell = useInFedShell()
  return inShell ? null : <SiteHeaderInner active={active} />
}

function SiteHeaderInner({ active = null }: { active?: NavSection }) {
  const [open, setOpen] = useState(false)
  const [loggedIn, setLoggedIn] = useState(false)
  const [roleFlags, setRoleFlags] = useState({ isClub: false, isCoach: false, isReferee: false, isFed: false })
  const kijkmodus = useKijkmodus()
  useEffect(() => {
    // Schilder meteen vanuit de cache (geen flikkering), en haal enkel verse staat op
    // wanneer de cache ontbreekt of verlopen is — dat spaart een netwerkronde per navigatie.
    const cached = readNavAuth()
    if (cached) {
      setLoggedIn(cached.state.loggedIn)
      setRoleFlags({ isClub: Boolean(cached.state.isClub), isCoach: Boolean(cached.state.isCoach), isReferee: Boolean(cached.state.isReferee), isFed: Boolean(cached.state.isFed) })
    }
    if (cached?.fresh) return
    fetch('/api/users/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        // Wie wat ziet per rol: lib/menu-rechten.ts.
        const state = menuRechten((d as { user?: unknown } | null)?.user ?? null)
        setLoggedIn(state.loggedIn)
        setRoleFlags({ isClub: state.isClub, isCoach: state.isCoach, isReferee: state.isReferee, isFed: state.isFed })
        writeNavAuth(state)
      })
      .catch(() => {})
  }, [])
  // Het persoonlijke deel van het menu: meteen na het laden halen, zodat het er staat als je het opent.
  const [menu, setMenu] = useState<KopMenu | null>(null)
  useEffect(() => {
    if (!loggedIn) return
    void laadIngelogdMenu()
    const bewaard = readKopMenu()
    if (bewaard) setMenu(bewaard.menu)
    if (bewaard?.fresh) return
    fetch('/api/platform/menu', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { menu?: KopMenu | null } | null) => {
        if (!d?.menu) return
        setMenu(d.menu)
        writeKopMenu(d.menu)
      })
      .catch(() => {})
  }, [loggedIn])
  // 🔔 Ongelezen meldingen (lib/meldingen.ts). Hoogstens één keer per minuut opvragen per tab.
  const [ongelezen, setOngelezen] = useState(0)
  useEffect(() => {
    if (!loggedIn) return
    const KEY = 'kb-meldingen-telling'
    try {
      const c = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { n: number; t: number } | null
      if (c && Date.now() - c.t < 60_000) {
        setOngelezen(c.n)
        return
      }
    } catch {
      /* geen opslag — gewoon opvragen */
    }
    fetch('/api/meldingen?telling=1', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ongelezen?: number } | null) => {
        const n = d?.ongelezen ?? 0
        setOngelezen(n)
        try {
          sessionStorage.setItem(KEY, JSON.stringify({ n, t: Date.now() }))
        } catch {
          /* idem */
        }
      })
      .catch(() => {})
  }, [loggedIn])
  const menuActive = active !== null && MENU_SECTIONS.includes(active)
  return (
    <>
    <header className="sh">
      <div className="sh-inner">
        <Link href="/" className="sh-brand" title="Naar de wedstrijden">
          <Merk />
        </Link>

        {/* Weer + navigatie vormen één rechtercluster: zo wikkelen ze samen netjes onder de titel
            op smalle schermen i.p.v. dat het weer apart blijft hangen. */}
        <div className="sh-right">
          <WeatherWidget variant="compact" />

          <nav className="sh-nav">
          {PRIMARY.map((l) => (
            <Link key={l.href} href={l.href} className={`sh-link sh-link-${l.key} ${active === l.key ? 'on' : ''}`}>
              {l.label}
            </Link>
          ))}

          {loggedIn && (
            <Link href="/meldingen" className="sh-link sh-bel" aria-label={ongelezen ? `${ongelezen} nieuwe meldingen` : 'Meldingen'} title="Meldingen">
              <Ic>🔔</Ic>{ongelezen > 0 && <span className="sh-bel-n">{ongelezen > 9 ? '9+' : ongelezen}</span>}
            </Link>
          )}

          <div className="sh-more">
            <button
              type="button"
              className={`sh-link sh-more-btn ${menuActive ? 'on' : ''}`}
              aria-expanded={open ? 'true' : 'false'}
              onClick={() => setOpen((v) => !v)}
            >
              Meer ▾
            </button>
            {open && (
              <>
                <div className="sh-more-backdrop" onClick={() => setOpen(false)} />
                <div className={`sh-more-menu${loggedIn && menu ? ' ingelogd' : ''}`}>
                  {loggedIn && menu ? (
                    <IngelogdMenu menu={menu} sluit={() => setOpen(false)} />
                  ) : (
                    <>
                      {/* Eén ingang voor iedereen: supporter, speler, scheidsrechter, club en federatie.
                          Zelfde venster; je rechten bepalen welke blokken erin staan. */}
                      <div className="sh-more-group">
                        <div className="sh-tegels">
                          {loggedIn ? (
                            <Link href="/hub" className="sh-tegel hoofd breed" onClick={() => setOpen(false)}>
                              <Ic>🏠</Ic> <span>Mijn Krachtbal</span>
                            </Link>
                          ) : (
                            <>
                              <Link href="/inloggen" className="sh-tegel hoofd" onClick={() => setOpen(false)}>
                                <Ic>🔐</Ic> <span>Inloggen</span>
                              </Link>
                              <Link href="/registreren" className="sh-tegel" onClick={() => setOpen(false)}>
                                <Ic>📝</Ic> <span>Registreren</span>
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="sh-more-group">
                        <div className="sh-more-grouphead">Volgen &amp; meespelen</div>
                        {VOLGEN.map((l) => (
                          <Link key={l.href} href={l.href} className="sh-more-item" onClick={() => setOpen(false)}>
                            <Ic>{l.label}</Ic>
                          </Link>
                        ))}
                      </div>
                      <div className="sh-more-group">
                        <div className="sh-more-grouphead">Ontdekken</div>
                        {ONTDEKKEN.map((l) => (
                          <Link key={l.href} href={l.href} className="sh-more-item" onClick={() => setOpen(false)}>
                            <Ic>{l.label}</Ic>
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="sh-more-group">
                    <ThemaKeuze />
                  </div>
                  {loggedIn && (
                    <div className="sh-more-group">
                      <div className="sh-more-grouphead">Account</div>
                      <div className="sh-more-account">
                        {/* Beheerder? Bekijk de site zoals een vers geregistreerd lid ze ziet.
                            Terugkeren gebeurt via de vaste banner onderaan (die blijft altijd
                            zichtbaar, ook al is dit menu-item in kijkmodus verborgen). */}
                        {roleFlags.isFed && !kijkmodus && (
                          <button type="button" className="sh-more-item" onClick={() => { setOpen(false); zetKijkmodus(true) }}>
                            <Ic>👁</Ic> Bekijk als supporter
                          </button>
                        )}
                        <button type="button" className="sh-more-item" onClick={() => { setOpen(false); void uitloggen() }}>
                          <Ic>🚪</Ic> Uitloggen
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </nav>
        </div>
      </div>
    </header>
    <KijkmodusBalk />
    </>
  )
}
