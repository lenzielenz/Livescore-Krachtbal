'use client'

import { ChevronDown, ChevronRight, Eye, Globe, ListTodo, LogOut, Menu, Search, UserRound, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Merk } from '@/components/Merk'
import { ThemaKeuze } from '@/components/ThemaKeuze'
import { actiefItem, type FedNavGroup, groepVan, tellersPerItem } from '@/lib/federatie-nav'
import type { BlokSleutel } from '@/lib/platform-nav'
import { meldPlatformOpen } from '@/lib/platform-open'
import { uitloggen, zetKijkmodus } from '@/lib/sessie-client'
import { bewaardeTaken, haalTaken, type TakenStand } from '@/lib/taken-client'
import { KijkmodusBalk } from '@/components/KijkmodusBalk'
import { Bel } from './Bel'
import { ChatKnop } from './ChatKnop'
import { FedPalette } from './FedPalette'
import { FedShellProvider } from './context'
import { FedIcon } from './FedIcon'
import { SnelMenu } from './SnelMenu'
import './fed-shell.css'

// Mijn Krachtbal: een vaste zijbalk met blokken, een topbalk met zoeken (Ctrl+K), meldingen en account,
// en daarnaast de pagina zelf. De pagina's blijven wat ze zijn; enkel hun kader verandert. Voor iedereen
// hetzelfde venster: welke blokken erin staan, beslist FedShellGate (lib/platform-nav.ts).

const KLAP_KEY = 'kb-platform-klap'

type ShellProps = {
  /** Het menu, al gefilterd op wat deze gebruiker mag (platformMenu). */
  groepen: FedNavGroup[]
  /** De blokken die erin staan, voor onderdelen die zich dan terugtrekken. */
  blokken: BlokSleutel[]
  naam: string
  rolLabel: string
  /** Open taken voor de tellers naast de menu-items; leeg = geen tellers. */
  takenUrls: string[]
  children: ReactNode
}

const initialen = (naam: string) =>
  naam
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

export function FedShell(props: ShellProps) {
  return (
    <FedShellProvider value={props.blokken}>
      <ShellBinnen {...props} />
    </FedShellProvider>
  )
}

/** Volgt de querystring (?tab=… op /club): een tabblad is daar een eigen menu-item. In een Suspense,
 *  zodat useSearchParams een pagina nooit uit de server-render haalt. */
function ZoekVolger({ onZoek }: { onZoek: (zoek: string) => void }) {
  const zoek = useSearchParams().toString()
  useEffect(() => onZoek(zoek), [zoek, onZoek])
  return null
}

function ShellBinnen({ groepen, blokken, naam, rolLabel, takenUrls, children }: ShellProps) {
  const pad = usePathname()
  const isFed = blokken.includes('federatie')
  // Wie meer heeft dan het gewone blok "Voor jou", kan de site ook eens als supporter bekijken.
  const magKijken = blokken.length > 1
  const takenHref = isFed ? '/federatie' : '/club'
  const takenSleutel = takenUrls.join('|')
  const [zoek, setZoek] = useState('')
  const actief = useMemo(() => actiefItem(groepen, pad, zoek), [groepen, pad, zoek])
  const actieveGroep = groepVan(groepen, actief)

  const [menuOpen, setMenuOpen] = useState(false)
  const [paletOpen, setPaletOpen] = useState(false)
  const [stand, setStand] = useState<TakenStand | null>(null)
  // Eén blok tegelijk open (Voor jou, Mijn club, Federatie …), zodat het menu kort blijft: het blok waar je zit, of
  // wat je zelf laatst opende. De groepen erin: wat je zelf in- of uitklapte, anders enkel waar je nu bent.
  const [blokOpen, setBlokOpen] = useState<string | null>(null)
  const [klap, setKlap] = useState<Record<string, boolean>>({})
  const gebruikersmenu = useRef<HTMLDetailsElement>(null)

  // Het bord krijgt als teller wat er NIEUW binnenkwam (nog niemand mee bezig): dat is wat aandacht vraagt.
  const tellers = useMemo(() => {
    if (!stand) return {}
    const t = tellersPerItem(groepen, stand.taken)
    if (stand.aanvragen?.nieuw) t.aanvragen = stand.aanvragen.nieuw
    return t
  }, [groepen, stand])
  const blokkenLijst = useMemo(() => {
    const uit: { key: string; titel: string; groepen: FedNavGroup[] }[] = []
    for (const g of groepen) {
      if (!g.blok) continue
      if (g.blok.eerste) uit.push({ key: g.blok.key, titel: g.blok.titel, groepen: [] })
      uit[uit.length - 1]!.groepen.push(g)
    }
    return uit
  }, [groepen])
  const actiefBlok = actieveGroep?.blok?.key ?? null
  const groepOpen = (g: FedNavGroup, kort: boolean) => klap[g.key] ?? (kort || actieveGroep?.key === g.key)
  const som = (g: FedNavGroup) => g.items.reduce((n, i) => n + (tellers[i.key] ?? 0), 0)

  const bewaar = (blok: string | null, k: Record<string, boolean>) => {
    setBlokOpen(blok)
    setKlap(k)
    try {
      localStorage.setItem(KLAP_KEY, JSON.stringify({ blok, klap: k }))
    } catch {
      /* geen opslag: gewoon de standaard */
    }
  }
  // Pas na het mounten terughalen: geen hydration-verschil. Waar je nu zit, gaat voor.
  useEffect(() => {
    try {
      const b = JSON.parse(localStorage.getItem(KLAP_KEY) ?? 'null') as { blok?: string | null; klap?: Record<string, boolean> } | null
      setKlap(b?.klap ?? {})
      setBlokOpen(actiefBlok ?? b?.blok ?? null)
    } catch {
      setBlokOpen(actiefBlok)
    }
  }, [actiefBlok])

  // Open taken voor de tellers (lib/taken-client.ts).
  const laadTaken = useCallback(
    (geforceerd = false) => {
      if (!takenSleutel) return
      const urls = takenSleutel.split('|')
      const oud = geforceerd ? null : bewaardeTaken(urls)
      if (oud) setStand(oud.stand)
      if (oud?.vers) return
      void haalTaken(urls).then((nieuw) => nieuw && setStand(nieuw))
    },
    [takenSleutel],
  )
  useEffect(() => laadTaken(), [pad, laadTaken])

  // Geen sneeuw of vuurwerk terwijl je werkt.
  useEffect(() => meldPlatformOpen(), [])

  // Mobiel menu en gebruikersmenu sluiten bij navigatie.
  useEffect(() => {
    setMenuOpen(false)
    if (gebruikersmenu.current) gebruikersmenu.current.open = false
  }, [pad, zoek])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletOpen(true)
      } else if (e.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    const buiten = (e: MouseEvent) => {
      const m = gebruikersmenu.current
      if (m?.open && !m.contains(e.target as Node)) m.open = false
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', buiten)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', buiten)
    }
  }, [])

  // Hoeveel soorten werk er liggen, niet de som: 100 wedstrijden zonder scheidsrechter is één ding om te doen.
  const teDoen = stand?.taken.filter((t) => t.aantal > 0).length ?? 0

  return (
    <div className="fs">
      {menuOpen && <div className="fs-scrim" onClick={() => setMenuOpen(false)} aria-hidden />}
      <aside className={`fs-side ${menuOpen ? 'open' : ''}`} aria-label="Mijn Krachtbal">
        <div className="fs-side-kop">
          <Link href="/hub" className="fs-merk" aria-label="Mijn Krachtbal — naar je startpagina">
            <span className="fs-merk-naam">
              <Merk />
            </span>
            <span className="fs-merk-sub">Mijn Krachtbal</span>
          </Link>
          <button type="button" className="fs-icoonknop fs-alleen-mobiel" onClick={() => setMenuOpen(false)} aria-label="Menu sluiten">
            <X className="fs-icon" aria-hidden />
          </button>
        </div>

        <nav className="fs-nav">
          {groepen
            .filter((g) => !g.blok)
            .map((g) => (
              <Lijst key={g.key} groep={g} actief={actief?.key} tellers={tellers} top />
            ))}
          {blokkenLijst.map((b) => {
            // Wie maar één blok heeft, hoeft niets open te klappen.
            const open = blokkenLijst.length === 1 || blokOpen === b.key
            const n = b.groepen.reduce((t, g) => t + som(g), 0)
            const kort = b.groepen.reduce((t, g) => t + g.items.length, 0) <= 8
            return (
              <section key={b.key} className="fs-blok">
                <h2>
                  <button type="button" aria-expanded={open} disabled={blokkenLijst.length === 1} onClick={() => bewaar(open ? null : b.key, klap)}>
                    <span>{b.titel}</span>
                    {!open && n > 0 && <span className="fs-teller">{kortGetal(n)}</span>}
                    {blokkenLijst.length > 1 && <ChevronDown className="fs-chev" aria-hidden />}
                  </button>
                </h2>
                {open &&
                  b.groepen.map((g) => {
                    // Een overzicht, of een blok met maar één groep: de bloktitel zegt het al, geen tweede kop.
                    if (g.key.endsWith('overzicht') || g.titel === b.titel) return <Lijst key={g.key} groep={g} actief={actief?.key} tellers={tellers} top />
                    const uit = groepOpen(g, kort)
                    const m = som(g)
                    return (
                      <div key={g.key} className="fs-groep">
                        <button type="button" className="fs-groep-kop" aria-expanded={uit} onClick={() => bewaar(blokOpen, { ...klap, [g.key]: !uit })}>
                          <span>{g.titel}</span>
                          {!uit && m > 0 && <span className="fs-teller fs-teller-klein">{kortGetal(m)}</span>}
                          <ChevronDown className="fs-chev" aria-hidden />
                        </button>
                        {uit && <Lijst groep={g} actief={actief?.key} tellers={tellers} />}
                      </div>
                    )
                  })}
              </section>
            )
          })}
        </nav>

        <div className="fs-side-voet">
          <span className="fs-avatar" aria-hidden>
            {initialen(naam)}
          </span>
          <span className="fs-wie">
            <strong>{naam}</strong>
            <small>{rolLabel}</small>
          </span>
        </div>
      </aside>

      <div className="fs-kolom">
        <header className="fs-top">
          <button type="button" className="fs-icoonknop fs-alleen-mobiel" onClick={() => setMenuOpen(true)} aria-label="Menu openen">
            <Menu className="fs-icon" aria-hidden />
          </button>

          <nav className="fs-kruimel" aria-label="Je bent hier">
            {actief && actieveGroep?.blok && (
              <>
                <span className="fs-kruimel-groep">{actieveGroep.blok.titel}</span>
                <ChevronRight className="fs-chev" aria-hidden />
              </>
            )}
            <strong>{actief?.label ?? 'Mijn Krachtbal'}</strong>
          </nav>

          <button type="button" className="fs-zoek" onClick={() => setPaletOpen(true)} aria-label="Zoek een scherm (Ctrl+K)">
            <Search className="fs-icon" aria-hidden />
            <span>Zoek een scherm…</span>
            <span className="fs-sneltoets" aria-hidden>
              <kbd>Ctrl</kbd>
              <kbd>K</kbd>
            </span>
          </button>

          <div className="fs-top-rechts">
            {isFed && <SnelMenu />}
            {teDoen > 0 && (
              <Link href={takenHref} className="fs-icoonknop fs-bel" aria-label={`Te doen: ${teDoen}`} title="Te doen">
                <ListTodo className="fs-icon" aria-hidden />
                <span className="fs-bel-n">{teDoen}</span>
              </Link>
            )}
            <ChatKnop />
            <Bel />

            <details ref={gebruikersmenu} className="fs-gebruiker">
              <summary>
                <span className="fs-avatar" aria-hidden>
                  {initialen(naam)}
                </span>
                <span className="fs-wie fs-alleen-breed">
                  <strong>{naam}</strong>
                  <small>{rolLabel}</small>
                </span>
                <ChevronDown className="fs-chev fs-alleen-breed" aria-hidden />
              </summary>
              <div className="fs-gebruiker-menu">
                <ThemaKeuze />
                <Link href="/profiel">
                  <UserRound className="fs-icon" aria-hidden /> Mijn profiel
                </Link>
                <Link href="/">
                  <Globe className="fs-icon" aria-hidden /> Naar de wedstrijden
                </Link>
                {magKijken && (
                  <button type="button" onClick={() => zetKijkmodus(true)}>
                    <Eye className="fs-icon" aria-hidden /> Bekijk als supporter
                  </button>
                )}
                <button type="button" onClick={() => void uitloggen()}>
                  <LogOut className="fs-icon" aria-hidden /> Uitloggen
                </button>
              </div>
            </details>
          </div>
        </header>

        <div className="fs-main" id="fed-inhoud">
          {children}
        </div>
      </div>

      <KijkmodusBalk />
      <FedPalette open={paletOpen} onClose={() => setPaletOpen(false)} groepen={groepen} />
      <Suspense fallback={null}>
        <ZoekVolger onZoek={setZoek} />
      </Suspense>
    </div>
  )
}

/** Een grote teller zegt niets meer: dan is het gewoon veel. */
const kortGetal = (n: number) => (n > 99 ? '99+' : n)

function Lijst({ groep, actief, tellers, top }: { groep: FedNavGroup; actief?: string; tellers: Record<string, number>; top?: boolean }) {
  return (
    <ul className={`fs-lijst${top ? ' fs-lijst-top' : ''}`}>
      {groep.items.map((i) => (
        <NavLink key={i.key} item={i} actief={actief === i.key} teller={tellers[i.key]} />
      ))}
    </ul>
  )
}

function NavLink({ item, actief, teller }: { item: { key: string; label: string; hint: string; href: string; icon: Parameters<typeof FedIcon>[0]['naam'] }; actief: boolean; teller?: number }) {
  return (
    <li>
      <Link href={item.href} title={item.hint} aria-current={actief ? 'page' : undefined} className={`fs-link ${actief ? 'on' : ''}`}>
        <FedIcon naam={item.icon} />
        <span className="fs-link-tekst">{item.label}</span>
        {teller ? (
          <span className="fs-teller" aria-label={`${teller} open`}>
            {kortGetal(teller)}
          </span>
        ) : null}
      </Link>
    </li>
  )
}
