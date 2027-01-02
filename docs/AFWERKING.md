# Afwerking: zo zien knoppen, kaarten en iconen eruit

Kort lijstje, zodat elk nieuw scherm bij de rest past. De kleuren en maten staan in `:root` van
`src/app/(frontend)/styles.css`, de knoppen in `src/components/knoppen.css`.
`tests/unit/afwerking.unit.spec.ts` bewaakt de regels met een ⚙️.

## Knoppen

- Eén volle knop per scherm of kaart: de volgende stap. De rest is een grijs vlak.
- Gebruik een bestaande klas (`vk-knop`, `vk-knop vol`, `wb-btn` …). Geen nieuwe knopfamilie. ⚙️
- Rood enkel voor iets dat je niet zomaar terugdraait.
- Het woord zegt wat er gebeurt: "Zitting plannen", niet "Verder". Geen pijltje erachter. ⚙️
- Een knop wipt niet op en gloeit niet. Hij wordt een tint lichter, meer niet. ⚙️

## Vlakken

- Vlakke kleuren. Een verloop mag enkel waar het iets betekent: clubkleuren op een scorebord, gras,
  een medaille, of een uitloop onder een lijst. ⚙️
- Schaduw enkel onder wat echt zweeft: een menu of een venster (`--zweef-schaduw`).
- Drie hoeken: `--r-tag` (label), `--r-control` (knop, veld), `--r-card` (kaart). Rond is voor een
  logo, een foto of een teller.
- Geen gekleurd streepje voor een titel of langs een kaart. De kleur zit in het woord, het getal of
  het icoon.

## Tekst

- **Elke pagina leidt zichzelf.** Geen uitleg bovenaan. Is er een zin nodig om een scherm te begrijpen, dan is het scherm nog
  niet klaar: maak de knop, de volgorde of het label duidelijker. Een stuk tekst is hoogstens 110 tekens; enkel een
  waarschuwing, een termijn of iets juridisch staat er volledig. ⚙️ (`tests/unit/korte-teksten.unit.spec.ts`)
- Geen vulling. Een knop of label dat "in orde" zegt, hoort er niet: toon wat er te doen is.
- Kies uit wat past. Wat voor deze persoon of leeftijd niet kan, staat er niet bij. Een lijst van meer dan een scherm krijgt
  een zoekveld of klapt dicht.
- Ploegen van de eigen club staan er zonder de clubnaam (`eigenPloegen` in `src/lib/ploegen-verdelen.ts`).
- Gewone letters, geen KAPITALEN met uitgerekte spatie. ⚙️
- Titels zijn wit. Een kleur in de tekst betekent iets: in orde, let op, fout.

## De bal en het logo

- Er is maar één krachtbal: acht bolle schelpen, diepe naden, een ronde dop. Gebruik `<KrachtbalIcon kleur=… />` (of 🏐
  binnen `<Ic>`), nooit een voetbal, volleybal of zelfgetekende bol. Het model staat in `scripts/ballen/`.
- Het logo is `<Merk />`: krachtbal.live met de bal als punt. Naam en adres komen uit `src/lib/merk.ts`.

## Licht en donker

De gebruiker kiest zelf (accountmenu of menu "Meer"): donker, licht of automatisch. Donker is de gewone
stand. De keuze staat per toestel in `localStorage` (`src/lib/thema.ts`).

- Gebruik de tokens (`--txt`, `--panel`, `--line`, `--goed`, `--let-op`, `--fout`, `--accent` …). Die
  kloppen in beide thema's.
- Een eigen kleur schrijf je als `light-dark(licht, donker)`, nooit als losse hex voor tekst. ⚙️
- Tekst op een vol vlak: `--knop-txt` op `--accent`, wit op `--live`.
- Scorebord, affiche en wedstrijdkaart volgen het thema, maar de clubkleuren zijn in beide vol: geen fletse tint op
  wit. Wat erop staat (stand, uur, ster) krijgt in het licht een wit vlak, zodat het ook op een zwarte club leesbaar
  blijft. Een clubkleur als tekst of cijfer gaat via `clubkleurInThema` (`src/lib/club-colors.ts`).
- Altijd donker: kantine-tv, veldscherm, uitgebreid aantekenen, 3D en rad. Zo'n
  scherm krijgt de klas `donker` (of staat in de lijst bovenaan `styles.css`).

## Iconen

- `<Ic>📋</Ic>` tekent een lijnicoon in de kleur van de tekst (`src/components/Ic.tsx`), op elk
  toestel hetzelfde. Een icoon erbij: `scripts/iconen.json` en `scripts/maak-iconen.py`.
- Emoji blijven emoji waar mensen ze zelf kiezen (berichten, reacties), bij de fans (badges, rad,
  pronostiek, vieringen) en waar de kleur telt (gele kaart, gouden medaille).

## Bewegen

- Bewegen mag als antwoord op een tik, of omdat er nu iets gebeurt (live, doelpunt). Niets glanst of
  pulseert voor de sier.
- De versiering op de publieke site (lampjes, vuurwerk) is de uitzondering. In Mijn Krachtbal is er geen:
  `src/lib/platform-open.ts`.

De 3D-wereld en het rad hebben hun eigen, speelse stijl en vallen hier buiten.
