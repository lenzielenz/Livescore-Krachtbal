// De infopagina's van de federatie (/info). Puur: geen React, geen databank (zie paginas-server.ts).
// De standaardteksten zijn eigen woorden; de feiten en bedragen komen van krachtbal.be (december 2026).
// De federatie past ze aan op /beheer/paginas; dan geldt haar tekst.

export const PAGINA_ICONEN = ['info', 'fluitje', 'trainer', 'hart', 'jeugd', 'respect', 'euro', 'huis', 'beker', 'boek'] as const
export type PaginaIcoon = (typeof PAGINA_ICONEN)[number]
export type Pagina = { slug: string; titel: string; kort: string; icoon: PaginaIcoon; tekst: string; zichtbaar: boolean; aangepast: boolean; eigen: boolean }

type Standaard = Pick<Pagina, 'slug' | 'titel' | 'kort' | 'icoon' | 'tekst'>

export const STANDAARD: Standaard[] = [
  {
    slug: 'scheidsrechter-worden',
    titel: 'Word scheidsrechter',
    kort: 'Theorie, praktijk, stage, examen',
    icoon: 'fluitje',
    tekst: `Elk jaar start een nieuwe opleiding.

1. **Theorie**: de spelregels
2. **Praktijk**: op het veld
3. **Stage**: fluiten met begeleiding
4. **Examen**

[Test nu al je kennis](/krachtbal/quiz) · [Lees het reglement](/reglement)

Interesse? Mail [info@krachtbal.be](mailto:info@krachtbal.be).`,
  },
  {
    slug: 'trainer-worden',
    titel: 'Word trainer',
    kort: 'Initiator en Trainer C',
    icoon: 'trainer',
    tekst: `Je volgt de opleiding bij de Vlaamse Trainersschool.

- **Initiator** krachtbal
- **Trainer C** krachtbal

[Bekijk de opleidingen](https://www.sport.vlaanderen/vlaamse-trainersschool/zoek-de-opleiding-die-bij-je-past/keuzewijzer-vts/opleidingsstructuur-krachtbal/)`,
  },
  {
    slug: 'refspect',
    titel: '#REFspect',
    kort: 'Respect voor wie fluit',
    icoon: 'respect',
    tekst: `Zonder scheidsrechter geen wedstrijd.

- Zeg goeiedag en dankjewel.
- Enkel de kapitein spreekt de scheidsrechter aan.
- Naast het veld moedig je aan. Je fluit niet mee.
- Een jonge scheidsrechter leert nog. Geef hem tijd.`,
  },
  {
    slug: 'ethisch-sporten',
    titel: 'Ethisch sporten',
    kort: 'Veilig, eerlijk en gezond',
    icoon: 'hart',
    tekst: `Iedereen moet zich veilig voelen in zijn club.

**Is er iets gebeurd?** Praat met iemand die je vertrouwt in je club. Of bel **[1712](tel:1712)**: gratis, voor vragen over geweld en misbruik.
Is er nu gevaar? Bel **[112](tel:112)**.

## Meer lezen

- [Gedragscodes en info](https://www.eenlevenlangsporten.be/ethischsporten/)
- [Ethisch sporten](https://www.ethischsporten.be/)
- [Dopingvrij sporten](https://www.dopingvrij.vlaanderen/)
- [Gezond sporten](https://www.gezondsporten.be/)
- [Panathlon Vlaanderen](http://www.panathlonvlaanderen.be/)`,
  },
  {
    slug: 'jeugdsportfonds',
    titel: 'Jeugdsportfonds',
    kort: 'Steun voor een sterke jeugdwerking',
    icoon: 'jeugd',
    tekst: `Een club met jeugd dient een dossier in. De score bepaalt de subsidie van dat jaar.

| Score | Logo |
| --- | --- |
| Meer dan 75 % | Gouden kidsclub |
| 55 tot 75 % | Zilveren kidsclub |

## Waar wordt op gelet?

- **Aantallen**: jeugdspelers, jeugdploegen, trainers met een diploma
- **Competitie**: genoeg trainen, weinig forfaits, fair play
- **Organisatie**: een jeugdcoördinator, een plan voor de jeugd, bijscholing
- **Communicatie**: info voor ouders en spelers
- **Promotie**: scholen, minitornooien, gratis proeftrainingen`,
  },
  {
    slug: 'tarieven',
    titel: 'Tarieven',
    kort: 'Lidgeld, beker en boetes',
    icoon: 'euro',
    tekst: `## Lidgeld per jaar

| Wie | Bedrag |
| --- | --- |
| Club | € 50 |
| Senior | € 32 |
| Jeugd | € 18 |
| Niet-speler | € 18 |

## Beker, per ploeg

| Wie | Bedrag |
| --- | --- |
| Senioren | € 20 |
| Jeugd | € 10 |

## Forfait

| Reeks | Bedrag |
| --- | --- |
| 1ste nationale A en beloften | € 75 + kilometers van 1 auto |
| 2de nationale | € 50 |
| Andere reeksen en U12 tot U18 | € 40 |
| Beker senioren | € 75 |
| Beker jeugd | € 40 |

Bij elk volgend forfait komt er iets bij: € 10, € 20, € 30, € 40.

## Andere

| Wat | Bedrag |
| --- | --- |
| Beroep of cassatie | € 25 |
| Voorbehoud niet bekrachtigd | € 75 |
| Terrein of materiaal niet in orde | € 10 |
| Administratieve fout | € 10 |
| Geen identiteitskaart | € 5 |
| Geen ledenlijst, per speler | € 5 |`,
  },
  {
    slug: 'over-ons',
    titel: 'Over krachtbal',
    kort: 'Van Brugge, sinds 1964',
    icoon: 'huis',
    tekst: `Krachtbal ontstond in de streek van Brugge. Turnleraar **Etienne Schotte** bedacht het in 1964.

- **33** clubs
- **2.400** leden, van wie meer dan 1.000 jongeren
- Competitie vanaf U12, tornooien vanaf 6 jaar

Sinds 2017 hoort de federatie bij OKRA-SPORT+ vzw.

[Zo speel je krachtbal](/krachtbal) · [Vind een club](/clubs)`,
  },
]

export const STANDAARD_SLUGS = new Set(STANDAARD.map((p) => p.slug))

/** Een adres maken van een titel: "Ouders & jeugd" wordt "ouders-jeugd". */
export const slugVan = (t: string): string =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60)

type Rij = { slug: string; titel: string; kort?: string | null; icoon?: string | null; tekst: string; zichtbaar?: boolean | null }

/** De standaardpagina's met de aanpassingen van de federatie erover, en haar eigen pagina's erachter. */
export function voegSamen(rijen: Rij[]): Pagina[] {
  const uitDb = new Map(rijen.map((r) => [r.slug, r]))
  const maak = (r: Rij, eigen: boolean): Pagina => ({
    slug: r.slug,
    titel: r.titel,
    kort: r.kort ?? '',
    icoon: PAGINA_ICONEN.includes(r.icoon as PaginaIcoon) ? (r.icoon as PaginaIcoon) : 'info',
    tekst: r.tekst,
    zichtbaar: r.zichtbaar !== false,
    aangepast: true,
    eigen,
  })
  return [
    ...STANDAARD.map((s) => (uitDb.has(s.slug) ? maak(uitDb.get(s.slug)!, false) : { ...s, zichtbaar: true, aangepast: false, eigen: false })),
    ...rijen.filter((r) => !STANDAARD_SLUGS.has(r.slug)).map((r) => maak(r, true)),
  ]
}
