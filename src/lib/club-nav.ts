import { hasRole, isFederationLevel, userClubId } from './access'
import { clubFunctiesVan } from './club-functies'
import { type ClubRecht, clubHeeft, rechtenInMenu } from './club-rechten'
import type { FedNavGroup, FedNavItem } from './federatie-nav'

// De navigatie van het clubplatform: dezelfde zijbalk, topbalk en Ctrl+K als bij de federatie
// (components/fed-shell), maar met de luiken van een club. Eén bron van waarheid: wat in de zijbalk
// staat, wat het zoekpalet vindt en welke tellers er verschijnen. Puur, zodat het getest kan worden.
//
// Wie wat ziet volgt de rechten in trappen (lib/club-rechten.ts, docs/FEDERATIEFLOW.md §2):
//   clubbeheerder    alles wat zijn club van de federatie kreeg, en hij deelt het uit
//   medewerker       wat de clubbeheerder hem gaf
//   coach, trainer, jeugdverantwoordelijke   wat bij die functie hoort (VOOR_FUNCTIE), in één kort lijstje
// Een gewoon lid of een speler krijgt dit blok niet. Het hele menu, met de andere blokken: lib/platform-nav.ts.

export type ClubRechten = {
  /** Clubbeheerder: rechten en functies toekennen. */
  beheerder: boolean
  /** Wat hij in de club mag. */
  rechten: ClubRecht[]
  /** Coach, trainer of jeugdverantwoordelijke: de menu's van die functies komen erbij. */
  functies: string[]
  /** De federatie die in haar eigen club meekijkt, zonder zelf in de staf te zitten. */
  federatie?: boolean
}

type ClubNavItem = FedNavItem & {
  /** Enkel wie dit recht heeft. Zonder: iedereen die een recht in de club heeft. */
  recht?: ClubRecht
  /** Enkel voor de clubbeheerder. */
  beheerder?: boolean
  /** Van de club alleen (geld, nieuwe leden): ook de federatie ziet dit niet, tenzij ze in de staf zit. */
  prive?: boolean
}

type ClubNavGroup = { key: string; titel: string; items: ClubNavItem[] }

export const CLUB_NAV: ClubNavGroup[] = [
  {
    key: 'overzicht',
    titel: 'Overzicht',
    items: [
      { key: 'dashboard', label: 'Overzicht club', hint: 'Wat er te doen is en de wedstrijden van dit en volgend weekend', href: '/club', icon: 'dashboard', zoek: ['start', 'dashboard', 'te doen', 'dit weekend'] },
    ],
  },
  {
    key: 'wedstrijden',
    titel: 'Wedstrijden',
    items: [
      { key: 'wedstrijden', label: 'Komende wedstrijden', hint: 'Alle wedstrijden per speelweekend: opstelling zetten, aantekenen, coach claimen', href: '/club?tab=wedstrijden', icon: 'wedstrijden', recht: 'wedstrijden', zoek: ['opstelling', 'aantekenen', 'kalender', 'coach', 'speelweekend'], ook: ['/opstelling'] },
      { key: 'verplaatsen', label: 'Wedstrijd verplaatsen', hint: 'Een nieuw moment voorstellen en zien wat de federatie beslist', href: '/club/verplaatsen', icon: 'verplaatsen', recht: 'wedstrijden', prive: true, zoek: ['verplaatsing', 'uitstellen', 'andere datum', 'zondag', 'aanvraag'] },
      { key: 'wie-komt', label: 'Wie komt?', hint: 'Per wedstrijd en training zien wie er is; trainingsuren, vervoer en taken', href: '/club/wie-komt', icon: 'aanwezigheid', recht: 'wedstrijden', zoek: ['aanwezig', 'afwezig', 'beschikbaar', 'selectie', 'opkomst', 'trainingsuren', 'carpool', 'vervoer', 'taken'] },
      { key: 'bladen', label: 'Wedstrijdbladen', hint: 'Elk blad van de club met de PDF; klacht indienen', href: '/wedstrijdbladen', icon: 'bladen', recht: 'wedstrijden', zoek: ['pdf', 'blad', 'uitslag', 'klacht'] },
      { key: 'inschrijving', label: 'Inschrijving seizoen', hint: 'Ploegen inschrijven voor het nieuwe seizoen, met voorkeuren voor de kalender', href: '/club/inschrijving', icon: 'inschrijvingen', recht: 'bestuur', zoek: ['ploeg inschrijven', 'voorkeur', 'nieuw seizoen'] },
    ],
  },
  {
    key: 'leden',
    titel: 'Leden & ploegen',
    items: [
      { key: 'nieuwe-leden', label: 'Nieuw lid', hint: 'Iedereen begint als lid en wordt speler zodra zijn gegevens ingevuld zijn; ook online aanvragen', href: '/club/nieuwe-leden', icon: 'lidToevoegen', recht: 'leden', prive: true, zoek: ['nieuwe speler', 'inschrijven', 'aanvraag', 'lid worden', 'qr', 'nieuwe leden', 'toevoegen', 'dokter', 'attest'] },
      { key: 'leden', label: 'Leden', hint: 'Wie mag spelen: registratie, medische keuring, ledenfiche en export', href: '/club/leden', icon: 'accounts', recht: 'leden', zoek: ['spelers', 'registratie', 'keuring', 'medisch', 'attest', 'ledenfiche', 'export', 'ouders'], ook: ['/lid'] },
      { key: 'ploegen', label: 'Ploegen', hint: 'Spelers verdelen over de ploegen, coaches kiezen en de volgende opstelling', href: '/club/ploegen', icon: 'ploegen', recht: 'leden', zoek: ['ploeg', 'team', 'verdelen', 'coach', 'opstelling', 'mijn ploeg', 'ledenbestand'], ook: ['/club?tab=leden'] },
      { key: 'staf', label: 'Rechten', hint: 'Wie mag wat: rechten per lid, coaches en trainers', href: '/beheer/club-team', icon: 'rechten', beheerder: true, zoek: ['coach', 'trainer', 'jeugdverantwoordelijke', 'medewerker', 'rollen', 'functies', 'rechten', 'tafel', 'aantekenaar', 'uitnodigen'] },
      { key: 'attesten', label: 'Medische attesten', hint: 'Ingevulde attesten scannen, blanco attesten bij het juiste lid voegen, blanco papier', href: '/club/attesten', icon: 'attest', recht: 'leden', prive: true, zoek: ['dokter', 'keuring', 'medisch', 'qr', 'scan', 'blanco', 'opladen', 'stapel'], ook: ['/medische-kaart/opladen'] },
      { key: 'verlengen', label: 'Wie blijft?', hint: 'Bestaande leden bevestigen met één tik; wie wil helpen', href: '/club/verlengen', icon: 'aanwezigheid', recht: 'leden', prive: true, zoek: ['verlengen', 'herinschrijven', 'volgend seizoen', 'vrijwilliger', 'helper', 'inschrijving'] },
      { key: 'wissels', label: 'Clubwissel', hint: 'Een speler van een andere club laten overkomen, of vrijgeven', href: '/club/wissels', icon: 'clubwissel', recht: 'leden', zoek: ['transfer', 'overstap', 'van club veranderen', 'vrijgeven', 'opzeggen'] },
      { key: 'uitleningen', label: 'Uitleningen jeugd', hint: 'Een jeugdspeler uitlenen aan of lenen van een andere club', href: '/club/uitleningen', icon: 'uitleningen', recht: 'leden', zoek: ['uitlenen', 'lenen', 'jeugd'] },
      { key: 'lid-toevoegen', label: 'Lijst invoeren', hint: 'Veel leden in één keer toevoegen aan een ploeg', href: '/beheer/spelers', icon: 'import', recht: 'leden', zoek: ['speler toevoegen', 'nieuw lid', 'aansluiten'] },
      { key: 'tucht', label: 'Tucht', hint: 'Uitsluitingen en schorsingen van je spelers; verweer en beroep', href: '/tucht', icon: 'tucht', recht: 'leden', prive: true, zoek: ['schorsing', 'uitsluiting', 'beroep', 'verweer'] },
      { key: 'blessures', label: 'Blessures & ongevallen', hint: 'Aangiften en getuigschriften voor de verzekering', href: '/ongevallen', icon: 'ongevallen', recht: 'leden', zoek: ['blessure', 'ongeval', 'getuigschrift', 'verzekering'] },
      { key: 'feedback', label: 'Feedback', hint: 'Een compliment of tip voor één speler; enkel hij en zijn ouders zien het', href: '/club/feedback', icon: 'bladen', recht: 'leden', zoek: ['tip', 'compliment', 'werkpunt', 'evaluatie'] },
    ],
  },
  {
    key: 'geld',
    titel: 'Geld',
    items: [
      { key: 'geld', label: 'Wat open staat', hint: 'Te betalen facturen en open boetes in één oogopslag', href: '/club?tab=geld', icon: 'geld', recht: 'geld', zoek: ['betalen', 'open', 'saldo'] },
      { key: 'lidgeld', label: 'Lidgeld', hint: 'Wie betaalde, wie nog niet; tarieven en schijven', href: '/club/lidgeld', icon: 'boetes', recht: 'geld', prive: true, zoek: ['betaling', 'tarief', 'schijven', 'bankafschrift', 'cash'] },
      { key: 'facturen', label: 'Facturen', hint: 'Facturen van de federatie: betaal-QR, mededeling, PDF en e-factuur', href: '/club/facturen', icon: 'facturen', recht: 'geld', zoek: ['factuur', 'betaling', 'qr', 'mededeling', 'aansluiting', 'peppol'] },
      { key: 'boetes', label: 'Boetes & SR-kosten', hint: 'Opgelegde boetes en scheidsrechterskosten: betalen of betwisten', href: '/club/boetes', icon: 'boetes', recht: 'geld', zoek: ['boete', 'scheidsrechterskosten', 'betwisten', 'forfait'] },
    ],
  },
  {
    key: 'club',
    titel: 'Club & supporters',
    items: [
      { key: 'agenda', label: 'Agenda', hint: 'Instaptornooien, opleidingen en activiteiten; je ploegen inschrijven', href: '/agenda', icon: 'kalender', zoek: ['tornooi', 'instap', 'opleiding', 'activiteit', 'inschrijven', 'evenement'] },
      { key: 'nieuws', label: 'Nieuws schrijven', hint: 'Berichten van je club op de nieuwspagina, met foto', href: '/redactie', icon: 'nieuws', recht: 'nieuws', prive: true, zoek: ['artikel', 'bericht', 'foto', 'publiceren'] },
      { key: 'nieuwsbrief', label: 'Nieuwsbrief', hint: 'Opmaken en versturen naar wie hem wil', href: '/redactie/nieuwsbrief', icon: 'nieuwsbrief', recht: 'nieuws', prive: true, zoek: ['mail', 'mailing', 'abonnees', 'versturen'] },
      { key: 'algemene-vergadering', label: 'Algemene vergadering', hint: 'De stem van je club: komen, volmacht geven en stemmen', href: '/algemene-vergadering', icon: 'stemmen', recht: 'bestuur', prive: true, zoek: ['stemmen', 'volmacht', 'av', 'statuten', 'besluit'] },
      { key: 'vergaderingen', label: 'Vergaderingen', hint: 'Agenda, verslag en taken van het bestuur', href: '/vergaderingen', icon: 'vergadering', recht: 'bestuur', prive: true, zoek: ['verslag', 'agenda', 'bestuur', 'notulen', 'taken'] },
      { key: 'documenten', label: 'Documenten', hint: 'Bestanden van de club en van de federatie', href: '/documenten', icon: 'documenten', zoek: ['verslag', 'formulier', 'pdf', 'opladen', 'bestand'] },
      { key: 'seizoen', label: 'Seizoensstatistieken', hint: 'Hoe de ploegen van de club het dit seizoen doen', href: '/club/seizoen', icon: 'statistieken', zoek: ['statistieken', 'cijfers', 'stand'] },
      { key: 'materiaal', label: 'Materiaal', hint: 'Ballen, truitjes en meer: wat er is en wie wat meekreeg', href: '/club/materiaal', icon: 'ploegen', recht: 'leden', zoek: ['ballen', 'truitjes', 'uitrusting', 'uitlenen', 'inventaris'] },
      { key: 'bestellen', label: 'Ballen bestellen', hint: 'Bij de federatie, op factuur', href: '/bestellen', icon: 'bestellen', recht: 'geld', prive: true, zoek: ['bal', 'ballen', 'winkel', 'shop'] },
      { key: 'veldscherm', label: 'Veldscherm', hint: 'Het scorebord op een scherm langs het veld', href: '/club/veldscherm', icon: 'scherm', recht: 'schermen', zoek: ['scherm', 'scorebord'] },
      { key: 'kantine', label: 'Kantinescherm', hint: 'De wedstrijden van de dag op de tv in de kantine', href: '/kantine', icon: 'tv', recht: 'schermen', zoek: ['tv', 'kantine'] },
      { key: 'cast', label: 'Naar tv sturen', hint: 'Het scorebord naar een Chromecast sturen', href: '/cast', icon: 'tv', recht: 'schermen', zoek: ['chromecast', 'cast', 'tv'] },
      { key: 'pronostiek', label: 'Pronostiek', hint: 'Een voorspellingswedstrijd voor de supporters van de club', href: '/club/voorspel', icon: 'pronostiek', recht: 'nieuws', zoek: ['voorspellen', 'pool', 'supporters'] },
      { key: 'instagram', label: 'Weekend op Instagram', hint: 'Het weekendplan van de club als Instagram-story', href: '/club?tab=meer', icon: 'instagram', recht: 'nieuws', zoek: ['story', 'sociale media', 'weekendplan'] },
      { key: 'referendum', label: 'Speler van het jaar', hint: 'Het referendum: je spelers doorgeven en stemmen', href: '/club/referendum', icon: 'referendum', zoek: ['referendum', 'stemmen', 'namen', 'doorgeven'] },
    ],
  },
]

// Wie een ploeg leidt, komt voor zijn ploeg: opstelling, wie komt, spelers. De rest van de club (documenten, statistieken,
// Instagram …) staat niet in zijn menu. Meer functies = de lijstjes samen.
const VOOR_FUNCTIE: Record<string, string[]> = {
  coach: ['wedstrijden', 'wie-komt', 'ploegen', 'feedback', 'bladen'],
  trainer: ['wie-komt', 'ploegen', 'feedback', 'materiaal'],
  jeugdverantwoordelijke: ['wedstrijden', 'wie-komt', 'ploegen', 'feedback', 'bladen'],
}
const PLOEGFUNCTIES = new Set(Object.keys(VOOR_FUNCTIE))
/** Bij een coach zijn "Ploegen" zijn eigen spelers. */
const EIGEN_NAAM: Record<string, string> = { ploegen: 'Spelers' }

/**
 * Krijgt deze gebruiker het clubplatform, en met welke rechten? Null = nee: geen club, een gewoon lid
 * of speler, of federatie (die heeft haar eigen platform). Federatie gaat altijd voor.
 */
export function clubShellRechten(user: unknown): ClubRechten | null {
  return isFederationLevel(user) ? null : clubRechtenVan(user)
}

/** Welke clubrechten geven iemands rol en functies in zijn club? */
export function clubRechtenVan(user: unknown): ClubRechten | null {
  if (!user || userClubId(user) == null) return null
  const beheerder = hasRole(user, 'club-beheerder')
  const rechten = rechtenInMenu(user)
  const functies = clubFunctiesVan(user).filter((f) => PLOEGFUNCTIES.has(f) && clubHeeft(user, 'wedstrijden'))
  return beheerder || rechten.length || functies.length ? { beheerder, rechten, functies } : null
}

/** Hoe de gebruiker onderaan de zijbalk staat: zijn rol in de club, anders zijn functies. */
export function clubRolLabel(user: unknown): string {
  if (hasRole(user, 'club-beheerder')) return 'Clubbeheerder'
  if (hasRole(user, 'club-medewerker')) return 'Clubmedewerker'
  const namen: Record<string, string> = { jeugdverantwoordelijke: 'Jeugdverantwoordelijke', coach: 'Coach', trainer: 'Trainer' }
  const f = clubFunctiesVan(user)
    .filter((x) => PLOEGFUNCTIES.has(x))
    .map((x) => namen[x]!)
  return f.length ? f.join(' · ') : 'Club'
}

/** De titel boven het lijstje van een coach, trainer of jeugdverantwoordelijke. */
export const ploegTitel = (functies: string[]): string => (functies.includes('jeugdverantwoordelijke') ? 'Jeugdploegen' : 'Mijn ploeg')

const kaal = ({ recht: _r, beheerder: _b, prive: _p, ...i }: ClubNavItem): FedNavItem => i

/** De zijbalk voor deze rechten: wat de gebruiker niet mag, verdwijnt; lege groepen ook. */
export function clubNavVoor(r: ClubRechten): FedNavGroup[] {
  const bijFunctie = new Set(r.functies.flatMap((f) => VOOR_FUNCTIE[f] ?? []))
  if (!r.beheerder && !r.rechten.length) {
    const items = CLUB_NAV.flatMap((g) => g.items)
      .filter((i) => bijFunctie.has(i.key))
      .map((i) => ({ ...kaal(i), label: EIGEN_NAAM[i.key] ?? i.label }))
    return [{ key: 'ploeg', titel: ploegTitel(r.functies), items }]
  }
  return CLUB_NAV.map((g) => ({
    key: g.key,
    titel: g.titel,
    items: g.items.filter((i) => (!i.recht || r.rechten.includes(i.recht) || bijFunctie.has(i.key)) && (!i.beheerder || r.beheerder) && (!i.prive || !r.federatie)).map(kaal),
  })).filter((g) => g.items.length > 0)
}
