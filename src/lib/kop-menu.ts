import { userClubId, userTeamId, userTeamIds } from './access'
import type { FedIcon, FedNavItem } from './federatie-nav'
import { platformRol, snelItems, takenBronnen, type BlokSleutel, type PlatformBlok } from './platform-nav'

// Het Meer-menu van wie ingelogd is (components/IngelogdMenu.tsx). Een bezoeker zoekt zijn weg; wie
// ingelogd is, kent de site en komt iets doen. Bovenaan staat dus wat hij door zijn status het vaakst
// nodig heeft, daaronder wat van hemzelf is, en pas dan de rest van de site.
//
// De zwaarste status staat bovenaan, in dezelfde volgorde als zijn rolnaam (platformRol). Wie maar één
// status heeft, krijgt er zes snelkoppelingen van, anders vier per status: zo past het op een gsm.
// Puur: geen React, geen databank. De rechten zitten al in de blokken (lib/platform-nav.ts).

export type KopTegel = { key: string; label: string; href: string; icon: FedIcon }
export type KopBlok = { key: string; titel: string; items: KopTegel[] }
export type KopMenu = { naam: string; rol: string; blokken: KopBlok[]; takenUrls: string[] }

const VOLGORDE: BlokSleutel[] = ['federatie', 'club', 'scheidsrechter', 'taken']

const tegel = ({ key, label, href, icon }: FedNavItem): KopTegel => ({ key, label, href, icon })
const nummer = (v: unknown): number | null => (v != null && Number.isFinite(Number(v)) ? Number(v) : null)

/** Wat van de gebruiker zelf is: zijn ploeg, zijn berichten, zijn fiche(s). Zijn profiel staat al bovenaan. */
function vanJou(user: unknown, blokken: PlatformBlok[], hoeveel: number): KopTegel[] {
  const items = blokken.find((b) => b.key === 'jij')?.groepen.flatMap((g) => g.items) ?? []
  const pak = (...keys: string[]) => items.filter((i) => keys.includes(i.key)).map(tegel)
  const ploeg = nummer(userTeamId(user)) ?? userTeamIds(user)[0] ?? null
  const club = blokken.some((b) => b.key === 'club') ? null : nummer(userClubId(user))
  return [
    ...(ploeg != null ? [{ key: 'mijn-ploeg', label: 'Mijn ploeg', href: `/ploegen/${ploeg}`, icon: 'ploegen' as const }] : []),
    ...(club != null ? [{ key: 'mijn-club', label: 'Mijn club', href: `/clubs/${club}`, icon: 'clubs' as const }] : []),
    ...pak('berichten'),
    ...pak('ontwikkeling', 'fiche'),
    ...items.filter((i) => i.key.startsWith('kind-')).map(tegel),
    ...pak('badges'),
    ...pak('borden'),
    { key: 'pronostiek', label: 'Pronostiek', href: '/pronostiek', icon: 'pronostiek' as const },
  ].slice(0, hoeveel)
}

export function kopMenu(user: unknown, blokken: PlatformBlok[]): KopMenu {
  const werk = VOLGORDE.map((k) => blokken.find((b) => b.key === k)).filter((b): b is PlatformBlok => b != null)
  const { name, email } = (user ?? {}) as { name?: unknown; email?: unknown }
  const naam = typeof name === 'string' && name.trim() ? name.trim() : typeof email === 'string' ? email.split('@')[0]! : ''
  return {
    naam,
    rol: platformRol(user, blokken),
    blokken: [
      ...werk.map((b) => ({ key: b.key, titel: b.titel, items: snelItems(b, werk.length === 1 ? 6 : 4).map(tegel) })),
      { key: 'jij', titel: 'Voor jou', items: vanJou(user, blokken, werk.length ? 4 : 6) },
    ],
    takenUrls: takenBronnen(user, blokken),
  }
}
