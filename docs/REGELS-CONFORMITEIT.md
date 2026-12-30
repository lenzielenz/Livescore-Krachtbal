# Regels vs. implementatie — conformiteitsanalyse

> Bron van waarheid: `KRACHTBAL-REGLEMENT.md` (RCVK, geldig vanaf 01/07/2025).
> Dit document zet elke ⚙️ SYSTEEM-regel naast de code en zegt of ze klopt, vereenvoudigd is,
> of ontbreekt. Bedoeld als checklist vóór we op de afgeleide statistiek (analyse) gaan bouwen:
> een analysemodule is maar zo betrouwbaar als de regel eronder.

Peildatum: september 2026. Codebestanden: `src/lib/field.ts`, `src/lib/krachtbal-rules.ts`,
`src/lib/categories.ts`, `src/lib/match-engine.ts`, `src/lib/simple-match-engine.ts`,
`src/lib/speeltijd.ts`.

---

## 1. Wat klopt ✅

| Regel | Waar | Opmerking |
| --- | --- | --- |
| §2 veldmaten: 26 m speelveld, 14 m breed, vrijeworplijn op 4 m | `field.ts` `FIELD` | Doelgebiedsdiepte is per wedstrijd instelbaar (`goalAreaDepth`, min. 10 m / 15 m nieuw); doellijn én vrijeworplijn schuiven correct mee, de middellijn blijft op 0.5. Bewuste verruiming: niet elk terrein is exact reglementair — de échte opgemeten maten zijn per wedstrijd instelbaar (`veldBreedte`/`veldSpeelveld`, leeg = reglementair 14/26) en alle geometrie (`VeldMaten`) rekent daarmee, zodat afstand en landingspunt in meters ook op afwijkende terreinen kloppen |
| §2 afstand op schaal | `distanceM` | y-component schaalt met de échte veldlengte (26 + 2×diepte), niet met een vaste 46 m |
| §6.3/§6.8 worpaantal per opzetplaats | `throwsAllowed` + `categoryConfig` | Eigen helft 3 (4 t/m U14), tegenhelft 2 (3 t/m U14). Sinds 1/7/2026 speelt ook U16-jongens met 3; een balbezit bewaart zijn eigen aantal, dus oudere wedstrijden blijven zoals ze waren |
| §6.3 opzet exact op de middellijn = 2 (of 3) worpen | `isOnOwnHalf` (strikt `< 0.5`) | Een opzet óp de lijn valt op `opponent`, dus het lagere worpaantal |
| §6.3 "de middellijn is nooit beperkend voor de voet" | — | Er wordt nergens een voetbeperking op de middellijn afgedwongen |
| §6.6 doelpunt pas als de doellijn **volledig** overschreden is | `isInTargetGoalArea` (strikt `>`) | Bal óp de doellijn = géén doelpunt |
| §6.6 rugworp = 2 punten, nekworp = 1 | `pointsForThrow` | |
| §12/Item 48.1 vrije worp levert **altijd** 1 punt op | `pointsForThrow` (`freeThrow` wint van `rug`) | |
| §6.7 + §10.2-18 kruisjes | `isCrossThrow`, `reduceTotals`, `CROSS_LIMIT` | Enkel de doelworp telt, enkel rechtstreeks buiten (zij/achter) zonder aanraking, een vrije worp telt nooit mee, en bij het 3e kruisje volgt een vrije worp + reset naar 0 |
| §6.9 dezelfde speler mag geen 2 opeenvolgende worpen | `match-engine.ts` (harde fout bij registratie) | |
| §6.11.1 inworp is voor de ploeg die het buitenspel niet veroorzaakte | `nextSetup` | `touchedBeforeOut` houdt de bal bij de werpende ploeg |
| §6.11.1 "inworp van rechtover die plaats" | `nextSetup` | De breedte (x) van de landing blijft behouden i.p.v. altijd centraal te herstarten |
| §6.8 worpaantal ná inworp volgt de helft waar de bal buiten ging | `nextSetup` (`isOnOwnHalf(landing)`) | |
| §6.12 + §6.4 vangst | `nextSetup` (`caught`) | Balbezit draait om, vangplaats wordt werpplaats; vangst ín het doelgebied verschuift naar de doellijn |
| §6.3 opzet vanaf de vrijeworplijn bij aftrap en na een doelpunt | `startMatch`, `nextSetup` (`goal`) | |
| §8 speelduur 2×20 (U12/U14/U16) en 2×25 (U18+) | `categoryConfig` | Basisduur; de aantekentafel toont de doeltijd inclusief de onderbrekingen van de lopende helft — zie §2.6 |
| §8.1 time-outs: 2 per ploeg per helft | `recordTimeout` (`TIMEOUTS_PER_HALF`) | Wordt afgedwongen, niet enkel geteld; de teller staat bij een nieuwe helft weer op 0 |
| §8.1 scheidsrechtersonderbreking telt niet in het quotum | `recordRefereeStop` | Geen bovengrens (reglementair juist), telt per helft, en verlengt de doeltijd — zie §2.6 |
| §12 "alleen de scheidsrechter oordeelt" → undo verplicht | `undoLastThrow` | Ook een toegekende maar nog niet genomen vrije worp kan ongedaan gemaakt worden |
| §12/§19 uitslag definitief na afloop | finished-guard in `recordThrow` | |
| §8 vrije worp toegekend vóór het rustsignaal mag nog genomen worden | `endHalf` + `isPendingFreeThrow` | Een toegekende, nog niet genomen vrije worp blijft openstaan; het scorekeeper-scherm toont het veld tot ze geregistreerd is. `startNextHalf` ruimt ze op als ze niet meer genomen werd |
| §6.4 werpplaats schuift terug tot op de vrijeworplijn | `projectWerpplaats` (`field.ts`), toegepast in `recordThrow` én in het veldschema | Van dichter dan 4 m werpen kan niet meer; afstandsstatistiek klopt |
| §6.4 "de doellijn is enkel beperkend bij opzet uit het doelgebied" | `projectWerpplaats(..., { vanuitDoelgebied })` + `isOpDoellijn` | Zet een ploeg op vanaf de doellijn (bal gevangen ín het doelgebied), dan blijft de werpplaats op de doellijn staan i.p.v. door te schuiven naar de vrijeworplijn. Na een doelpunt blijft de opzet wél op de vrijeworplijn |
| §6.6 eigen doelpunt = punt voor de tegenpartij | `deriveOutcome` (`own_goal`), `reduceTotals`, `nextSetup` | Telt enkelvoudig (ook bij een rugworp), komt op het wedstrijdblad op naam van de kapitein, en de ploeg die het maakte zet zelf opnieuw op |
| §6.9 middellijnregel volgt het worpaantal | `isMidlineFault` (`throwsAllowed`) | Worp 2 bij 3 toegestane worpen, worp 3 bij 4 (t/m U14) — zie de noot hieronder |
| §3 balgewicht per categorie en geslacht | `balgewicht.ts`, getoond op het aftrapscherm | Geslacht wordt uit de reekscode afgeleid (1NAD/LD/RDx en U16M/U18M → dames) |
| §6.10 de pass: verlegt de werpplaats, verbruikt geen werpbeurt | `recordPass` + `werpplaatsIn` | Registratie via de pass-modus (P) in het aantekenscherm |
| §6.10 / Item 14.10 voorwaartse pass = fout | `isForwardPass`, `nextSetup` (`pass_fault`) | Opzet voor de tegenpartij vanaf de vórige werpplaats; in het eigen doelgebied mag voorwaarts wél |
| §4 posities (achterspeler, 2 vleugels, barage) en uniek rugnummer | `Players`, `assertValidLineup` | Minimum 3 veldspelers wordt gecontroleerd |
| §11 scheiding ruwe invoer / afgeleide staat | event-sourcing over `throws` | Score, balbezit, worpteller en kruisjes worden nergens apart bewaard |

---

## 2. Vereenvoudigd — bewuste of stilzwijgende benadering 🟡

### 2.1 De achterlijn valt samen met de veldrand (§2)

Het reglement legt de achterlijn op 1 m achter het doelgebied; de app laat het doelgebied doorlopen
tot `y = 1` en beschouwt alles daarbuiten als `out_back`. Een tik in die laatste meter telt dus als
doelpunt i.p.v. buitenspel. In de praktijk marginaal (de aantekenaar tikt waar de bal valt, en de
diepte is instelbaar), maar het is een echte afwijking.

### 2.2 Zijlijn: "op of buiten" vs. strikt buiten (§6.11)

`isOutSide` test `x < 0 || x > 1`. Het reglement noemt een bal die de grond raakt **op** de zijlijn
al buitenspel. Genormaliseerd valt de binnenkant van de lijn op `x = 0`, dus de app is één lijnbreedte
te mild. Verwaarloosbaar ten opzichte van de tikprecisie, maar goed om te weten.

### 2.3 Inworphoek niet gemodelleerd (§2, §6.11.1)

"Verdediger duwt de bal buiten ter hoogte van het doelgebied → inworp vanaf de inworphoek" bestaat
niet als aparte uitkomst; die inworp herstart gewoon op de landingsplaats.

### 2.4 Inworp achter de eigen doellijn (§6.11.1, §10.1-15)

De verplichte "pass van buiten het veld naar een medespeler achter de doellijn" — en het balverlies
wanneer die pass er niet komt — worden niet gemodelleerd. `out_back` geeft simpelweg een opzet aan de
tegenpartij (of aan de werpende ploeg bij `touchedBeforeOut`).

### 2.5 Kruisjes lopen over de volledige wedstrijd

De teller reset enkel bij het 3e kruisje, niet bij de rust. Het reglement zegt hier niets over;
we leggen de keuze hier expliciet vast zodat ze niet per ongeluk verandert.

### 2.6 Doeltijd i.p.v. klokstop bij onderbrekingen (§7, §8, §8.1)

Het reglement laat de klok **stilvallen** bij elke time-out en bij een scheidsrechter­onderbreking
(§7 "spel ligt stil", §8.1 "2× één minuut per ploeg per helft"). De **aantekentafel**
(`SimpleScorekeeper`, snelscoremodus) laat de klok gewoon doorlopen en compenseert aan de andere
kant: de **doeltijd van de lopende helft groeit met één minuut per gevraagde onderbreking**
(`src/lib/speeltijd.ts`). Het scherm zegt dan "speelt tot 28 min (25 + 3)".

Waarom: aan de tafel staat één persoon met een telefoon. Elke klokbediening tijdens een onderbreking
is een handeling die vergeten wordt, en een vergeten hervatting kost échte speeltijd zonder dat
iemand het merkt. Netto komt het op hetzelfde neer — de helft duurt even lang — maar er valt niets
te bedienen. Het publieke scorebord (`Scoreboard.tsx`) rekende al zo; beide gebruiken nu dezelfde
functie zodat ze niet uit elkaar groeien.

De onderbrekingen tellen **per helft**: `buildMatchState` filtert time-outs en
scheidsrechter-minuten op `currentHalf`, dus na de rust staat de doeltijd weer op de kale
basisduur. Let op het verschil met §2.5 hierboven: kruisjes doen dat bewust níét.

Twee grenzen: het quotum van 2 time-outs per ploeg per helft wordt wél afgedwongen
(`TIMEOUTS_PER_HALF`), scheidsrechter-minuten hebben — zoals het reglement zegt — geen bovengrens,
dus de doeltijd kan in principe onbeperkt opschuiven. De **tornooitafels** houden hun tellers
(nog) niet per helft bij en gebruiken deze formule daarom niet.

---

## 3. Openstaand of te bevestigen ⛔

### 3.1 Middellijnregel bij jeugd (§6.9 / Item 14.9) — bevestigd ✅

> De tweede (of derde bij U8-U10-U12-U14) worp moet de middellijn raken of overschrijden na opzetten van op de eigen speelhelft.

Zo staat het letterlijk in de RCVK van 2026 (§6.3), en zo is het geïmplementeerd: `isMidlineFault` toetst
**de worp vlak vóór de doelworp** — nummer 2 bij 3 toegestane worpen, nummer 3 bij 4 (t/m U14).

### 3.2 De pass — geregistreerd, maar optioneel

Passes bestaan nu als event (§6.10): de aantekenaar zet de pass-modus aan, tikt waar de medespeler
de bal aanneemt en kiest de vanger. Dat verlegt de werpplaats (en dus de gemeten worpafstand) en
levert het passnetwerk op de analysepagina op: wie geeft aan wie, en wie legt het doelpunt klaar.
Een voorwaartse pass wordt automatisch als fout afgehandeld.

Twee bewuste beperkingen:

- **Enkel de vanger wordt geregistreerd**, niet de gever. Die volgt uit de keten (vorige balhouder),
  zodat de invoer even snel blijft als bij een worp — twee tikken, geen extra vraag.
- **Passen invoeren is optioneel.** Doet de aantekenaar het niet, dan werkt alles zoals voorheen;
  de werpafstand is dan wat ze vroeger ook was (gemeten vanaf de vorige landing) en de passkaart
  blijft verborgen. Voor een volledige afstandsstatistiek moeten de passen wél mee ingevoerd worden.

De 5-secondenregel (§6.5) blijft buiten beeld: daarvoor zou elke balaanraking een tijdstempel
moeten krijgen, wat de invoer te zwaar maakt.

### 3.3 Fouten worden niet geregistreerd (§6.2, §6.5, §6.10, §10.1, §10.2)

Geen invoer voor: foutieve nek-/rugworp, rugworp na aanloop, foutief hinderen binnen 2 m,
5-secondenfout, voorwaartse pass, zijdelings afwijken >1 m, voorbij de werpplaats lopen, aanvaller in
het tegendoelgebied, opzettelijke fout van de verdediger (§10.2-24, met 1 of 2 extra vrije worpen).

Dat is grotendeels **bewust**: §11 zegt dat de aantekenaar ruwe feiten invoert en de scheidsrechter
oordeelt. Vandaag is de enige uitweg de handmatige `freethrow`-actie, die het gevolg vastlegt maar
niet de oorzaak. Voor analyse betekent het: geen foutenstatistiek, geen disciplineprofiel per ploeg.

---

## 4. Wat dit betekent voor de analysemodules

| Afgeleide grootheid | Betrouwbaar? |
| --- | --- |
| Score, kruisjes, time-outs, worpnummer/doelworp, balbezitwissels | ✅ regelgetrouw |
| Zone (links/midden/rechts, vanuit aanvalsrichting) | ✅ |
| Worpafstand en alles wat erop bouwt (expected points, gevaarsprofiel, afstandsverdeling) | 🟡 klopt zodra de passen mee ingevoerd worden (§3.2); zonder passinvoer nog steeds gemeten vanaf de vorige landing |
| Doelworp-analyse (hoe dicht wordt afgewerkt) | 🟡 idem |
| Passnetwerk, aangevers, balcirculatie | ✅ zodra de aantekenaar passen registreert (`buildPassStats`) |
| 5-secondendruk | ⛔ ontbreekt (geen tijdstempel per balaanraking) |
| Foutenstatistiek, discipline | ⛔ ontbreekt (geen fout-events) |

Let op: worpen van vóór deze wijziging bewaren de oude (ongeprojecteerde) `distance`. Wie
historische wedstrijden vergelijkt, vergelijkt dus twee lichtjes verschillende definities zolang er
geen herberekening loopt. De ruwe events blijven correct — `distance` is enkel een afgeleide
gemakswaarde op het worp-record.

---

## 5. Voorgestelde volgorde

1. ~~§8 vrije worp bij het eindsignaal~~ — **gedaan**.
2. ~~§6.4 werpplaats-projectie tot vóór de vrijeworplijn~~ — **gedaan** (`projectWerpplaats`).
3. ~~§6.6 eigen doelpunt~~ — **gedaan** (nieuwe uitkomst `own_goal` + migratie).
4. ~~§3 balgewicht~~ — **gedaan** (`balgewicht.ts`, zichtbaar vóór de aftrap).
5. **§6.9 middellijnregel bij jeugd** — bevestigd door de RCVK 2026 (§6.3), zie 3.1.
6. ~~§6.10 de pass~~ — **gedaan**: pass-events, voorwaartse-pass-fout, correcte werpplaats en een
   passnetwerk op de analysepagina. Invoer is optioneel.
7. **§3.3 fout-events** — enkel als de aantekenaar het ritme aankan; anders bewust buiten scope
   houden zoals §11 voorschrijft.

---

## 6. Competitieregels uit het reglement en de verslagen (bouwstenen)

Spelregels staan in de code (hierboven). **Competitieregels** — die per seizoen of per verslag van
de federatie kunnen veranderen — staan niet in de code maar als **bouwstenen** in de databank
(`competitieregels`, beheer op `/federatie/reglement`). Elke bouwsteen wijst naar zijn bron: een
artikel van de geldende reglementversie of een verslag. **Zonder bouwsteen past het platform
niets toe** — het verzint geen regels. Uitvoering: `src/lib/competitieregels.ts`.

| Bouwsteen | Wat het platform doet | Status |
|---|---|---|
| **Vastspelen** (`maxKeerHoger`, per categorie) | Telt per speler hoe vaak hij dit seizoen in een **hogere** ploeg van zijn club speelde (bevestigde deelname, anders de selectie). Bij het maximum zit hij vast in die reeks: in een lagere ploeg is hij geblokkeerd (scheidsrechter/federatie kunnen overschrijven). De selectie toont de teller ("keer 2 van 3"). | ✅ |
| **Eindronde** (`bronReeksen`, `topPerReeks`, heen/terug, startdag) | Zodra de bronreeksen uitgespeeld zijn, maakt het platform zelf de eindronde aan (na de laatste afgelopen wedstrijd): de besten per reeks, met kalender. Wedstrijden krijgen reeks `EINDR` + een verwijzing naar de eindronde, zodat de gewone standen zuiver blijven. De federatie krijgt een melding. | ✅ |

Afwijkingen / aannames:
- **Niveau van een reeks** komt uit `reeksRang` (`src/lib/reeksen.ts`): 1NAH/1NAD > 2NAH > landelijk >
  regionaal; RHA/RHB/RHC zijn **hetzelfde** niveau (parallelle reeksen). Bij de jeugd staat A boven
  B. Beloften (1NAHB) staan op hetzelfde niveau als de hoofdreeks.
- Een **vlinder** (speler zonder vaste ploeg) hangt aan de laagste ploeg van zijn leeftijd; elke wedstrijd in een hogere ploeg telt.
- **Vastspelen** telt enkel binnen dezelfde club en dezelfde categorie; hoger spelen in een andere
  categorie volgt de leeftijdsregels (`lib/age-categories.ts`).
- Het **aantal keer** staat niet in de code: de federatie vult het in uit het reglement.

---

## 7. Competitieregels uit RCVK deel II — wie wat koppelt

Peildatum: november 2026. Bron: RCVK geldig vanaf 01/07/2025, deel II (items 16–49). Getest van begin tot
eind in `tests/int/federatie-keten.int.spec.ts` (één seizoen door de echte routes). De termijnen lopen elke
ochtend via `/api/cron/recap` (`lib/termijnen.ts`): boetevoorstellen en één herinnering per termijn.

| Item | Regel | Wat het platform doet | Status |
|---|---|---|---|
| 22, 23 | Officials op het blad; exemplaar voor federatie, bezoekers en thuisploeg | Officials verplicht per reeks vóór indienen. Na indienen: PDF bewaard bij het blad, melding met link naar staf van beide clubs, federatie, scheidsrechter(s), beide kapiteins (+ ouders) en de coaches | ✅ |
| 24 | Aanvangsuur, vertraging, akkoord van de andere ploeg | Aftrap verschuiven met reden en logboek (`lib/aftrap.ts`), boetevoorstel "aftrap later" | ✅ (akkoord "ondertekend door beide ploegen" niet apart) |
| 25 | Voorbehoud: kapitein/coach vraagt, SR noteert met score; bekrachtigen binnen 5 werkdagen, anders €75 | SR noteert voorbehoud (ploeg, wie, relaas, stand, speeltijd); na indienen een dossier per voorbehoud; club bekrachtigt (relaas) of ziet af; na de termijn vervalt het met een boetevoorstel | ✅ — zaterdag, zondag en de tien wettelijke feestdagen tellen niet (`lib/feestdagen.ts`); herinnering op de laatste dag |
| 25.3 | Sportcomité of scheidsrechterscomité behandelt | De SR kiest het onderwerp bij het noteren (de elf uit het reglement, + *iets anders*); het comité volgt daaruit en staat op het dossier en het bord | ✅ — één bord voor beide comités; bij *iets anders* beslist de federatie |
| 27 | Scheidsrechtersrapport bij onregelmatigheden; "zie scheidsrechtersrapport" op het blad | Verplicht (afgeleid uit het blad) bij voorbehoud, uitsluiting of forfait ter plaatse, en op aanduiding van de SR. De SR maakt het op `/scheidsrechter/[id]` (aanleiding, relaas, bijlagen) en tekent met zijn naam; daarna onwijzigbaar. Het blad vermeldt *zie scheidsrechtersrapport*. Naar het comité op het bord (PDF, afhandelen met besluit); enkel het comité en de SR lezen het. Herinnering aan de SR na 1 werkdag, aan de federatie na 3 | ✅ — het reglement geeft geen termijn: de herinneringen zijn een eigen keuze |
| 29.1 | 5× hoger gespeeld = vast | Bouwsteen *Vastspelen* (§6) | ✅ (aantal in te vullen door de federatie) |
| 33 | Verplaatsing: enkel bij overmacht, NSC beslist; €20 senioren / €10 jeugd | Thuisclub → federatie (de tegenpartij hoort het en kan bezwaar melden); uitclub → thuisclub → federatie; bij goedkeuring een boetevoorstel volgens doelgroep | ✅ |
| 34 | Forfait melden; tijdstip bepaalt de boete; vervalt bij afgelasting/verplaatsing | Club meldt op de wedstrijdpagina; iedereen verwittigd; moment tijdig/laat/ter plaatse → één boetevoorstel; vervalt (met voorstel) bij verplaatsing | ✅ — grens vrijdag 12u (midweek: 24 u vóór aftrap) |
| 37 | Na de handtekeningen niets meer wijzigen | Blad onwijzigbaar na indienen; voorbehoud/uitsluiting vast na de handtekening van de SR; heropenen enkel door de federatie na een klacht | ✅ |
| 38 | Uitstel, onbespeelbaar terrein | Afgelasting met foto's, federatie herplant | ✅ |
| 41 | Ongevalsformulieren binnen 8 dagen | Termijn op het bord zolang de documenten ontbreken | ✅ — herinnering aan speler en club op dag 6 |
| 43 | Scheidsrechter ≥ U18, brevet na examen en stage; een stagiair heeft dezelfde bevoegdheid; gelegenheidsscheidsrechter met akkoord | Toewijzen, backup, wie effectief floot; loopbaan op `/beheer/opleiding` (`lib/sr-loopbaan.ts`), zonder examen of vergunning = *kan niet* bij het verdelen | 🟡 leeftijd en akkoord gelegenheids-SR niet apart |
| 29.2 | Wie uitgesloten werd, speelt dat weekend niet meer | Blokkeert de opstelling (`schorsingenVoor` in `lib/tucht-server.ts`) | ✅ |
| 45 | Uitlenen jeugdspelers voor één competitie; overeenkomst ondertekend door beide clubs, naar de federatie | Uitlenende club stelt op (naam, adres, geboortedatum/leeftijd, categorie, ploeg en competitie) en tekent; ontvangende club tekent; federatie bevestigt op het bord. Pas dan op de selectielijst van die ploeg (dat seizoen); de speler blijft lid van zijn club. PDF voor beide clubs, de speler/ouders en de federatie. Herinnering na 3 dagen zonder handtekening | ✅ — jeugd = t/m U18, naar een jeugdploeg van een andere club |

## RVIO en Statuten

| Artikel | Regel | Waar in het systeem | Stand |
|---|---|---|---|
| RVIO 7, 13–23 | Uitnodigen, horen, motiveren, beroep, cassatie, schorsing | `lib/tucht.ts`, `/beheer/tucht` | ✅ (het bedrag van de waarborg staat er niet bij) |
| RVIO 23.3 | Boete voor een club zonder actieve scheidsrechter, ook bij meer dan de helft geweigerde oproepen | `/beheer/opleiding`, luik *Clubs* | 🟡 een oproep = een dag waarop hij antwoordde |
| RVIO 28–29 | Klassement, gelijke stand, testwedstrijd | `lib/standings.ts`, `lib/championship.ts` | ✅ |
| RVIO 40, 44.3 | Brevet na theorie, praktijk en stage; ongeldig zonder vergunning | `lib/sr-loopbaan.ts` | ✅ (drie stagewedstrijden is een aanname) |
| RVIO 45.2 | Clubwissel, opzeggen in juni | `lib/clubwissel.ts` | ✅ |
| Statuten 9–16 | Oproep, quorum, meerderheden, volmacht, geheime stemming, mandaat van 4 jaar | `lib/algemene-vergadering.ts` | ✅ |

Twee artikels spreken elkaar tegen: art. 9 §3 vraagt twee derde aanwezigen om een lid uit te sluiten, art. 14 zegt
*ongeacht het aantal aanwezigen*. Het systeem volgt het strengste.
