# Uitslagen overnemen van krachtbal.be

De federatie publiceert tijdens het seizoen alle uitslagen op haar eigen site
(`krachtbal.be/kalender.php`). Dit is de weg om die automatisch op ons platform te krijgen, zonder
dat iemand cijfers overtypt.

## Hoe het werkt

1. **De server haalt de volledige seizoenskalender op, week per week.** `kalender.php` toont
   standaard enkel de huidige speelweek; wie alleen die leest, mist alles wat de federatie achteraf
   verandert (een forfait na een gespeelde wedstrijd, een verbeterde score, een uitstel). Een
   andere week kies je met `filter_kalender.php?kal_datum=N`, dat de keuze in de PHP-sessie zet —
   daarom één sessiecookie en de weken na elkaar, tot de eerste week die volledig na vandaag valt
   (`src/lib/federatie-seizoen.ts`, ±20 s voor een half seizoen).
   **De server haalt de pagina op.** Niet de browser: die mag krachtbal.be niet uitlezen (CORS), en
   zo hoeft niemand eerst een bestand te downloaden. Enkel adressen op `krachtbal.be` worden
   aanvaard — het endpoint is geen open proxy (`src/lib/federatie-fetch.ts`).
2. **De pagina wordt gelezen.** Twee leeswijzen na elkaar: de strikte kolomvolgorde van de
   officiële export (`results-import.ts`, bestond al) en een herkennende lezing die per tabelrij de
   score zoekt — twee losse getallen naast elkaar, of één cel als "12 - 8" — met de twee namen
   ervóór als thuis en bezoeker (`federatie-uitslagen.ts`). Die tweede lezing overleeft een
   layoutwijziging die vaste kolomnummers zou breken.
3. **De uitslagen worden op onze kalender toegepast** (`uitslagen-toepassen.ts`), met de regels
   hieronder.

## De regels bij het toepassen

| Situatie | Wat er gebeurt |
| --- | --- |
| Wedstrijd staat bij ons zonder eigen registratie | Eindstand wordt overgenomen, status op *afgelopen* |
| **Manueel ingegeven**: worpen, een ingediend wedstrijdblad, een gemeld forfait, of een score die met de hand (niet via de import) werd ingetikt | **Onaangeroerd** — de opbouw van de wedstrijd blijft bewaard. In het rapport, met "bij ons x–y" als de uitslag van die van de federatie verschilt |
| Eerder geïmporteerde uitslag, en de federatie verbetert die later (ook: maakt er een forfait van) | De federatie wint, het verschil wordt gemeld |
| De federatie toont de wedstrijd als **uitgesteld** ("Uitg.") en bij ons staat een geïmporteerde uitslag (of een lege 0–0) | Terug naar *gepland*, score leeg — een forfait vervalt bij uitstel (RCVK item 34) |
| Zelfde stand als wat er al staat | Niets — telt als "al gelijk" |
| Ploeg of wedstrijd niet gevonden | Gemeld, **geen** nieuwe ploeg of wedstrijd aangemaakt |

Die eerste twee regels zijn de belangrijkste. De geïmporteerde eindstand wordt in de match-state
**opgeteld** bij de score uit de worpen — een import over een zelf aangetekende wedstrijd zou de
stand dus verdubbelen. Vandaar dat zulke wedstrijden overgeslagen worden in plaats van bijgewerkt.
Het wedstrijdblad gaat trouwens sowieso vóór een webpagina: dat is het officiële document.

Er worden bewust **geen nieuwe wedstrijden of ploegen** aangemaakt. Het speelplan importeer je één
keer per seizoen (reeksindeling + kalender); deze sync vult daar enkel de uitslagen in. Zo levert
een tikfout in een ploegnaam een melding op in plaats van een spookploeg.

Een wedstrijd die bij de federatie meer dan een week verschoven is, koppelt aan de dichtstbijzijnde
**vroegere** wedstrijd van hetzelfde paar (een wedstrijd schuift op, niet vooruit). De uitslagen
worden chronologisch toegepast, zodat in reeksen waar ploegen elkaar drie keer treffen elke
uitslag bij de juiste wedstrijd belandt.

## Met de hand

Analyse → **Uitslagen importeren** → *Uitslagen ophalen bij de federatie*.

Eerst **Ophalen en tonen**: je ziet wat er herkend werd, wat overgeslagen wordt en wat niet
teruggevonden is — er wordt nog niets opgeslagen. Klopt het, dan **Uitslagen overnemen**.

Herkent de lezing niets, dan toont het scherm het begin van de eerste tabel van de pagina. Stuur dat
door; daarmee is de lezing bij te stellen.

## Automatisch

Dit draait al: `.github/workflows/uitslagen-sync.yml` roept het cron-endpoint zelf aan, elk uur op
zaterdag en zondag plus maandagochtend voor late correcties — zonder dat iemand ooit moet
inloggen:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://livescore.roodgries.be/api/cron/uitslagen
```

Daarvoor moet **hetzelfde geheim** op twee plekken staan:

1. **Railway** — omgevingsvariabele `CRON_SECRET` op de `Livescore-Krachtbal`-service.
2. **GitHub** — repository-secret `CRON_SECRET` (Settings → Secrets and variables → Actions →
   New repository secret). Zonder deze stap draait de workflow wel, maar faalt de aanroep.

Handmatig een keer laten lopen (bv. om te testen) kan via het Actions-tabblad → *Uitslagen
synchroniseren* → *Run workflow*.

Test lokaal/eenmalig met `?preview=1` achter de URL — dan schrijft het niets weg maar krijg je wel
het volledige rapport terug.

Zonder `CRON_SECRET` doet het endpoint niets (401). Elke run logt één regel in Railway met wat ze
deed, zodat je achteraf kan zien of er iets binnenkwam.

## Wat dit níet vervangt

Onze eigen livescore blijft de snelste en rijkste bron: die geeft de stand tijdens de wedstrijd,
plus worpen, statistieken en het wedstrijdblad. De federatie-uitslag komt pas later en is enkel de
eindstand. Deze sync is er voor de wedstrijden die **niemand** bij ons aantekende — zodat het
klassement toch klopt.

## Bekerloting (krachtbal.be/bekercompetitie.php)

Zelfde opzet voor de beker: `lib/beker-import.ts` leest de pagina, `lib/beker-toepassen.ts` zet ze
op de kalender. Verschil met de uitslagen: hier worden wedstrijden wél **aangemaakt** — de loting
staat nergens anders. Een bekerwedstrijd is uniek door (beker, ronde, thuis, uit); bestaat ze al,
dan schuift enkel datum/uur mee zolang ze niet begonnen is. Ploegen worden niet aangemaakt: wie niet
gevonden wordt, staat in het rapport.

- Met de hand: Analyse → Uitslagen importeren → **Bekerloting overnemen**.
- Automatisch: de workflow roept na de uitslagen ook `/api/cron/beker` aan (zelfde `CRON_SECRET`).

Bekerwedstrijden hebben `reeks: 'beker'` (dus geen rangschikking) plus `bekerCode`/`bekerRonde`.
De spelregels en de foto-safeguarding volgen de leeftijdsgroep van de beker via `regelReeks()`
(`lib/beker.ts`) — een U12-bekermatch duurt 2×20 en is geen volwassen wedstrijd.

### Bekerboom (Tornooien → Beker van België)

Per beker een boom op `/tornooi/beker/<code>` (BHH, BHD, … BU12), gelinkt vanaf `/tornooi`. De
**loting** (welke ploeg in welk 1/16-vak, met byes) komt uit de boom-PDF's van de federatie en
staat vast in `src/data/beker-boom-<seizoen>.json`. Na de loting van een nieuw seizoen:

```bash
pnpm exec tsx scripts/beker-boom-uit-pdf.ts 2027-2028   # vraagt pdftotext (poppler)
```

en het nieuwe bestand bovenaan `SEIZOENEN` in `lib/beker-boom-server.ts` zetten.

Wie doorgaat, wordt **afgeleid**, niet opgeslagen (`lib/beker-boom.ts`): uit de uitslag van de
bekerwedstrijd in livescore (plus voorgift: 3 per reeksverschil, max 6 — een federatie-uitslag
nemen we zoals ze is), of uit een latere ronde die al vaststaat. Een winnaar schuift zo vanzelf
naar het volgende vak.
