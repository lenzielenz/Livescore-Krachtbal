// De navigatie van het federatieplatform (zijbalk + zoekpalet). Eén bron van waarheid voor álle
// federatietools: wat er in de zijbalk staat, wat Ctrl+K vindt en waar de tellers (open taken)
// terechtkomen. Puur — geen React, geen DB — zodat de indeling getest kan worden. De iconen zijn
// namen; de component koppelt ze aan lucide (components/fed-shell/FedIcon.tsx).
//
// Indeling volgt de werkwijze van de federatie, niet de techniek: eerst wat vandaag aandacht vraagt,
// dan het seizoen opbouwen, de wedstrijddag volgen, tucht en geld, mensen, en tot slot de uitslagen.

export type FedIcon =
  | 'dashboard'
  | 'bord'
  | 'berichten'
  | 'kalender'
  | 'inschrijvingen'
  | 'planner'
  | 'verplaatsen'
  | 'weekend'
  | 'afgelast'
  | 'import'
  | 'bladen'
  | 'scheidsrechters'
  | 'aantekenaars'
  | 'ongevallen'
  | 'klachten'
  | 'boetes'
  | 'knipjes'
  | 'clubs'
  | 'leden'
  | 'statistieken'
  | 'referendum'
  | 'reglement'
  | 'beker'
  | 'live'
  | 'accounts'
  | 'rechten'
  | 'admin'
  // Het clubplatform (lib/club-nav.ts) gebruikt dezelfde zijbalk, met deze extra iconen.
  | 'wedstrijden'
  | 'lidToevoegen'
  | 'attest'
  | 'ploegen'
  | 'staf'
  | 'uitleningen'
  | 'training'
  | 'aanwezigheid'
  | 'oefeningen'
  | 'progressie'
  | 'geld'
  | 'facturen'
  | 'scherm'
  | 'tv'
  | 'pronostiek'
  | 'instagram'
  // Voor iedereen en voor de scheidsrechter (lib/platform-nav.ts).
  | 'start'
  | 'profiel'
  | 'fluiten'
  | 'qr'
  // Info en communicatie van de federatie.
  | 'info'
  | 'vergadering'
  | 'documenten'
  | 'nieuws'
  | 'nieuwsbrief'
  | 'bestellen'
  // Seizoen, clubwissel, tucht, opleiding en stemmen.
  | 'seizoen'
  | 'ledenbestand'
  | 'clubwissel'
  | 'tucht'
  | 'opleiding'
  | 'stemmen'

export type FedNavItem = {
  /** Stabiele sleutel (ook voor testen en voor het onthouden van ingeklapte groepen). */
  key: string
  label: string
  /** Eén zin in gewone taal: tooltip in de zijbalk en ondertitel in het zoekpalet. */
  hint: string
  href: string
  icon: FedIcon
  /** Enkel voor admins (de federatie zelf ziet dit item niet). */
  adminOnly?: boolean
  /** Extra zoektermen voor het palet ("kaart" vindt Ledenkeuring). */
  zoek?: string[]
  /** Extra paden die dit item als actief markeren (een detailpagina van hetzelfde luik). */
  ook?: string[]
}

export type FedNavGroup = {
  key: string
  titel: string
  items: FedNavItem[]
  /** Het blok waar deze groep in staat (lib/platform-nav.ts); de eerste groep draagt de bloktitel. */
  blok?: { key: string; titel: string; eerste: boolean }
}

export const FED_NAV: FedNavGroup[] = [
  {
    key: 'fed-overzicht',
    titel: 'Overzicht',
    items: [
      { key: 'dashboard', label: 'Overzicht federatie', hint: 'Wat vandaag aandacht vraagt', href: '/federatie', icon: 'dashboard', zoek: ['start', 'dashboard'] },
      { key: 'aanvragen', label: 'Aanvragen & taken', hint: 'Alles wat binnenkomt op één bord: oppakken, doorgeven, afhandelen', href: '/federatie/aanvragen', icon: 'bord', zoek: ['bord', 'kanban', 'taken', 'dossiers', 'opvolgen', 'doorgeven', 'toewijzen'] },
    ],
  },
  {
    key: 'competitie',
    titel: 'Competitie',
    items: [
      { key: 'kalender', label: 'Kalender opmaken', hint: 'Per reeks heen en terug, met vrije weekends', href: '/beheer/kalender', icon: 'kalender', zoek: ['reeks', 'speelkalender'] },
      { key: 'inschrijvingen', label: 'Inschrijvingen', hint: 'Ronde openen, inschrijvingen van de clubs verwerken, seizoenskalender maken', href: '/beheer/inschrijvingen', icon: 'inschrijvingen', zoek: ['seizoenskalender', 'voorkeuren'] },
      { key: 'planner', label: 'Planner', hint: 'Wedstrijden per weekend verslepen; verplaatsingsaanvragen beslissen', href: '/beheer/planner', icon: 'planner', zoek: ['slepen', 'verplaatsingsaanvraag', 'botsing'] },
      { key: 'wedstrijden', label: 'Wedstrijden', hint: 'Datum en uur aanpassen; opstellingen, bladen en live wedstrijden opvolgen', href: '/beheer/wedstrijden', icon: 'verplaatsen', zoek: ['verplaatsen', 'uur', 'datum', 'live', 'afsluiten'] },
      { key: 'weekend', label: 'Speelweekend verplaatsen', hint: 'Een uitgesteld weekend in één keer naar een ander weekend', href: '/beheer/weekend', icon: 'weekend', zoek: ['uitgesteld', 'week 43'] },
      { key: 'afgelastingen', label: 'Afgelastingen', hint: "Door de scheidsrechter afgelast, met foto's; nieuwe datum plannen", href: '/beheer/afgelastingen', icon: 'afgelast', zoek: ['weer', 'foto'] },
      { key: 'planning', label: 'Planning importeren', hint: 'Kalender of reeksindeling uit een bestand', href: '/beheer/planning', icon: 'import', zoek: ['csv', 'excel', 'bestand', 'seizoensplanning'] },
      { key: 'uitslagen-import', label: 'Uitslagen & opkuis', hint: 'Uitslagen en loting van krachtbal.be, dubbele clubs en ploegen', href: '/beheer/import', icon: 'ledenbestand', zoek: ['krachtbal.be', 'uitslagen', 'beker', 'loting', 'dubbel', 'samenvoegen', 'opkuisen'] },
    ],
  },
  {
    key: 'wedstrijddag',
    titel: 'Wedstrijddag',
    items: [
      { key: 'bladen', label: 'Wedstrijdbladen', hint: 'Elk ingediend blad met de PDF; zoeken op ploeg, reeks en status', href: '/wedstrijdbladen', icon: 'bladen', zoek: ['pdf', 'blad', 'uitslag'] },
      { key: 'scheidsrechters', label: 'Scheidsrechters', hint: 'Verdelen per speelweekend, zien wie kan, en de afspraken per scheidsrechter', href: '/beheer/scheidsrechters', icon: 'scheidsrechters', zoek: ['toewijzen', 'verdelen', 'fluiten', 'beschikbaar', 'fiets', 'vervoer'] },
      { key: 'opleiding', label: 'Opleiding & brevet', hint: 'Kandidaten van theorie tot brevet, evaluaties, en clubs zonder scheidsrechter', href: '/beheer/opleiding', icon: 'opleiding', zoek: ['examen', 'stage', 'brevet', 'kandidaat', 'evaluatie', 'stagiair', 'scheidsrechter worden'] },
      { key: 'aantekenaars', label: 'Aantekenaars', hint: 'Wie de wedstrijden aan de tafel mag aantekenen', href: '/beheer/aantekenaars', icon: 'aantekenaars', zoek: ['tafel', 'score'] },
      { key: 'ongevallen', label: 'Blessures & ongevallen', hint: 'Aangiften en getuigschriften van spelers behandelen', href: '/ongevallen', icon: 'ongevallen', zoek: ['blessure', 'ongeval', 'getuigschrift', 'verzekering'] },
    ],
  },
  {
    key: 'tucht',
    titel: 'Tucht & geld',
    items: [
      { key: 'tuchtzaken', label: 'Tuchtzaken', hint: 'Uitnodigen, horen, beslissen en beroep; een schorsing blokkeert vanzelf', href: '/beheer/tucht', icon: 'tucht', zoek: ['schorsing', 'uitsluiting', 'beroep', 'zitting', 'sanctie', 'cassatie'] },
      { key: 'klachten', label: 'Klachten', hint: 'Klachten van clubs over een blad: heropenen of afwijzen', href: '/beheer/klachten', icon: 'klachten', zoek: ['protest'] },
      { key: 'facturen', label: 'Facturen & betalingen', hint: 'Facturen aan de clubs opmaken en versturen; bankafschrift inlezen; wat open staat', href: '/beheer/facturen', icon: 'boetes', zoek: ['factuur', 'betaling', 'lidgeld', 'aansluiting', 'bank', 'mededeling', 'ogm', 'boekhouding', 'twizzit'] },
      { key: 'boetes', label: 'Boetes', hint: 'Voorstellen beoordelen, opleggen en betalingen bevestigen', href: '/beheer/boetes', icon: 'boetes', zoek: ['forfait', 'betaling', 'sanctie'] },
      { key: 'knipjes', label: 'Knipjes', hint: 'Sancties en schorsingen', href: '/knipjes', icon: 'knipjes', zoek: ['schorsing', 'sanctie'] },
    ],
  },
  {
    key: 'mensen',
    titel: 'Clubs & leden',
    items: [
      { key: 'clubs', label: 'Clubs & logins', hint: 'Club aanmaken, clubbeheerder uitnodigen', href: '/beheer/clubs', icon: 'clubs', zoek: ['uitnodigen', 'beheerder'] },
      { key: 'rechten', label: 'Rechten', hint: 'Wat elke club mag en wie ze beheert; losse functies voor één persoon', href: '/beheer/rechten', icon: 'rechten', zoek: ['rollen', 'functies', 'functies toekennen', 'beheerder', 'club', 'toegang'] },
      { key: 'ledenbestand', label: 'Ledenbestand inlezen', hint: 'Alle leden in één keer uit Excel of csv', href: '/beheer/ledenbestand', icon: 'ledenbestand', zoek: ['excel', 'csv', 'import', 'leden', 'bestand', 'opladen'] },
      { key: 'attesten', label: 'Medische attesten', hint: 'Attesten opladen, nakijken en aan een lid toekennen', href: '/beheer/attesten', icon: 'attest', zoek: ['medische kaart', 'attest', 'medisch', 'keuring', 'blanco', 'arts', 'dokter', 'opladen', 'toekennen', 'scan'], ook: ['/medische-kaart/opladen'] },
      { key: 'verzekerden', label: 'Verzekerden', hint: 'Wie per seizoen aangesloten en verzekerd is; lijst voor de verzekeraar', href: '/beheer/verzekerden', icon: 'leden', zoek: ['verzekering', 'verzekeraar', 'aansluiting', 'lidmaatschap', 'ethias', 'arena'] },
      { key: 'leden', label: 'Ledenkeuring', hint: 'Aanvragen van clubs goedkeuren of afkeuren; medische kaarten', href: '/beheer/leden', icon: 'leden', zoek: ['keuring', 'spelers', 'registratie', 'kaart', 'herinnering'] },
    ],
  },
  {
    key: 'communicatie',
    titel: 'Info & communicatie',
    items: [
      { key: 'nieuws', label: 'Nieuws schrijven', hint: 'Berichten op de nieuwspagina, met foto', href: '/redactie', icon: 'nieuws', zoek: ['artikel', 'bericht', 'foto', 'publiceren'] },
      { key: 'nieuwsbrief', label: 'Nieuwsbrief', hint: 'Opmaken en versturen; wie hem krijgt', href: '/redactie/nieuwsbrief', icon: 'nieuwsbrief', zoek: ['mail', 'mailing', 'abonnees', 'versturen'] },
      { key: 'agenda', label: 'Agenda', hint: 'Instaptornooien, opleidingen en activiteiten, met inschrijvingen', href: '/agenda', icon: 'kalender', zoek: ['tornooi', 'instap', 'opleiding', 'activiteit', 'inschrijven', 'evenement'] },
      { key: 'bestellingen', label: 'Bestellingen', hint: 'Bestelde ballen afwerken; prijzen en voorraad', href: '/beheer/bestellingen', icon: 'bestellen', zoek: ['bal', 'ballen', 'winkel', 'shop', 'prijs', 'voorraad'] },
      { key: 'vergaderingen', label: 'Vergaderingen', hint: 'Agenda, aanwezigen, verslag en taken per comité', href: '/vergaderingen', icon: 'vergadering', zoek: ['verslag', 'agenda', 'comité', 'notulen', 'taken'] },
      { key: 'algemene-vergadering', label: 'Algemene vergadering', hint: 'Oproepen, volmachten, stemmen op de gsm en het register van de besluiten', href: '/algemene-vergadering', icon: 'stemmen', zoek: ['stemmen', 'stemming', 'volmacht', 'mandaat', 'quorum', 'av', 'statuten', 'verkiezing', 'besluit'] },
      { key: 'documenten', label: 'Documenten', hint: 'Verslagen, formulieren, reglementen en folders', href: '/documenten', icon: 'documenten', zoek: ['verslag', 'formulier', 'pdf', 'opladen', 'bestand', 'krachtbal.be'] },
      { key: 'comites', label: 'Comités', hint: 'Wie zit waar in: bestuur, sportcomité, scheidsrechterscomités', href: '/beheer/comites', icon: 'accounts', zoek: ['bestuur', 'leden', 'commissie', 'contact'] },
      { key: 'paginas', label: "Infopagina's", hint: 'Opleidingen, tarieven, ethisch sporten: de teksten op de site', href: '/beheer/paginas', icon: 'info', zoek: ['tekst', 'site', 'tarieven', 'opleiding', 'uitleg'] },
    ],
  },
  {
    key: 'seizoen',
    titel: 'Seizoen',
    items: [
      { key: 'seizoen', label: 'Seizoen afsluiten', hint: 'Kampioenen, stijgers en dalers; het nieuwe seizoen starten', href: '/beheer/seizoen', icon: 'seizoen', zoek: ['kampioen', 'stijger', 'daler', 'testwedstrijd', 'eindstand', 'nieuw seizoen'] },
      { key: 'statistieken', label: 'Statistieken', hint: 'Leden, jeugd, forfaits en scheidsrechters, per club', href: '/federatie/statistieken', icon: 'statistieken', zoek: ['cijfers', 'rapport'] },
      { key: 'referendum', label: 'Speler van het jaar', hint: 'Namen vragen aan de clubs, de stemmen volgen per speler, uitslag bekendmaken', href: '/federatie/referendum', icon: 'referendum', zoek: ['referendum', 'stemmen', 'erelijst', 'rha', 'rda'] },
      { key: 'reglement', label: 'Reglement & regels', hint: 'Versies, verslagen, vastspelen en eindrondes', href: '/federatie/reglement', icon: 'reglement', zoek: ['regels', 'eindronde', 'versie'] },
      { key: 'bekerfinale', label: 'Bekerfinale', hint: 'Finaledag voorbereiden', href: '/bekerfinale', icon: 'beker', zoek: ['beker', 'finale'] },
    ],
  },
  {
    key: 'systeem',
    titel: 'Systeem',
    items: [
      { key: 'accounts', label: 'Accounts', hint: 'Gebruikersaccounts beheren', href: '/beheer/accounts', icon: 'accounts', adminOnly: true, zoek: ['gebruikers', 'wachtwoord'] },
      { key: 'export', label: 'Alles downloaden', hint: 'Alle gegevens van de federatie als Excel-bestanden', href: '/beheer/export', icon: 'import', zoek: ['export', 'back-up', 'csv', 'excel', 'zip', 'gegevens'] },
      { key: 'admin', label: 'Beheerpaneel', hint: 'Het volledige databeheer (admin)', href: '/admin', icon: 'admin', adminOnly: true, zoek: ['payload', 'database'] },
    ],
  },
]

/** De zijbalk voor deze gebruiker: admin-items enkel voor admins, demo-verborgen luiken weg, lege groepen weg. */
export function navVoor({ isAdmin }: { isAdmin: boolean }): FedNavGroup[] {
  return FED_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (isAdmin || !i.adminOnly)),
  })).filter((g) => g.items.length > 0)
}

const zonderQuery = (href: string) => href.split(/[?#]/)[0]
const queryVan = (href: string): URLSearchParams | null => {
  const q = href.split('#')[0]!.split('?')[1]
  return q ? new URLSearchParams(q) : null
}

/** Welk item hoort bij dit pad? Het langste passende pad wint, zodat /federatie (dashboard) niet
 *  oplicht op /federatie/reglement. Geen match → null (bv. een pagina die niet in het menu staat).
 *  `zoek` is de querystring van de pagina: een item met een eigen ?tab= (zoals /club?tab=geld) past
 *  enkel als die parameters er staan, en wint dan van hetzelfde pad zonder (/club). */
export function actiefItem(groepen: FedNavGroup[], pad: string, zoek = ''): FedNavItem | null {
  const huidig = new URLSearchParams(zoek)
  let beste: FedNavItem | null = null
  let besteLengte = -1
  for (const g of groepen) {
    for (const i of g.items) {
      for (const kandidaat of [i.href, ...(i.ook ?? [])]) {
        const p = zonderQuery(kandidaat)
        const q = queryVan(kandidaat)
        const raak = (pad === p || pad.startsWith(`${p}/`)) && (!q || [...q].every(([k, v]) => huidig.get(k) === v))
        const lengte = p.length + (q ? 0.5 : 0)
        if (raak && lengte > besteLengte) {
          beste = i
          besteLengte = lengte
        }
      }
    }
  }
  return beste
}

/** De groep waar dit item in staat (voor de kruimel: "Competitie › Planner"). */
export function groepVan(groepen: FedNavGroup[], item: FedNavItem | null): FedNavGroup | null {
  if (!item) return null
  return groepen.find((g) => g.items.some((i) => i.key === item.key)) ?? null
}

/** Tellers per menu-item uit de open taken: de taak-href (zonder ?filter of #anker) bepaalt het item. */
export function tellersPerItem(groepen: { items: { key: string; href: string }[] }[], taken: { href: string; aantal: number }[]): Record<string, number> {
  const perPad = new Map<string, number>()
  for (const t of taken) {
    if (t.aantal <= 0) continue
    const p = zonderQuery(t.href)
    perPad.set(p, (perPad.get(p) ?? 0) + t.aantal)
  }
  const uit: Record<string, number> = {}
  for (const g of groepen) {
    for (const i of g.items) {
      const n = perPad.get(zonderQuery(i.href))
      if (n) uit[i.key] = n
    }
  }
  return uit
}

const plat = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/** Zoekpalet (Ctrl+K): items waarvan label, uitleg, groep of zoektermen alle getypte woorden bevatten.
 *  Labels die met de zoekterm beginnen staan bovenaan. Lege zoekterm → alles, in menuvolgorde. */
export function zoekItems(groepen: FedNavGroup[], zoekterm: string): { item: FedNavItem; groep: FedNavGroup }[] {
  const woorden = plat(zoekterm).split(/\s+/).filter(Boolean)
  const alle = groepen.flatMap((groep) => groep.items.map((item) => ({ item, groep })))
  if (woorden.length === 0) return alle
  const raak = alle.filter(({ item, groep }) => {
    const hooi = plat([item.label, item.hint, groep.titel, ...(item.zoek ?? [])].join(' '))
    return woorden.every((w) => hooi.includes(w))
  })
  const begint = (x: { item: FedNavItem }) => (plat(x.item.label).startsWith(woorden[0]) ? 0 : 1)
  return raak.map((x, n) => ({ x, n })).sort((a, b) => begint(a.x) - begint(b.x) || a.n - b.n).map(({ x }) => x)
}
