import { canTraining, hasRole, isFederationLevel, userClubId } from './access'
import { clubFunctiesVan } from './club-functies'
import type { FedNavGroup, FedNavItem } from './federatie-nav'

// De navigatie van het clubplatform: dezelfde zijbalk, topbalk en Ctrl+K als bij de federatie
// (components/fed-shell), maar met de luiken van een club. Eén bron van waarheid: wat in de zijbalk
// staat, wat het zoekpalet vindt en welke tellers er verschijnen. Puur, zodat het getest kan worden.
//
// Wie wat ziet volgt de rechten in de club (docs/FEDERATIEFLOW.md §2):
//   clubbeheerder   alles, ook coaches & trainers aanstellen
//   clubmedewerker  alles behalve de rollen en functies
//   coach, trainer, jeugdverantwoordelijke   enkel wat bij die functie hoort (VOOR_FUNCTIE), in één kort lijstje
// Een gewoon lid of een speler krijgt dit blok niet. Het hele menu, met de andere blokken: lib/platform-nav.ts.

export type ClubRechten = {
  /** Clubbeheerder: rollen en functies toekennen. */
  beheerder: boolean
  /** Clubstaf (beheerder of medewerker): leden, geld, inschrijving, schermen. */
  staf: boolean
  /** Coach, trainer of jeugdverantwoordelijke, of clubstaf (canTraining): feedback en materiaal. */
  training: boolean
  /** Geen clubstaf, wel coach, trainer of jeugdverantwoordelijke: dan enkel de menu's van die functies. */
  functies?: string[]
  /** De federatie die in haar eigen club meekijkt, zonder zelf in de staf te zitten. */
  federatie?: boolean
}

type ClubNavItem = FedNavItem & {
  /** Enkel voor de clubstaf (beheerder of medewerker). */
  staf?: boolean
  /** Enkel voor de clubbeheerder. */
  beheerder?: boolean
  /** Enkel wie het trainingsluik mag zien. */
  training?: boolean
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
      { key: 'wedstrijden', label: 'Komende wedstrijden', hint: 'Alle wedstrijden per speelweekend: opstelling zetten, aantekenen, coach claimen', href: '/club?tab=wedstrijden', icon: 'wedstrijden', zoek: ['opstelling', 'aantekenen', 'kalender', 'coach', 'speelweekend'], ook: ['/opstelling'] },
      { key: 'verplaatsen', label: 'Wedstrijd verplaatsen', hint: 'Een nieuw moment voorstellen en zien wat de federatie beslist', href: '/club/verplaatsen', icon: 'verplaatsen', staf: true, prive: true, zoek: ['verplaatsing', 'uitstellen', 'andere datum', 'zondag', 'aanvraag'] },
      { key: 'wie-komt', label: 'Wie komt?', hint: 'Per wedstrijd en training zien wie er is; trainingsuren, vervoer en taken', href: '/club/wie-komt', icon: 'aanwezigheid', zoek: ['aanwezig', 'afwezig', 'beschikbaar', 'selectie', 'opkomst', 'trainingsuren', 'carpool', 'vervoer', 'taken'] },
      { key: 'bladen', label: 'Wedstrijdbladen', hint: 'Elk blad van de club met de PDF; klacht indienen', href: '/wedstrijdbladen', icon: 'bladen', zoek: ['pdf', 'blad', 'uitslag', 'klacht'] },
      { key: 'inschrijving', label: 'Inschrijving seizoen', hint: 'Ploegen inschrijven voor het nieuwe seizoen, met voorkeuren voor de kalender', href: '/club/inschrijving', icon: 'inschrijvingen', staf: true, zoek: ['ploeg inschrijven', 'voorkeur', 'nieuw seizoen'] },
    ],
  },
  {
    key: 'leden',
    titel: 'Leden & ploegen',
    items: [
      { key: 'ploegen', label: 'Ploegen', hint: 'Spelers verdelen over de ploegen, coaches kiezen en de volgende opstelling', href: '/club/ploegen', icon: 'ploegen', zoek: ['ploeg', 'team', 'verdelen', 'coach', 'opstelling', 'mijn ploeg', 'ledenbestand'], ook: ['/club?tab=leden'] },
      { key: 'leden', label: 'Leden', hint: 'Wie mag spelen: registratie, medische keuring, ledenfiche en export', href: '/club/leden', icon: 'leden', staf: true, zoek: ['spelers', 'registratie', 'keuring', 'medisch', 'attest', 'ledenfiche', 'export', 'ouders'], ook: ['/lid'] },
      { key: 'verlengen', label: 'Wie blijft?', hint: 'Bestaande leden bevestigen met één tik; wie wil helpen', href: '/club/verlengen', icon: 'aanwezigheid', staf: true, prive: true, zoek: ['verlengen', 'herinschrijven', 'volgend seizoen', 'vrijwilliger', 'helper', 'inschrijving'] },
      { key: 'nieuwe-leden', label: 'Nieuwe speler', hint: 'Inschrijven, doktersattest en waar elke nieuwe speler zit; ook online aanvragen', href: '/club/nieuwe-leden', icon: 'lidToevoegen', staf: true, prive: true, zoek: ['inschrijven', 'aanvraag', 'lid worden', 'qr', 'nieuw lid', 'nieuwe leden', 'dokter', 'attest'] },
      { key: 'attesten', label: 'Medische attesten', hint: 'Ingevulde attesten scannen, blanco attesten bij het juiste lid voegen, blanco papier', href: '/club/attesten', icon: 'attest', staf: true, prive: true, zoek: ['dokter', 'keuring', 'medisch', 'qr', 'scan', 'blanco', 'opladen', 'stapel'], ook: ['/medische-kaart/opladen'] },
      { key: 'lid-toevoegen', label: 'Lijst invoeren', hint: 'Veel spelers in één keer toevoegen aan een ploeg', href: '/beheer/spelers', icon: 'import', staf: true, zoek: ['speler toevoegen', 'nieuw lid', 'aansluiten'] },
      { key: 'staf', label: 'Coaches & trainers', hint: 'Wie welke rol en functie heeft: beheerder, medewerker, coach, trainer, tafel', href: '/beheer/club-team', icon: 'staf', beheerder: true, zoek: ['coach', 'trainer', 'jeugdverantwoordelijke', 'medewerker', 'rollen', 'functies', 'tafel', 'aantekenaar', 'uitnodigen'] },
      { key: 'wissels', label: 'Clubwissel', hint: 'Een speler van een andere club laten overkomen, of vrijgeven', href: '/club/wissels', icon: 'clubwissel', staf: true, zoek: ['transfer', 'overstap', 'van club veranderen', 'vrijgeven', 'opzeggen'] },
      { key: 'uitleningen', label: 'Uitleningen jeugd', hint: 'Een jeugdspeler uitlenen aan of lenen van een andere club', href: '/club/uitleningen', icon: 'uitleningen', staf: true, zoek: ['uitlenen', 'lenen', 'jeugd'] },
      { key: 'tucht', label: 'Tucht', hint: 'Uitsluitingen en schorsingen van je spelers; verweer en beroep', href: '/tucht', icon: 'tucht', staf: true, prive: true, zoek: ['schorsing', 'uitsluiting', 'beroep', 'verweer'] },
      { key: 'blessures', label: 'Blessures & ongevallen', hint: 'Aangiften en getuigschriften voor de verzekering', href: '/ongevallen', icon: 'ongevallen', staf: true, zoek: ['blessure', 'ongeval', 'getuigschrift', 'verzekering'] },
      { key: 'feedback', label: 'Feedback', hint: 'Een compliment of tip voor één speler; enkel hij en zijn ouders zien het', href: '/club/feedback', icon: 'bladen', training: true, zoek: ['tip', 'compliment', 'werkpunt', 'evaluatie'] },
    ],
  },
  {
    key: 'geld',
    titel: 'Geld',
    items: [
      { key: 'geld', label: 'Wat open staat', hint: 'Te betalen facturen en open boetes in één oogopslag', href: '/club?tab=geld', icon: 'geld', staf: true, zoek: ['betalen', 'open', 'saldo'] },
      { key: 'lidgeld', label: 'Lidgeld', hint: 'Wie betaalde, wie nog niet; tarieven en schijven', href: '/club/lidgeld', icon: 'boetes', staf: true, prive: true, zoek: ['betaling', 'tarief', 'schijven', 'bankafschrift', 'cash'] },
      { key: 'facturen', label: 'Facturen', hint: 'Facturen van de federatie: betaal-QR, mededeling, PDF en e-factuur', href: '/club/facturen', icon: 'facturen', staf: true, zoek: ['factuur', 'betaling', 'qr', 'mededeling', 'aansluiting', 'peppol'] },
      { key: 'boetes', label: 'Boetes & SR-kosten', hint: 'Opgelegde boetes en scheidsrechterskosten: betalen of betwisten', href: '/club/boetes', icon: 'boetes', staf: true, zoek: ['boete', 'scheidsrechterskosten', 'betwisten', 'forfait'] },
    ],
  },
  {
    key: 'club',
    titel: 'Club & supporters',
    items: [
      { key: 'agenda', label: 'Agenda', hint: 'Instaptornooien, opleidingen en activiteiten; je ploegen inschrijven', href: '/agenda', icon: 'kalender', zoek: ['tornooi', 'instap', 'opleiding', 'activiteit', 'inschrijven', 'evenement'] },
      { key: 'nieuws', label: 'Nieuws schrijven', hint: 'Berichten van je club op de nieuwspagina, met foto', href: '/redactie', icon: 'nieuws', staf: true, prive: true, zoek: ['artikel', 'bericht', 'foto', 'publiceren'] },
      { key: 'nieuwsbrief', label: 'Nieuwsbrief', hint: 'Opmaken en versturen naar wie hem wil', href: '/redactie/nieuwsbrief', icon: 'nieuwsbrief', staf: true, prive: true, zoek: ['mail', 'mailing', 'abonnees', 'versturen'] },
      { key: 'algemene-vergadering', label: 'Algemene vergadering', hint: 'De stem van je club: komen, volmacht geven en stemmen', href: '/algemene-vergadering', icon: 'stemmen', staf: true, prive: true, zoek: ['stemmen', 'volmacht', 'av', 'statuten', 'besluit'] },
      { key: 'vergaderingen', label: 'Vergaderingen', hint: 'Agenda, verslag en taken van het bestuur', href: '/vergaderingen', icon: 'vergadering', staf: true, prive: true, zoek: ['verslag', 'agenda', 'bestuur', 'notulen', 'taken'] },
      { key: 'documenten', label: 'Documenten', hint: 'Bestanden van de club en van de federatie', href: '/documenten', icon: 'documenten', zoek: ['verslag', 'formulier', 'pdf', 'opladen', 'bestand'] },
      { key: 'seizoen', label: 'Seizoensstatistieken', hint: 'Hoe de ploegen van de club het dit seizoen doen', href: '/club/seizoen', icon: 'statistieken', zoek: ['statistieken', 'cijfers', 'stand'] },
      { key: 'materiaal', label: 'Materiaal', hint: 'Ballen, truitjes en meer: wat er is en wie wat meekreeg', href: '/club/materiaal', icon: 'ploegen', training: true, zoek: ['ballen', 'truitjes', 'uitrusting', 'uitlenen', 'inventaris'] },
      { key: 'bestellen', label: 'Ballen bestellen', hint: 'Bij de federatie, op factuur', href: '/bestellen', icon: 'bestellen', staf: true, prive: true, zoek: ['bal', 'ballen', 'winkel', 'shop'] },
      { key: 'veldscherm', label: 'Veldscherm', hint: 'Het scorebord op een scherm langs het veld', href: '/club/veldscherm', icon: 'scherm', staf: true, zoek: ['scherm', 'scorebord'] },
      { key: 'kantine', label: 'Kantinescherm', hint: 'De wedstrijden van de dag op de tv in de kantine', href: '/kantine', icon: 'tv', staf: true, zoek: ['tv', 'kantine'] },
      { key: 'cast', label: 'Naar tv sturen', hint: 'Het scorebord naar een Chromecast sturen', href: '/cast', icon: 'tv', staf: true, zoek: ['chromecast', 'cast', 'tv'] },
      { key: 'pronostiek', label: 'Pronostiek', hint: 'Een voorspellingswedstrijd voor de supporters van de club', href: '/club/voorspel', icon: 'pronostiek', staf: true, zoek: ['voorspellen', 'pool', 'supporters'] },
      { key: 'instagram', label: 'Weekend op Instagram', hint: 'Het weekendplan van de club als Instagram-story', href: '/club?tab=meer', icon: 'instagram', zoek: ['story', 'sociale media', 'weekendplan'] },
      { key: 'referendum', label: 'Speler van het jaar', hint: 'Het referendum: stemmen en uitslag', href: '/referendum', icon: 'referendum', zoek: ['referendum', 'stemmen'] },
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
  const staf = beheerder || hasRole(user, 'club-medewerker')
  const functies = clubFunctiesVan(user).filter((f) => PLOEGFUNCTIES.has(f))
  if (!staf && !functies.length) return null
  return { beheerder, staf, training: canTraining(user), ...(staf ? {} : { functies }) }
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

/** De zijbalk voor deze rechten: wat de gebruiker niet mag, verdwijnt; lege groepen ook. */
export function clubNavVoor(r: ClubRechten): FedNavGroup[] {
  if (r.functies) {
    const mag = new Set(r.functies.flatMap((f) => VOOR_FUNCTIE[f] ?? []))
    const items = CLUB_NAV.flatMap((g) => g.items)
      .filter((i) => mag.has(i.key) && (!i.training || r.training))
      .map(({ staf: _s, beheerder: _b, training: _t, prive: _p, ...i }) => ({ ...i, label: EIGEN_NAAM[i.key] ?? i.label }))
    return [{ key: 'ploeg', titel: ploegTitel(r.functies), items }]
  }
  return CLUB_NAV.map((g) => ({
    key: g.key,
    titel: g.titel,
    items: g.items
      .filter((i) => (!i.staf || r.staf) && (!i.beheerder || r.beheerder) && (!i.training || r.training) && (!i.prive || !r.federatie))
      .map(({ staf: _s, beheerder: _b, training: _t, prive: _p, ...item }) => item),
  })).filter((g) => g.items.length > 0)
}
