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

- Gewone letters, geen KAPITALEN met uitgerekte spatie. ⚙️
- Titels zijn wit. Een kleur in de tekst betekent iets: in orde, let op, fout.

## Iconen

- `<Ic>📋</Ic>` tekent een lijnicoon in de kleur van de tekst (`src/components/Ic.tsx`), op elk
  toestel hetzelfde. Een icoon erbij: `scripts/iconen.json` en `scripts/maak-iconen.py`.
- Emoji blijven emoji waar mensen ze zelf kiezen (berichten, reacties), bij de fans (badges, rad,
  pronostiek, vieringen) en waar de kleur telt (gele kaart, gouden medaille).

## Bewegen

- Bewegen mag als antwoord op een tik, of omdat er nu iets gebeurt (live, doelpunt). Niets glanst of
  pulseert voor de sier.

De 3D-wereld en het rad hebben hun eigen, speelse stijl en vallen hier buiten.
