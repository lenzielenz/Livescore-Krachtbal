import { hasRole, isFederationLevel, userClubId, userOfficialId, userPlayerId } from './access'
import { CLUB_NAV, clubNavVoor, type ClubRechten, clubRechtenVan, clubRolLabel, ploegTitel } from './club-nav'
import { FED_NAV, navVoor, type FedNavGroup, type FedNavItem } from './federatie-nav'
import { TEST_FUNCTIE } from './testspelers'

// Eén platform voor iedereen die inlogt: "Mijn Krachtbal". Het menu is opgebouwd uit BLOKKEN. Elk blok
// hoort bij een recht en komt er gewoon onder bij; wat je al had, blijft op zijn plaats staan. Wie van
// lid scheidsrechter of clubmedewerker wordt, vindt dus alles terug waar het stond.
//
//   Voor jou         iedereen: profiel, badges, eigen ledenfiche(s)
//   Scheidsrechter   rol scheidsrechter, of de federatie met een eigen scheidsrechtersdossier
//   Mijn club        clubstaf, of de federatie met een eigen club (lib/club-nav.ts). Een coach, trainer of
//                    jeugdverantwoordelijke krijgt hier "Mijn ploeg": enkel wat bij zijn functie hoort
//   Jouw taken       losse functies die de federatie toekende (lib/function-grants.ts)
//   Federatie        federatie of admin (lib/federatie-nav.ts)
//
// Puur: geen React, geen databank. Het menu toont enkel ingangen; elke pagina en route controleert zelf.

export type BlokSleutel = 'jij' | 'scheidsrechter' | 'club' | 'taken' | 'federatie'

export type PlatformBlok = {
  key: BlokSleutel
  titel: string
  /** Waar "open" naartoe gaat. */
  href: string
  groepen: FedNavGroup[]
}

export const START: FedNavItem = { key: 'start', label: 'Start', hint: 'Jouw overzicht: wat je kan doen en je wedstrijden', href: '/hub', icon: 'start', zoek: ['home', 'mijn krachtbal', 'overzicht'] }

const SCHEIDSRECHTER: FedNavItem[] = [
  { key: 'sr-wedstrijden', label: 'Mijn wedstrijden', hint: 'De wedstrijden die jij fluit, met het wedstrijdblad', href: '/scheidsrechter/portaal', icon: 'fluiten', zoek: ['fluiten', 'aanduiding', 'blad'] },
  { key: 'sr-beschikbaar', label: 'Beschikbaarheid', hint: 'Aantikken wanneer je kan fluiten', href: '/scheidsrechter/portaal?tab=beschikbaar', icon: 'aanwezigheid', zoek: ['wanneer', 'weekend', 'vrij'] },
  { key: 'sr-vrij', label: 'Vrije wedstrijden', hint: 'Wedstrijden zonder scheidsrechter: neem er zelf een op', href: '/scheidsrechter/portaal?tab=vrij', icon: 'wedstrijden', zoek: ['opnemen'] },
  { key: 'sr-dossier', label: 'Mijn dossier', hint: 'Je opleiding, brevet en evaluaties; wie jij begeleidt', href: '/scheidsrechter/portaal?tab=dossier', icon: 'opleiding', zoek: ['brevet', 'examen', 'stage', 'evaluatie', 'begeleider'] },
  { key: 'sr-qr', label: 'Mijn QR-code', hint: 'Om een wedstrijd vrij te geven, ook voor je vervanger', href: '/scheidsrechter/portaal?tab=qr', icon: 'qr', zoek: ['code', 'vrijgeven', 'ziek'] },
  { key: 'sr-vergoeding', label: 'Vergoedingen', hint: 'Je kwitantie: wedstrijden en kilometers', href: '/vergoedingen', icon: 'geld', zoek: ['onkosten', 'kilometers', 'kwitantie'] },
]

const idVan = (v: unknown): number | null => {
  const id = Number(v && typeof v === 'object' ? (v as { id?: unknown }).id : v)
  return v != null && Number.isFinite(id) ? id : null
}

function jijItems(user: unknown): FedNavItem[] {
  const uit: FedNavItem[] = [
    { key: 'profiel', label: 'Mijn profiel', hint: 'Je gegevens, je club en ploeg, meldingen', href: '/profiel', icon: 'profiel', zoek: ['instellingen', 'wachtwoord', 'ploeg'] },
    { key: 'badges', label: 'Badges & paspoort', hint: 'Wat je als supporter verzamelde', href: '/profiel/badges', icon: 'referendum', zoek: ['punten', 'paspoort'], ook: ['/profiel/paspoort', '/profiel/scorecard'] },
  ]
  uit.push({ key: 'berichten', label: 'Berichten', hint: 'Schrijf je ploeg, je club, een andere ploeg of één persoon', href: '/berichten', icon: 'berichten', zoek: ['chat', 'team', 'praten', 'bericht', 'online'] })
  uit.push({ key: 'borden', label: 'Borden', hint: 'Taken op een bord: voor jezelf of samen', href: '/borden', icon: 'bord', zoek: ['kanban', 'taken', 'to do', 'lijst'] })
  const speler = idVan(userPlayerId(user))
  if (speler != null) {
    uit.push(
      { key: 'fiche', label: 'Mijn ledenfiche', hint: 'Je lidmaatschap, medische keuring en documenten', href: `/lid/${speler}`, icon: 'leden', zoek: ['lid', 'keuring', 'attest', 'adres'] },
      { key: 'ontwikkeling', label: 'Mijn ontwikkeling', hint: 'Je statistieken en hoe je evolueert', href: '/ontwikkeling', icon: 'progressie', zoek: ['skill', 'statistieken'] },
    )
  }
  // Een ouder ziet de fiche van elk kind.
  const kinderen = (user as { kinderen?: unknown } | null)?.kinderen
  for (const k of Array.isArray(kinderen) ? kinderen : []) {
    const id = idVan(k)
    if (id == null || id === speler) continue
    const naam = k && typeof k === 'object' ? String((k as { name?: unknown }).name ?? '').trim() : ''
    uit.push({ key: `kind-${id}`, label: naam ? `Fiche ${naam}` : 'Ledenfiche kind', hint: 'Lidmaatschap, medische keuring en documenten van je kind', href: `/lid/${id}`, icon: 'leden', zoek: ['kind', 'lid', 'keuring'] })
  }
  return uit
}

/** Is dit iemand die zelf fluit? Zelfde regel als het portaal: de rol scheidsrechter, of de federatie met
 *  een eigen dossier. Een dossier zonder de rol volstaat niet (rol afgenomen), en een admin erft de rol
 *  wel voor de rechten, maar fluit daarom nog niet. */
function fluitZelf(user: unknown): boolean {
  const rollen = (user as { roles?: unknown } | null)?.roles
  return (Array.isArray(rollen) && rollen.includes('scheidsrechter')) || (isFederationLevel(user) && userOfficialId(user) != null)
}

const TESTEN: FedNavItem = { key: 'testspelers', label: 'Aantekenen testen', hint: 'Een testwedstrijd, of een echte met vijf testspelers per ploeg', href: '/scorekeeper', icon: 'aantekenaars', zoek: ['test', 'testspelers', 'wissel', 'doelpunt', 'oefenen'] }

/** De menu-items van losse toegekende functies ("beheer/scheidsrechters" → Scheidsrechters). */
function taakItems(functies: string[], al: Set<string>): FedNavItem[] {
  const alle = [...FED_NAV, ...CLUB_NAV].flatMap((g) => g.items)
  const uit: FedNavItem[] = []
  for (const f of new Set(functies)) {
    const i = f === TEST_FUNCTIE ? TESTEN : alle.find((x) => x.href === `/${f}`)
    if (i && !al.has(i.href)) uit.push({ key: `taak-${i.key}`, label: i.label, hint: i.hint, href: i.href, icon: i.icon, zoek: i.zoek, ook: i.ook })
  }
  return uit
}

/** Alle blokken waar deze gebruiker recht op heeft, altijd in dezelfde volgorde. Niet ingelogd → leeg. */
export function platformBlokken(user: unknown, functies: string[] = []): PlatformBlok[] {
  if (!user) return []
  const fed = isFederationLevel(user)
  const uit: PlatformBlok[] = [
    { key: 'jij', titel: 'Voor jou', href: '/profiel', groepen: [{ key: 'jij', titel: 'Voor jou', items: jijItems(user) }] },
  ]
  if (fluitZelf(user)) {
    uit.push({
      key: 'scheidsrechter',
      titel: 'Scheidsrechter',
     
      href: '/scheidsrechter/portaal',
      groepen: [{ key: 'scheidsrechter', titel: 'Scheidsrechter', items: SCHEIDSRECHTER }],
    })
  }

  const fedGroepen = fed ? navVoor({ isAdmin: hasRole(user, 'admin') }) : []
  const inFed = new Set(fedGroepen.flatMap((g) => g.items.map((i) => i.href)))
  // De federatie met een eigen club mag daar alles, zoals voorheen via "Mijn club".
  const eigen = clubRechtenVan(user)
  const rechten: ClubRechten | null = fed && eigen ? { ...eigen, beheerder: true, federatie: !hasRole(user, 'club-beheerder', 'club-medewerker') } : eigen
  /** Enkel coach, trainer …: dan heet het blok naar zijn ploeg. */
  const ploeg = rechten != null && !rechten.beheerder && !rechten.rechten.length
  if (rechten) {
    // Eigen sleutels (club-…): sommige luiken bestaan ook bij de federatie. Hetzelfde scherm staat er
    // maar één keer in.
    const groepen = clubNavVoor(rechten)
      .map((g) => ({ ...g, key: `club-${g.key}`, items: g.items.filter((i) => !inFed.has(i.href)).map((i) => ({ ...i, key: `club-${i.key}` })) }))
      .filter((g) => g.items.length > 0)
    uit.push(ploeg ? { key: 'club', titel: ploegTitel(rechten.functies), href: groepen[0]?.items[0]?.href ?? '/club', groepen } : { key: 'club', titel: 'Mijn club', href: '/club', groepen })
  }

  if (!fed && functies.length) {
    const taken = taakItems(functies, new Set(uit.flatMap((b) => b.groepen.flatMap((g) => g.items.map((i) => i.href)))))
    if (taken.length) uit.push({ key: 'taken', titel: 'Jouw taken', href: taken[0]!.href, groepen: [{ key: 'taken', titel: 'Jouw taken', items: taken }] })
  }
  if (fed) uit.push({ key: 'federatie', titel: 'Federatie', href: '/federatie', groepen: fedGroepen })
  return uit
}

/** Het volledige menu: Start, en daaronder elk blok met zijn groepen. */
export function platformMenu(blokken: PlatformBlok[]): FedNavGroup[] {
  return [
    { key: 'overzicht', titel: 'Start', items: [START] },
    ...blokken.flatMap((b) => b.groepen.map((g, i) => ({ ...g, blok: { key: b.key, titel: b.titel, eerste: i === 0 } }))),
  ]
}

/** Hoe iemand onderaan de zijbalk staat: wat hij hier het meest is. */
export function platformRol(user: unknown, blokken: PlatformBlok[]): string {
  if (hasRole(user, 'admin')) return 'Beheerder'
  const heeft = (k: BlokSleutel) => blokken.some((b) => b.key === k)
  if (heeft('federatie')) return 'Federatie'
  if (heeft('club')) return clubRolLabel(user)
  if (heeft('scheidsrechter')) return 'Scheidsrechter'
  if (userPlayerId(user) != null) return 'Speler'
  return userClubId(user) != null ? 'Clublid' : 'Supporter'
}

/** Waar komen de tellers naast de menu-items vandaan? */
export function takenBronnen(user: unknown, blokken: PlatformBlok[]): string[] {
  const uit: string[] = []
  if (blokken.some((b) => b.key === 'federatie')) uit.push('/api/federatie/taken')
  if (userClubId(user) != null && hasRole(user, 'club-beheerder', 'club-medewerker')) uit.push('/api/club/taken')
  return uit
}

/** Wat het vaakst nodig is, per blok, voor op de startpagina en in het Meer-menu (lib/kop-menu.ts). */
const SNEL: Partial<Record<BlokSleutel, string[]>> = {
  scheidsrechter: ['sr-wedstrijden', 'sr-beschikbaar', 'sr-vrij', 'sr-vergoeding', 'sr-qr', 'sr-dossier'],
  club: ['club-wedstrijden', 'club-ploegen', 'club-wie-komt', 'club-leden', 'club-geld', 'club-feedback', 'club-bladen'],
  federatie: ['aanvragen', 'planner', 'scheidsrechters', 'leden', 'wedstrijden', 'facturen'],
}

export function snelItems(blok: PlatformBlok, hoeveel = 4): FedNavItem[] {
  const items = blok.groepen.flatMap((g) => g.items)
  const eerst = (SNEL[blok.key] ?? []).map((k) => items.find((i) => i.key === k)).filter((i): i is FedNavItem => i != null)
  return (eerst.length ? eerst : items).slice(0, hoeveel)
}
