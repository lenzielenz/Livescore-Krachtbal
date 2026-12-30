// Het draaiboek van de demoruimte: de presentatie in hoofdstukken. Elke stap opent een scherm als
// een bepaalde rol (één tik: rol wisselen + doorgaan). Puur — de pagina vult de wedstrijd-id's in
// uit de klaargezette demowereld (lib/demoruimte/klaarzetten.ts → demoWedstrijden).

export type DemoIds = { hoofd: number | null; dames: number | null; live: number | null; afgelopen: number | null; afgelast: number | null; ingediend?: number | null }
export type DemoStap = { rol: string; href: string | null; tekst: string }
export type Hoofdstuk = { sleutel: string; icoon: string; titel: string; verhaal: string; stappen: DemoStap[] }

export function draaiboek(ids: DemoIds): Hoofdstuk[] {
  const m = (id: number | null, pad: (id: number) => string) => (id == null ? null : pad(id))
  return [
    {
      sleutel: 'overzicht',
      icoon: '🏛️',
      titel: 'De federatie ziet alles',
      verhaal: 'Eén dashboard met wat er vandaag te doen is: nieuwe leden, afgelastingen, blessures, boetes, verplaatsingen, bladen die nog niet ingediend zijn.',
      stappen: [
        { rol: 'federatie', href: '/federatie', tekst: 'Dashboard van de federatie' },
        { rol: 'federatie', href: '/federatie/statistieken', tekst: 'Statistieken: leden, competitie, blessures, per club' },
      ],
    },
    {
      sleutel: 'leden',
      icoon: '🪪',
      titel: 'Leden registreren',
      verhaal: 'De club voert een lid in en dient in; de federatie keurt goed. Daarna mag het lid spelen en krijgt het een eigen login. De federatie ziet per club wie goedgekeurd is, wie wacht en wie niet in orde is, en stuurt de club een herinnering.',
      stappen: [
        { rol: 'clubbeheer', href: '/club/leden', tekst: 'Ledenlijst van Sint-Michiels (✅ ⏳ ✎)' },
        { rol: 'federatie', href: '/beheer/leden', tekst: 'Federatie: leden per club — goedgekeurd, wachtend, niet in orde' },
        { rol: 'federatie', href: '/beheer/leden', tekst: 'Federatie: een club een herinnering sturen (bekijk eerst het voorbeeld)' },
        { rol: 'clubbeheer', href: '/meldingen', tekst: 'Club: de herinnering komt binnen in de meldingen' },
        { rol: 'ouder', href: '/profiel', tekst: 'De ouder van een U14-speler: dossier en medische kaart' },
      ],
    },
    {
      sleutel: 'wedstrijddag',
      icoon: '🏟️',
      titel: 'De wedstrijddag',
      verhaal:
        'Sint-Michiels – Baasrode. Baasrode stond in de file: de coach schoof de aftrap zelf 15 minuten op en iedereen kreeg een melding. De selectie van de heren staat; nu controleert de scheidsrechter elke speler en geeft hij vrij. Dan tekent de tafel aan.',
      stappen: [
        // De damesselectie maakt de clubbeheerder (de demo-coach traint de heren en mag die niet).
        { rol: 'clubbeheer', href: m(ids.dames, (id) => `/opstelling/${id}`) ?? '/club', tekst: 'Club: selectie, rugnummers en kapitein (dameswedstrijd van straks)' },
        { rol: 'scheidsrechter', href: m(ids.hoofd, (id) => `/scheidsrechter/${id}`), tekst: 'Scheidsrechter: spelers controleren, keuring, vrijgeven' },
        { rol: 'tafel', href: m(ids.hoofd, (id) => `/scorekeeper/${id}`), tekst: 'Tafel: aantekenen — doelpunt, scorer, wissel' },
        { rol: 'supporter', href: m(ids.hoofd, (id) => `/match/${id}`), tekst: 'Supporter: live meevolgen' },
      ],
    },
    {
      sleutel: 'robuust',
      icoon: '🔋',
      titel: 'Als het toestel uitvalt',
      verhaal: 'De U14 loopt live, aangetekend op de tablet van de tafel. De batterij is leeg: de scheidsrechter neemt meteen over. Lukt ook dat niet: het noodblad, en achteraf de uitslag van papier.',
      stappen: [
        { rol: 'scheidsrechter', href: m(ids.live, (id) => `/scorekeeper/${id}`), tekst: 'Overnemen op een ander toestel' },
        { rol: 'scheidsrechter', href: m(ids.live, (id) => `/api/matchsheet/${id}/pdf?nood=1`), tekst: 'Het noodblad (PDF) om op papier verder te gaan' },
        { rol: 'federatie', href: m(ids.live, (id) => `/match/${id}`), tekst: 'Federatie: eindstand van papier ingeven' },
      ],
    },
    {
      sleutel: 'aftekenen',
      icoon: '✍️',
      titel: 'Blessure, aftekenen en indienen',
      verhaal: 'Zandberg – Baasrode is gedaan. Jens Aerts verzwikte zijn enkel: dat staat op het blad, de verzekeringsaangifte is klaar en hij vindt de documenten op zijn profiel.',
      stappen: [
        { rol: 'scheidsrechter', href: m(ids.afgelopen, (id) => `/aftekenen/${id}`), tekst: 'Kapiteins en scheidsrechter tekenen af, dan indienen' },
        { rol: 'speler', href: m(ids.afgelopen, (id) => `/api/matchsheet/${id}/pdf`), tekst: 'Het wedstrijdblad als PDF, om te printen' },
        { rol: 'speler', href: '/profiel', tekst: 'De speler: aangifte en getuigschrift invullen en terugsturen' },
        { rol: 'federatie', href: '/ongevallen', tekst: 'Federatie: ongevallendossiers' },
      ],
    },
    {
      sleutel: 'klacht',
      icoon: '⚖️',
      titel: 'Wedstrijdbladen en klachten',
      verhaal:
        'Na de laatste handtekening gaat het blad vanzelf naar de federatie en beide clubs, en staat het altijd in de wedstrijdbladen met de PDF. Klopt er iets niet, dan dient een club een klacht in; de federatie heropent het blad (opnieuw ondertekenen) of wijst af. Baasrode klaagde al over een rugworp die als nekworp genoteerd staat.',
      stappen: [
        { rol: 'clubbeheer', href: '/wedstrijdbladen', tekst: 'Club: alle wedstrijdbladen van de club, met de PDF' },
        { rol: 'clubbeheer', href: m(ids.ingediend ?? null, (id) => `/aftekenen/${id}`), tekst: 'Club: klacht indienen over een ingediend blad' },
        { rol: 'federatie', href: '/beheer/klachten', tekst: 'Federatie: klachten — blad heropenen of afwijzen' },
        { rol: 'federatie', href: '/wedstrijdbladen', tekst: 'Federatie: alle wedstrijdbladen, met filter op klacht' },
      ],
    },
    {
      sleutel: 'afgelasting',
      icoon: '⛈️',
      titel: 'Afgelasting',
      verhaal: "Het terrein van Lebbeke staat onder water. De scheidsrechter gelastte af met een foto; de federatie plant een nieuwe datum en iedereen hoort het.",
      stappen: [{ rol: 'federatie', href: '/beheer/afgelastingen', tekst: 'Foto bekijken en een nieuwe datum plannen' }],
    },
    {
      sleutel: 'boetes',
      icoon: '💶',
      titel: 'Boetes en scheidsrechterskosten',
      verhaal: 'De federatie zet zelf de boetelijst op. Het systeem stelt voor (forfait, blad te laat, te late aftrap); pas wat de federatie oplegt, ziet de club. De club meldt een betaling of betwist.',
      stappen: [
        { rol: 'federatie', href: '/beheer/boetes', tekst: 'Voorstellen beoordelen en opleggen' },
        { rol: 'clubbeheer', href: '/club/boetes', tekst: 'Club: openstaande boetes en scheidsrechterskosten' },
      ],
    },
    {
      sleutel: 'kalender',
      icoon: '🗓️',
      titel: 'Inschrijving en kalender',
      verhaal: 'De clubs schrijven hun ploegen in voor volgend seizoen, met hun wensen: thuisuur, heren en dames gekoppeld, weekends dat hun terrein niet vrij is. De federatie maakt er één logische kalender van.',
      stappen: [
        { rol: 'clubbeheer', href: '/club/inschrijving', tekst: 'Club: ploegen inschrijven met voorkeuren' },
        { rol: 'federatie', href: '/beheer/inschrijvingen', tekst: 'Federatie: verwerken en het kalendervoorstel maken' },
        { rol: 'federatie', href: '/beheer/planner', tekst: 'Planner: wedstrijden verslepen, verplaatsingsaanvraag beslissen' },
      ],
    },
    {
      sleutel: 'seizoen',
      icoon: '📊',
      titel: 'Het seizoen van de club',
      verhaal: 'Op het einde van het seizoen heeft elke club haar eigen cijfers: per ploeg de plaats, punten, doelsaldo en vorm, de topscorers van de club en wie het meest speelde.',
      stappen: [{ rol: 'clubbeheer', href: '/club/seizoen', tekst: 'Seizoensstatistieken van Sint-Michiels' }],
    },
    {
      sleutel: 'referendum',
      icoon: '🏅',
      titel: 'Referendum: speler en speelster van het jaar',
      verhaal:
        'De federatie vraagt elke club vier namen. Pas als die er zijn, start ze het stemmen. Elke stemmer krijgt een persoonlijke link; de federatie ziet per speler of het bericht toekwam, geopend werd en of hij stemde, nooit op wie. Met "Referendum resetten" begin je opnieuw.',
      stappen: [
        { rol: 'clubbeheer', href: '/club/referendum', tekst: 'Club: vier namen doorgeven' },
        { rol: 'federatie', href: '/federatie/referendum', tekst: 'Federatie: het stemmen starten en volgen' },
        { rol: 'speler', href: '/referendum', tekst: 'De speler stemt: kiezen, nakijken, indienen' },
        { rol: 'federatie', href: '/federatie/referendum', tekst: 'Federatie: sluiten en bekendmaken' },
        { rol: 'publiek', href: '/erelijst', tekst: 'De winnaars in de erelijst' },
      ],
    },
    {
      sleutel: 'publiek',
      icoon: '📣',
      titel: 'Voor iedereen',
      verhaal: 'Wat het publiek ziet: live scores, rangschikkingen, wedstrijdpagina’s.',
      stappen: [
        { rol: 'publiek', href: '/live', tekst: 'Live-bord' },
        { rol: 'publiek', href: '/rangschikking', tekst: 'Rangschikking' },
      ],
    },
  ]
}
