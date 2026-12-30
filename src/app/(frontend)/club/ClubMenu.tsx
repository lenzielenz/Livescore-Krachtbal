import Link from 'next/link'

import Ic from '@/components/Ic'
import { BuitenWerkplatform } from '@/components/fed-shell/BuitenWerkplatform'
import type { ClubRecht } from '@/lib/club-rechten'

// De indeling van "Mijn club": vijf vaste plekken in een tabbalk, zodat niet alles onder elkaar staat.
//   Overzicht   — wat te doen is en de wedstrijden van dit en volgend weekend (startpunt)
//   Wedstrijden — alle komende wedstrijden, per speelweekend
//   Leden       — ledenbestand, registratie, uitleningen, coaches, blessures   (clubstaf)
//   Geld        — boetes, facturen, scheidsrechterskosten                     (clubstaf)
//   Meer        — statistieken, schermen, pronostiek, referendum, inschrijving
// Elke tegel staat op precies één plek. Wat enkel de clubstaf aangaat, ziet een coach niet.
//
// Wie het clubplatform krijgt (clubstaf, coach, trainer: lib/club-nav.ts), heeft al die luiken in de
// zijbalk; de tabbalk en de tegels trekken zich dan terug (BuitenWerkplatform). Elke tegel moet daarom
// ook in CLUB_NAV staan — de test in tests/unit/club-nav.unit.spec.ts bewaakt dat.

export type ClubTab = 'overzicht' | 'wedstrijden' | 'leden' | 'geld' | 'meer'
export const CLUB_TABS: ClubTab[] = ['overzicht', 'wedstrijden', 'leden', 'geld', 'meer']

type Tegel = { href: string; icoon: string; label: string; tab: Exclude<ClubTab, 'overzicht'>; recht?: ClubRecht; beheerder?: boolean }

export const TEGELS: Tegel[] = [
  { tab: 'wedstrijden', href: '/wedstrijdbladen', icoon: '📄', label: 'Wedstrijdbladen' },
  { tab: 'leden', href: '/club/leden', icoon: '🪪', label: 'Leden — wie mag spelen', recht: 'leden' },
  { tab: 'leden', href: '/beheer/spelers', icoon: '➕', label: 'Lijst invoeren', recht: 'leden' },
  { tab: 'leden', href: '/club/uitleningen', icoon: '🤝', label: 'Uitleningen jeugd', recht: 'leden' },
  { tab: 'leden', href: '/beheer/club-team', icoon: '👥', label: 'Rechten', beheerder: true },
  { tab: 'leden', href: '/ongevallen', icoon: '🚑', label: 'Blessures', recht: 'leden' },
  { tab: 'geld', href: '/club/facturen', icoon: '🧾', label: 'Facturen', recht: 'geld' },
  { tab: 'geld', href: '/club/boetes', icoon: '💶', label: 'Boetes & scheidsrechterskosten', recht: 'geld' },
  { tab: 'meer', href: '/club/inschrijving', icoon: '📝', label: 'Inschrijving seizoen', recht: 'bestuur' },
  { tab: 'meer', href: '/club/seizoen', icoon: '📊', label: 'Seizoensstatistieken' },
  { tab: 'meer', href: '/club/veldscherm', icoon: '🏟️', label: 'Veldscherm', recht: 'schermen' },
  { tab: 'meer', href: '/kantine', icoon: '🍻', label: 'Kantinescherm', recht: 'schermen' },
  { tab: 'meer', href: '/cast', icoon: '📺', label: 'Naar tv', recht: 'schermen' },
  { tab: 'meer', href: '/club/voorspel', icoon: '🔮', label: 'Pronostiek', recht: 'nieuws' },
  { tab: 'meer', href: '/club/referendum', icoon: '🏅', label: 'Speler van het jaar' },
]

const LABEL: Record<ClubTab, { icoon: string; tekst: string }> = {
  overzicht: { icoon: '🏠', tekst: 'Overzicht' },
  wedstrijden: { icoon: '📅', tekst: 'Wedstrijden' },
  leden: { icoon: '🪪', tekst: 'Leden' },
  geld: { icoon: '💶', tekst: 'Geld' },
  meer: { icoon: '⋯', tekst: 'Meer' },
}

/** Welke tabbladen deze gebruiker ziet: Leden en Geld enkel wie dat recht heeft. */
export function zichtbareTabs(rechten: ClubRecht[]): ClubTab[] {
  return CLUB_TABS.filter((t) => (t !== 'leden' && t !== 'geld') || rechten.includes(t))
}

/** De tabbalk bovenaan "Mijn club". `tellers` zet een bolletje met een getal achter een tab (iets te doen). */
export function ClubTabs({ actief, rechten, tellers = {} }: { actief: ClubTab; rechten: ClubRecht[]; tellers?: Partial<Record<ClubTab, number>> }) {
  return (
    <BuitenWerkplatform>
      <nav className="ctabs" aria-label="Onderdelen van je club">
        {zichtbareTabs(rechten).map((t) => (
          <Link key={t} href={t === 'overzicht' ? '/club' : `/club?tab=${t}`} className={`ctab${t === actief ? ' actief' : ''}`} aria-current={t === actief ? 'page' : undefined}>
            <span className="ctab-icoon" aria-hidden>
              <Ic>{LABEL[t].icoon}</Ic>
            </span>
            <span className="ctab-tekst">{LABEL[t].tekst}</span>
            {tellers[t] ? <span className="ctab-teller">{tellers[t]}</span> : null}
          </Link>
        ))}
      </nav>
    </BuitenWerkplatform>
  )
}

/** De tegels van één tabblad. */
export function ClubTegels({ tab, rechten, beheerder, titel }: { tab: Exclude<ClubTab, 'overzicht'>; rechten: ClubRecht[]; beheerder: boolean; titel?: string }) {
  const tegels = TEGELS.filter((t) => t.tab === tab && (!t.recht || rechten.includes(t.recht)) && (!t.beheerder || beheerder))
  if (!tegels.length) return null
  return (
    <BuitenWerkplatform>
      <section className="cmenu">
        {titel && <h2 className="cmenu-titel">{titel}</h2>}
        <div className="cmenu-raster">
          {tegels.map((t) => (
            <Link key={t.href} href={t.href} className="cmenu-tegel">
              <span className="cmenu-icoon" aria-hidden>
                <Ic>{t.icoon}</Ic>
              </span>
              <span className="cmenu-label">{t.label}</span>
            </Link>
          ))}
        </div>
      </section>
    </BuitenWerkplatform>
  )
}
