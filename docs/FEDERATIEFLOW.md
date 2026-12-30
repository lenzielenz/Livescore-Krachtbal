# Federatieflow

De officiële kant van het platform: van club aanmaken tot speler van het jaar. Wie wat doet, waar,
en welke regel de server afdwingt. Test dit eerst op de federatie-testomgeving
([TESTOMGEVING.md](TESTOMGEVING.md)).

## 1. Clubs en logins — federatie

`/beheer/clubs`: club aanmaken en een clubbeheerder uitnodigen. De uitnodiging is een eenmalige link
(24 uur), dezelfde als bij "wachtwoord vergeten"; de persoon kiest zelf een wachtwoord. Een
federatie- of adminaccount, of een account van een andere club, wordt nooit overgenomen.

## 2. Rechten in trappen — federatie, club, lid

**Trap 1, de federatie** (`/beheer/rechten`, tab *Clubs*): per club, of voor alle clubs samen, aantikken wat ze mag, en
kiezen wie ze beheert (typ een naam van die club, of een e-mailadres om iemand uit te nodigen). Alles staat standaard aan.

| Recht | Wat erin zit |
|---|---|
| Wedstrijden | opstelling, aantekenen, verplaatsen |
| Leden | leden, ploegen, attesten, clubwissel |
| Geld | lidgeld, facturen, boetes, bestellen |
| Bestuur | inschrijving, vergaderingen, documenten |
| Nieuws | nieuws, nieuwsbrief, pronostiek |
| Schermen | veldscherm, kantine, tv |

**Trap 2, de clubbeheerder** (`/beheer/club-team`, of *Rechten* op de fiche in `/club/leden`): hij heeft alles wat zijn
club heeft en geeft het per lid door. Wat de club niet kreeg, staat op slot. Met één recht of meer is een lid
*clubmedewerker*; zonder recht gewoon lid. Uitdelen kan enkel de beheerder, en wie beheerder is, beslist de federatie.
Heeft een lid nog geen login, dan wachten zijn rechten op zijn fiche; *Geef een login* stuurt hem een mail of geeft een
link om door te sturen.

Zet de federatie een recht uit, dan is de hele club het meteen kwijt, ook de beheerder en wie het van hem kreeg. Weer
aan: iedereen heeft het terug. Een medewerker van vóór dit systeem, bij wie nog niets gekozen is, houdt alles van zijn
club. Meldingen gaan naar wie het recht heeft; heeft niemand het, dan naar de beheerder.

Regels: `src/lib/club-rechten.ts` (puur; `magInClub(user, 'geld')`). Databank: `clubs.rechtenUit`, `users.clubRechten`,
`players.wachtRechten`; `users.clubUit` vult de server zelf in (`club-rechten-server.ts`). Een nieuw clubscherm of een
nieuwe route krijgt een van deze zes rechten. De losse functies van de federatie (bv. scheidsrechters verdelen) staan op
dezelfde pagina onder *Eén persoon*.

Daarnaast heeft iemand **functies** (meerdere tegelijk). Ook die reiken niet verder dan wat de club mag.

| Functie | Mag |
|---|---|
| coach | opstelling van zijn ploegen |
| trainer | training van zijn ploegen |
| jeugdverantwoordelijke | opstelling en training van alle jeugdploegen van de club |
| speler / lid | eigen gegevens en training bekijken |

Eén bron: `src/lib/club-functies.ts`. De functie die iemand zelf op zijn profiel kiest, geeft
nergens rechten.

### Eén platform: Mijn Krachtbal

Er is één login. Na het inloggen kom je bij de **wedstrijden** (`/`, zie `src/lib/na-inloggen.ts`); wie via een
link inlogt, gaat naar die pagina. Via *Meer* opent iedereen **Mijn Krachtbal** (`/hub`): hetzelfde venster met
een zijbalk links, een topbalk met zoeken (**Ctrl+K**), meldingen en het accountmenu. Je rechten bepalen
welke **blokken** in het menu staan. Krijgt iemand er een recht bij, dan komt er onderaan een blok bij; wat
hij al had, blijft op zijn plaats.

| Blok | Voor wie |
|---|---|
| Voor jou | iedereen: profiel, badges, eigen ledenfiche, ontwikkeling, fiches van je kinderen |
| Scheidsrechter | rol scheidsrechter, of de federatie met een eigen dossier |
| Mijn club | clubstaf, coach, trainer, jeugdverantwoordelijke; ook de federatie met een eigen club |
| Jouw taken | losse functies uit `/beheer/rechten`, bv. *Scheidsrechters verdelen* |
| Federatie | federatie en admin (§6) |

De blokken komen uit `src/lib/platform-nav.ts`, de inhoud ervan uit `src/lib/club-nav.ts` (`CLUB_NAV`) en
`src/lib/federatie-nav.ts` (`FED_NAV`). Een nieuw scherm hoort in een van die lijsten. Poort:
`components/fed-shell/FedShellGate.tsx` in de layout van het luik. Het menu toont enkel ingangen: elke pagina
en route controleert zelf de rechten.

In het blok *Mijn club* volgt wie wat ziet de tabel hierboven: een coach ziet geen leden en geen geld, enkel
de beheerder ziet *Rechten*, en een medewerker ziet wat hij kreeg. De functie van een lid zonder login wacht op zijn fiche en gaat naar zijn account zodra dat er is
(`src/lib/lid-functies.ts`). Naast Leden, Blessures, Boetes en Facturen staat hoeveel er te doen
is (`/api/club/taken`, enkel voor de staf).

### Kom je?

Spelers en ouders tikken op hun startpagina per komende wedstrijd (3 weken) aan of ze komen. Coach, trainer en
clubstaf zien op `/club/wie-komt` per wedstrijd wie er is, kunnen zelf invullen en met één knop herinneren.
Afzeggen binnen 48 uur geeft de coach een melding. Twee dagen vooraf krijgt wie nog niet antwoordde vanzelf één
herinnering, maar enkel bij ploegen waar al iemand antwoordde. Een reden vragen we bewust niet (vaak medisch).
Code: `src/lib/wie-komt.ts`.

### Spelers verdelen, coach en opstelling

1. **De club verdeelt** op `/club/ploegen`. Bovenaan kies je de groep: heren, dames, en dan de jeugd per leeftijd (waar ze
   thuishoren; heeft de club geen ploeg van die leeftijd, dan die erboven). Daarin staat eerst wie nog **te verdelen** is
   (de poule), dan de ploegen, dan de **vlinders**: spelers zonder vaste ploeg die overal aanvullen. Aantikken en een plek
   kiezen, of slepen op de pc. *Opnieuw verdelen* zet een hele groep terug in de poule, voor een nieuw seizoen. Wie in de
   poule zit of vlinder is, telt bij geen ploeg mee (*Kom je?*, trainingen, ploeggesprek), maar staat wel in de keuzelijst
   van elke opstelling waar zijn leeftijd en geslacht passen. Een vlinder hangt aan de laagste ploeg van zijn leeftijd, zodat
   het vastspelen juist telt. Een ledenbestand of *Later verdelen* bij een nieuw lid zet iemand in de poule. Wie te oud, te jong of met een doktersverbod is, kan er niet naartoe; dames of heren is enkel een opmerking. Na
   een nieuw seizoen zet *Zet juist* wie niet meer past in zijn nieuwe ploeg. Bewaren is alles of niets. Een bezet
   rugnummer wordt het laagste vrije. Coach, speler en ouders krijgen elk één bericht.
2. **Bij elke ploeg een coach**: enkel de clubbeheerder kiest hem, daar of op *Rechten*. De
   jeugdverantwoordelijke verdeelt enkel tussen de jeugdploegen; een coach ziet er zijn eigen ploeg.
3. **De coach maakt zijn opstelling** op `/opstelling/[id]`: vier op het veld, vier op de bank, met wie al zei dat hij
   komt. Alles wordt vanzelf bewaard. Met *Klaar* horen de spelers (of hun ouders) dat ze spelen; wie er daarna uit valt,
   hoort dat ook. Verhuist iemand naar een andere ploeg, dan valt hij uit een opstelling die nog niet vrijgegeven is.
4. **De wedstrijd start ermee**: de eerste vier staan op het veld van het aantekenscherm. Onder de opstelling staat wat
   nog ontbreekt (thuis, uit, scheidsrechter); is alles er, dan staat er *Start de wedstrijd* voor wie mag aantekenen.

Een coach zonder opstelling voor vandaag of morgen krijgt één herinnering (dagelijkse taak). Code:
`src/lib/ploegen-verdelen.ts` (regels), `ploegen-verdelen-server.ts`, `indeling.ts` en `invallers.ts` (poule en vlinders) en
`opstelling.ts`.

**Het Meer-menu** in de sitekop toont wie ingelogd is eerst zijn eigen snelkoppelingen, per status en met wat er
nog te doen is: federatie, club, scheidsrechter, losse taken, en dan *Voor jou* (ploeg, berichten, fiche; badges
staan enkel in de zijbalk en op Start). Pas
daaronder staat de site. Wat waar staat: `src/lib/kop-menu.ts`; de rechten komen uit dezelfde blokken als hierboven.

**Start is een eigen dashboard** (`/hub`). Met *Aanpassen* kiest iedereen zijn tegels uit alles waar hij recht op
heeft: levende tegels (Kom je?, Ik fluit, Te doen, Aanvragen, wedstrijden…), kanbanborden en elk scherm uit het menu
als knop. Slepen of met de pijlen van plaats wisselen, klein, breed of vol, en altijd terug naar de standaard. Krijg
je er later een recht bij, dan komen de tegels daarvan er vanzelf onder; wat je weghaalde, blijft weg. Bewaard per
gebruiker in `users.dashboard`. Welke tegels er zijn: `src/lib/dashboard.ts`; wat ze tonen:
`src/app/(frontend)/hub/tegels.tsx`. Een nieuw menu-item is vanzelf ook een tegel.

**Kanbanborden** (`/borden`, of als tegel): een bord voor jezelf, voor de clubstaf of voor de federatie. Typen en
Enter zet er een kaart op; slepen, of op een gsm de kaart aantikken en de kolom kiezen. Per kaart een datum, een kleur
en wie het doet (die krijgt een melding). Kolommen zelf te kiezen. Code: `src/lib/borden.ts`. De aanvragen van de
federatie houden hun eigen bord (`/federatie/aanvragen`).

**Berichten** (`/berichten`, 💬 bovenaan). Gesprekken die er vanzelf zijn: je ploeg (spelers, coaches en de ouders van
minderjarigen), je club, de staf, alle clubs, de scheidsrechters, de federatie en *Iedereen* (enkel de federatie
schrijft). Daarnaast rechtstreeks naar één persoon, een eigen groep, of naar de begeleiding van een andere ploeg (de
volgende tegenstander staat klaar). *Nieuw bericht* toont meteen iedereen van je ploeg en je club: één tik en je schrijft, of
*Groep* voor meer mensen. Ook vanaf een ledenfiche (`/berichten?met=<lid>`; bij een kind zijn ouders) en vanaf *Rechten*
(`?aan=<account>`). Een groen bolletje toont wie online is; met het oogje maak je jezelf onzichtbaar.
Wie bij een gesprek hoort, volgt uit de rechten van dat moment. Niemand leest mee in een gesprek waar hij niet bij
hoort, ook de beheerder niet; een bericht melden stuurt de tekst naar de federatie.

**Kinderen**: een minderjarige zit nooit alleen in een persoonlijk gesprek of eigen groep. Zijn ouder zit er altijd
bij; heeft hij hier geen ouder, dan kan het enkel via het ploeggesprek. Buiten zijn club vindt niemand hem; welke club
dat is, volgt uit de ledenfiche, niet uit de club die iemand op zijn profiel aanduidt.

**Gewoon lid**: wie een club kiest (bij het registreren, op zijn profiel, op Start of in Berichten) is er meteen lid
van, zonder dat iemand dat moet goedkeuren. De rol `club-lid` volgt uit het veld `club` (`src/lib/clublid.ts`); een
andere club kiezen of ze weghalen past ze aan, en een functie als coach verhuist niet mee. Een gewoon lid leest mee met
zijn club en met *Iedereen*. Hij zoekt of schrijft geen personen, is zelf niet te vinden en ziet geen gegevens van
andere leden: een club kiezen kan immers iedereen. Met *Word lid om te schrijven* vraagt hij het aan zijn club; die ziet hem
sowieso staan bij *Nieuw lid* onder *Kozen jullie club* en maakt hem met één tik lid, of koppelt hem als ouder.
Zonder club toont Berichten de clubkeuze. Regels: `src/lib/berichten.ts`. Live via de gedeelde
SSE-laag (`/api/berichten/stream`): die zegt enkel dát er iets veranderde.

Wie een gesprek leidt (coach, clubstaf, federatie), kan meer:

- **Belangrijk** (`+` in het gesprek): rood kader, melding in de bel ook bij wie dempte, en bovenaan Start tot je
  "Gelezen" tikt. Openen alleen telt niet.
- **Wie las het?** Tik op een bericht; dat ziet ook wie het schreef. De rest krijgt hoogstens één herinnering per dag.
- **Enkel lezen** (ℹ️ in het gesprek): enkel de leiding schrijft, iedereen kan nog reageren en stemmen.

Iedereen kan een **foto** of **poll** sturen en met een **emoji** reageren. Foto's worden verkleind, verliezen hun
verborgen gegevens (plaats, tijd) en hebben geen publieke link (`/api/berichten/foto` kijkt na of je bij het gesprek
hoort). **Helpers**: wie op zijn inschrijving aanduidt dat hij bv. aan de bar wil helpen, zit vanzelf in dat gesprek met
de clubstaf.

## 3. Eerst lid, dan speler — club, dan federatie

**Nieuw lid** (`/club/nieuwe-leden`, en *Nieuw lid* op `/club/leden`). Iedereen begint als lid:

1. **Lid**: naam en geboortedatum volstaan; hij staat meteen in de ledenlijst.
2. **Speler**: man of vrouw, ploeg (enkel die van zijn leeftijd), e-mail van de ouder of hemzelf, telefoon. Staat alles er,
   dan is hij speler. *Later aanvullen* mag: hij staat dan bij *Onderweg* en onder *Wordt speler* in de ledenlijst.
   *Speelt niet* en hij blijft gewoon lid.
3. **Dokter**: het medisch document met zijn eigen QR-code komt er meteen bij, om door te sturen of af te drukken.
   Is mail ingesteld (`RESEND_API_KEY`), dan gaat de PDF ook naar de ouder of het lid (`src/lib/medisch-document.ts`).
4. **Federatie**, en dan **speelt** hij.

De overgang van lid naar speler gebeurt op één plaats: `lidOpslaan` met `wordtSpeler` (`src/lib/registratie-server.ts`),
ook als je zijn gegevens op `/club/leden` aanvult. Een online aanvraag heeft alles al: goedkeuren maakt meteen een speler.
Op hetzelfde scherm staat bij elk lid waar hij zit. Is het attest goedgekeurd en alles
volledig, dan gaat de registratie **vanzelf** naar de federatie. Lidgeld en de login voor de ouder komen er ook
vanzelf bij. Code: `src/lib/intake.ts`, `src/lib/intake-server.ts`. Of in detail:

1. Club, `/club/leden`: één regel per lid, gemaakt voor 500 namen (zoeken, tellers als filter, ploegen dicht vanaf 40 leden).
   Tik een lid aan voor zijn functie(s), gegevens, keuring en rechten; *Bewaar en volgende* loopt de lijst af. *Nieuw lid*
   vraagt eerst of het een **lid** is of een **ouder** (meteen gekoppeld aan zijn kinderen).
2. Wie volledig is, staat onder *Klaar*: dien alles in één keer in. Achter elke naam staat de stand.
3. Federatie, `/beheer/leden` → *Registraties & kaarten*: de wachtrij met attest, vergunningsnummer,
   goedkeuren (ook alles tegelijk) of afkeuren met een reden. Ook op het bord.

Regels (`src/lib/registratie.ts`): een keuring geldt het competitieseizoen waarin ze gebeurde (tot 30 juni); terwijl de federatie beslist
ligt het lid vast; na goedkeuring wijzigt enkel de federatie naam, geboortedatum en geslacht. Het
attest zien enkel de federatie, de staf van de eigen club en het lid (of de ouder).

### Het ledenregister (federatie)

`/beheer/leden` is gebouwd voor duizenden leden bij honderden clubs: niets laadt "alles" in de browser.
- **Tellingen** bovenaan: leden, mag spelen, wacht, aan te vullen, afgekeurd, keuring verloopt (≤ 30 dagen),
  verlopen, geen keuringsdatum. Een klik opent die leden in het register.
- **Per club**: wie het meeste werk heeft bovenaan; elk getal opent die leden; *Herinneren* stuurt de staf
  van de club de lijst van wat niet in orde is (met de datum van de vorige herinnering).
- **Ledenregister**: zoeken (naam, vergunningsnummer, e-mail), filteren op club, toestand, keuring,
  categorie en geslacht, sorteren, bladeren per 50 en exporteren als CSV (Excel). Elk filter staat in de
  URL: terug-knop en een gedeelde link werken.
- **Dossier per lid** (`/beheer/leden/[id]`): gegevens, registratie en vergunning, keuring met het attest,
  medische kaart, ongevallen, uitleningen, sancties, en de acties van de federatie (goed-/afkeuren,
  vergunning, attest, doktersverbod). Een keuring die de club na de goedkeuring vernieuwde, staat
  gemarkeerd om het nieuwe attest na te kijken.

**Verlopen keuring.** In de instellingen kiest de federatie: *waarschuwen* (standaard, de speler mag nog
spelen, de opstelling toont het) of *blokkeren*. De pagina toont hoeveel spelers blokkeren zou raken. Zonder
keuringsdatum (oudere leden) blokkeert niets; die staan apart in het register. Elke ochtend krijgt de staf
van elke club één lijst per week met (bijna) verlopen keuringen, en het lid of de ouder één melding per
keuring. Op `/club/leden` filtert de club op *keuring (bijna) verlopen*.

Gemeten op Postgres met 5000 leden in 200 clubs: alle tellingen ±0,3 s, een registerpagina of filter
10–30 ms, een export van alle leden ±0,3 s. Code: `src/lib/leden-register.ts` (de regels, ook als
databankfilter; `tests/int/leden-register.int.spec.ts` bewaakt dat beide hetzelfde zeggen) en
`src/lib/leden-register-server.ts`.

## 4. Inschrijving, kalender en scheidsrechters — federatie

**Inschrijving** (`/beheer/inschrijvingen` → `/club/inschrijving`). De federatie opent een ronde: seizoen,
deadline, eerste en laatste speelweekend, weekends zonder competitie (beker, feestdagen). Alle clubs krijgen
een melding. Elke club schrijft vóór de deadline haar ploegen in (vooraf ingevuld met die van vorig
seizoen), per ploeg: reeks, thuisdag (za/zo), thuisuur en eventueel een **koppelploeg** (bv. de dames bij
de heren). Daarbij: aantal velden, weekends dat het terrein **niet vrij** is (kermis, eigen tornooi —
"kan echt niet" of "liever niet") en vrije wensen. Tot de deadline aanpassen en opnieuw indienen kan.
De federatie ziet per club wat er binnen is en **verwerkt** (ploegen bijgewerkt of aangemaakt, koppels
gezet). Code: `src/lib/inschrijving.ts`.

**Seizoenskalender met voorkeuren** (onderaan `/beheer/inschrijvingen`). Per reeks een Berger-tabel (heen en
terug, thuis/uit in balans). Gekoppelde ploegen krijgen in hun reeks hetzelfde nummer, zodat ze — als de
tegenstander ook in beide reeksen speelt — **hetzelfde weekend tegen dezelfde club op hetzelfde terrein**
spelen, na elkaar (bv. dames 14:00, heren 16:00). Een lokale zoektocht vermijdt thuiswedstrijden op
weekends dat het terrein niet vrij is. Het voorstel toont wat niet lukte, in gewone taal, en hoeveel
koppels samen vallen; pas na bevestigen worden de wedstrijden aangemaakt. Code:
`src/lib/kalender-planner.ts` (puur, getest), `src/lib/kalender-plan-server.ts`.

**Planner** (`/beheer/planner`): alle geplande wedstrijden per speelweekend in kolommen. Verplaatsen =
slepen, of aantikken en dan het weekend aantikken (tablet). Dag en uur blijven, gekoppelde wedstrijden gaan
mee. Weekends waar het niet kan (ploeg speelt al, terrein niet vrij, geen competitie) worden grijs met de
reden; botsingen staan rood. Ongedaan maken, en opslaan verwittigt iedereen (clubs, scheidsrechter, spelers).

**Verplaatsingsaanvraag** (`/club/verplaatsen`, ook via *Verplaats* bij elke wedstrijd): de clubstaf tikt een
wedstrijd aan, kiest dag, uur en reden, en ziet meteen of er een veld vrij is en of een ploeg die dag al speelt.
Stelt de **thuisclub** voor, dan gaat het rechtstreeks naar de federatie; de tegenpartij krijgt een melding en kan
"past niet" laten weten, maar houdt niets tegen. Stelt de **uitclub** voor, dan beslist eerst de thuisclub. De
federatie keurt goed of wijst af op het bord, in de planner of op de wedstrijdpagina. Bij goedkeuring krijgt de
wedstrijd de nieuwe datum en hoort iedereen het; op een andere dag begint "Kom je?" opnieuw. Code:
`src/lib/verplaatsing.ts`.

**De bel** (`components/fed-shell/Bel.tsx`) ververst elke minuut en toont het laatste nieuws in een venster.

- `/beheer/planner`: alle weekends naast elkaar. Bovenaan staan de **botsingen** (`src/lib/planner-botsingen.ts`): wat er schort, welk weekend
  en welke wedstrijden. Tik er een aan en je zit erop. Een dubbele wedstrijd kan je daar verwijderen.
- `/beheer/kalender`: snel één reeks: heen en terug, thuis en uit eerlijk verdeeld, vrije data,
  vast thuisuur per ploeg (ook "za 16:00" uit de reeksindeling). Eerst een voorstel, dan aanmaken.
- **Profiel** (`/scheidsrechter/portaal?tab=profiel`): de scheidsrechter vult zelf in hoe hij komt (auto, fiets, te voet, bus,
  rijdt mee), vanwaar, hoe ver hij wil gaan of bij welke clubs, en hoeveel wedstrijden per dag. De verdeler ziet precies
  hetzelfde en het voorstel houdt er rekening mee. "Tot 20 km" wordt telkens uitgerekend, dus een nieuwe club telt
  vanzelf mee. Wat de verdeler zelf afsprak (clubs of reeksen niet, notitie) blijft staan en ziet de scheidsrechter niet.
- **Verdienste** (`src/lib/sr-verdienste.ts`): bij elke wedstrijd staat wat hij krijgt, de vergoeding plus de kilometers. Vooraf is dat een
  schatting (vogelvlucht × 1,3, heen en terug, één keer per terrein per dag, enkel met de auto); na de wedstrijd telt het blad.
- **Beschikbaarheid** (`/scheidsrechter/portaal?tab=beschikbaar`): de scheidsrechter tikt per speelweekend
  aan wanneer hij kan (za voormiddag/namiddag/avond, zo voormiddag/namiddag). Meteen bewaard. Zegt hij *kan
  niet* voor een wedstrijd die hij al kreeg, dan hoort de verantwoordelijke het.
- `/beheer/scheidsrechters`, voor de federatie of wie de functie *Scheidsrechters verdelen* kreeg
  (`/beheer/rechten`). Drie tabbladen: **Verdelen** (per wedstrijd wie kan, wie niets invulde en wie niet
  past, met de reden), **Beschikbaarheid** (iedereen naast elkaar; ook invullen voor wie belt; een
  herinnering sturen) en **Scheidsrechters** (vervoer, vertrekplaats, toegelaten terreinen, clubs en reeksen
  niet, maximum per dag). Wat niet klopt staat rood maar houdt nooit iets tegen. Twee wedstrijden na elkaar
  op hetzelfde terrein kan vanaf 75 minuten, anders 3 uur. "Vul automatisch" begint bij de wedstrijd met
  de minste kandidaten en verdeelt eerlijk. De afspraken staan bewust niet op het (publieke) officialdossier
  maar in `sr-profielen`. Code: `src/lib/scheidsrechter-planning.ts`, `src/lib/sr-beschikbaarheid.ts`.
  Bij elke wedstrijd staat of de scheidsrechter **bevestigde**. *Vraag het rond* stuurt een open wedstrijd naar
  iedereen die ze kan fluiten; wie eerst is, heeft ze.
- **Na de aanduiding** (`/scheidsrechter/portaal`): één blok per dag, met onderaan één knop voor alles wat die dag nog
  open staat (*Bevestig alle 3*). *Kan niet* vraagt welke: die komen vrij en de verantwoordelijke hoort het. Tik een
  wedstrijd aan om enkel die te bevestigen, ze door te geven aan iemand die kan, of voor de route en het blad (op de dag
  zelf staat dat al open). Bevestigen kan ook rechtstreeks op Start, op de tegel *Ik fluit*. Verhuist de wedstrijd naar een
  andere dag, dan vraagt ze vanzelf opnieuw een akkoord. Wie vijf dagen vooraf niet bevestigde, krijgt één
  herinnering. Bij de vrije wedstrijden staat eerst wat bij hem past. Regels: `src/lib/sr-aanduiding.ts`.
  Elke scheidsrechter krijgt één melding (🔔 en push) met al zijn nieuwe wedstrijden, per dag en met het uur vooraan
  (`src/lib/melding-tekst.ts`),
  en wie een wedstrijd kwijtraakt aan een collega ook — anders rijdt hij voor niets naar het terrein.
  Een nieuwe scheidsrechter voeg je toe met **Snel doen → Scheidsrechter toevoegen** (met e-mailadres
  meteen een login en een uitnodigingslink).
- `/beheer/wedstrijden`: wedstrijden verplaatsen; beide clubs, de scheidsrechter en de spelers krijgen een melding.

## 5. Wedstrijddag

Elke stap bewaakt de volgende; het wedstrijdblad volgt de wedstrijd vanzelf
(`src/lib/blad-status.ts`: vrijgegeven → *wedstrijdklaar*, gestart → *bezig*, afgelopen → *af te tekenen*).

1. **Selectie — coach** (`/opstelling/[id]`, of via "Mijn club": een coach ziet er zijn eigen ploegen).
   - Hij tikt spelers aan (eigen ploeg bovenaan, dan de vlinders, dan wie uit een lagere ploeg komt met zijn knipjes, dan wie
     nog te verdelen is). Heeft iemand een nummer dat al meespeelt, dan krijgt hij op dit blad het laagste vrije. De eerste vier staan
     op het veld, de rest op de bank. Tik er een aan voor het **rugnummer op dit blad** en de **kapitein (C)**, of
     om te wisselen van plaats.
   - Hij ziet enkel zijn eigen kant; van de tegenstander enkel of die klaar is.
   - De server aanvaardt enkel spelers van die ploeg (of een lagere ploeg van de club) die mogen spelen.
   - Tot de scheidsrechter vrijgeeft, kan de coach wijzigen. Daarna ligt de selectie vast; een speler die
     laat toekomt, zet de scheidsrechter er nog bij.
2. **Controle en vrijgave — scheidsrechter** (`/scheidsrechter/[id]`):
   - hij **controleert elke speler** op beide lijsten ("jij bent die speler, alles in orde"). Wie volgens
     het reglement niet in orde is (vergunning, medische keuring, knipjes, vastgespeeld, categorie),
     staat in het rood en komt niet op de speellijst — ook de scheidsrechter kan dat niet overschrijven,
     enkel de federatie;
   - hij bevestigt de materiële keuring;
   - dan geeft hij vrij: op zijn eigen toestel met één knop (hij is ingelogd als de scheidsrechter van deze wedstrijd), op
     een ander toestel met zijn QR of code. Dat kan pas met twee opstellingen (min. 3 spelers, reglement §4), alle
     spelers gecontroleerd en in orde, en een bevestigde keuring.
   Enkel de toegewezen (of backup-)scheidsrechter kan iets aan déze wedstrijd doen.
3. **Aantekenen — tafel** (`/scorekeeper/[id]`): kiest uit de selectie van de coach, met de rugnummers
   van het blad. Starten kan pas na de vrijgave (en niet als de wedstrijd afgelast is).
   - **Wisselen**: tik op het veld van een ploeg en dan twee spelers, in welke volgorde ook. Scoort iemand van de bank,
     dan vraagt het scherm voor wie hij erin kwam: wissel en doelpunt in één keer. Gaat de kapitein eruit, dan volgt
     meteen wie het wordt.
   - **Ongedaan** staat onderaan. Binnen de 20 seconden verdwijnt de wissel ook van het blad.
4. **Blessure** — op elk moment: 🚑 in het aantekenscherm, op de scheidsrechterspagina of bij het
   aftekenen. De scheidsrechter, de tafel, of de coach/club van die ploeg kiest de speler en omschrijft
   kort; het moment (helft, klok, stand) komt er vanzelf bij. Zie *Blessures* hieronder.
5. **Aftekenen** (`/aftekenen/[id]`), pas na het eindsignaal. De scheidsrechter doet alles op dit ene scherm; de groene
   knop brengt hem telkens naar de volgende stap:
   - **Officials** — enkel de namen die nog ontbreken.
   - **Tekenen** — beide kapiteins op zijn toestel (of met hun eigen login, of via clubstaf/coach), dan hijzelf. Elk
     scherm biedt enkel de handtekeningen aan die daar gezet mogen worden (`magTekenenVoor`). De naam van de kapitein
     komt uit de opstelling. Met zijn handtekening bevestigt de scheidsrechter ook de eindstand. Een handtekening is
     definitief. Tekent de backup-scheidsrechter (de toegewezen was er niet), dan staat zíjn naam op het blad en krijgt
     hij de vergoeding.
   - **Wie speelde** is geen stap: het volgt uit het veld, de wissels en de doelpunten (`src/lib/deelname.ts`) en komt bij
     het indienen vast op het blad, want het telt voor vastspelen en het referendum. Vergat de tafel een wissel, dan
     verbetert de scheidsrechter het bij *Kijk het blad na*. Enkel als de wedstrijd op papier eindigde, duidt hij het aan.
6. **Toch nog niet gedaan?** Zolang het blad niet ingediend is, kan de wedstrijd weer open. Alles wat na het eindsignaal
   gezet werd (handtekeningen, verbeteringen aan wie speelde) begint dan opnieuw: het gold voor een andere stand.
7. **Indienen** — kan pas als de wedstrijd afgelopen is, alle drie getekend hebben,
   en de officials volledig zijn. Daarna liggen het blad en de uitslag vast. Na de laatste
   handtekening dient het systeem zelf in.
8. **Iedereen krijgt het blad** (vroeger: de bezoekende kapitein een exemplaar, de thuisploeg een, de
   scheidsrechter het blad voor de federatie — RCVK item 23). De PDF wordt bewaard bij het blad
   (`matchsheets.pdf`, onwijzigbaar) en een melding met de link gaat naar: de staf van beide clubs, de
   federatie, de scheidsrechter(s), beide kapiteins (en hun ouders bij de jeugd) en de coaches van beide
   ploegen. Code: `src/lib/submit/index.ts` (`bladOntvangers`).

### Voorbehoud en uitsluiting (RCVK items 25, 27)

De kapitein (U12–U16: de coach) vraagt de scheidsrechter voorbehoud aan te tekenen. De scheidsrechter
noteert het op `/scheidsrechter/[id]` (blok *Voorbehoud en uitsluiting*): voor welke ploeg, wie het vraagt,
**waarover** (dat bepaalt het comité, item 25.3: inrichting, tijdopnemer, officials, leeftijd, aantekenblad of
identiteit → *sportcomité*; doelpunt, scheidsrechter afwezig of te laat, spelregels, speelduur door de
scheidsrechter → *scheidsrechterscomité*), een kort relaas, de stand en de speeltijd. Ook een **uitsluiting** komt hier (speler, reden, stand,
speeltijd). Een verkeerde regel schrappen kan tot de scheidsrechter aftekent; daarna ligt alles vast.

Na het indienen wordt **elk voorbehoud een dossier** bij de club van die ploeg, te bekrachtigen **binnen 5
werkdagen** (zaterdag, zondag en de wettelijke feestdagen tellen niet; op de laatste dag komt een herinnering). De club krijgt een melding
en antwoordt onder het blad (`/aftekenen/[id]`):
- **Bekrachtigen** met een uitgebreid relaas → het dossier gaat naar de federatie (het bord), die beslist
  zoals bij een klacht (blad heropenen of afwijzen, met toelichting).
- **Afzien** → klaar, geen kosten.
- **Niets doen** → na de termijn vervalt het voorbehoud en stelt het systeem de **75 euro administratieve
  kosten** voor (boetelijst, aanleiding *Voorbehoud niet bekrachtigd*).

Op het bord staat zo'n dossier bij *Wacht op anderen* (de club), met de termijn en het comité. Code: `src/lib/voorbehoud.ts`.

### Scheidsrechtersrapport (RCVK item 27)

Bij een voorbehoud, een uitsluiting of een wedstrijd die niet gespeeld kon worden (forfait ter plaatse) is
een rapport **verplicht**; het platform leest dat van het blad. Voor een andere onregelmatigheid vinkt de
scheidsrechter *zie scheidsrechtersrapport* aan (vóór zijn handtekening). Het blad en de PDF vermelden dan
*Zie scheidsrechtersrapport*.

De scheidsrechter maakt het rapport op `/scheidsrechter/[id]` (blok *Scheidsrechtersrapport*): waarover, het
relaas, tot 5 bijlagen (foto of PDF) en zijn naam als handtekening. Daarna verandert het niet meer; een
aanvulling is een nieuw rapport. Het gaat naar het **comité op het bord** (*Rapport lezen* opent de PDF,
*Afhandelen* met een besluit; de scheidsrechter krijgt het besluit). Enkel het comité en de scheidsrechter
lezen het rapport en de bijlagen. Is er een werkdag na het indienen nog geen rapport, dan krijgt de
scheidsrechter een herinnering; na drie werkdagen ook de federatie. Code: `src/lib/sr-rapport.ts`.

### Forfait (RCVK item 34)

Een club meldt een forfait **vooraf** op de wedstrijdpagina (*Planning → Forfait melden*): welke ploeg, en
waarom. Dat kan de staf of de coach van die ploeg, of de federatie. Meteen:
- staat het forfait op het blad en de uitslag in de stand (de andere ploeg wint, `forfaitScore`);
- horen het de tegenpartij, de scheidsrechter (*je hoeft niet te komen*), de spelers op de selectie en de federatie;
- volgt het **boetevoorstel**, volgens het **moment**: vóór vrijdag 12u van het speelweekend is *tijdig*,
  daarna *laat* (midweekwedstrijd: 24 uur vóór de aftrap). Stelt de scheidsrechter ter plaatse vast dat een
  ploeg er niet is, dan is het moment *ter plaatse*. De federatie maakt per moment een boetesoort (bv. 25 /
  50 / 75 euro); elk forfait krijgt precies één voorstel.

"Een forfait vervalt [...] als de match verplaatst wordt": verplaatst de federatie de wedstrijd (los, een
heel weekend of via een goedgekeurde aanvraag), dan vervalt een **vooraf gemeld** forfait — de wedstrijd
staat weer gepland en het boetevoorstel wordt geschrapt. Code: `src/lib/forfait.ts`.

### Uitlenen van een jeugdspeler (RCVK item 45)

Een jeugdspeler (t/m U18) kan voor één competitie bij een jeugdploeg van een andere club spelen. Op
`/club/uitleningen` (*Mijn club → Uitleningen jeugd*):
1. De **uitlenende club** kiest de speler en de ploeg, vult het adres in en tekent met haar naam. Naam,
   geboortedatum, leeftijd, categorie en de competitie (reeks + seizoen) komen in de overeenkomst.
2. De **ontvangende club** krijgt een melding, leest de overeenkomst (PDF) en tekent.
3. De **federatie** bevestigt of weigert (met reden) op het bord.

Pas na de bevestiging staat de speler op de selectielijst van die ploeg, met *uitgeleend door …*. Hij blijft
lid van zijn club; zijn ploeg verandert niet. Beide clubs, de speler (of zijn ouders) en de federatie
krijgen de overeenkomst. Intrekken kan een club zolang de federatie niet bevestigde; daarna beëindigt enkel
de federatie een uitlening. Wacht een overeenkomst drie dagen op de handtekening van de ontvangende club,
dan krijgt die een herinnering. Een speler of ploeg met een overeenkomst kan niet verwijderd worden. Code:
`src/lib/uitlening.ts`.

### Aftrap later of vroeger

Een ploeg staat in de file, er is ziekte, de vorige wedstrijd loopt uit — of de wedstrijd ervoor valt
weg en de volgende kan vroeger beginnen. Op de wedstrijdpagina of `/scheidsrechter/[id]`: reden kiezen,
+15/+30/… (of een uur), verschuiven. Dat mag de scheidsrechter, de federatie en de staf/coach van beide
clubs. De **volgende wedstrijden van die dag op hetzelfde terrein** (zelfde thuisclub) mee laten
schuiven mag enkel de thuisclub, de scheidsrechter of de federatie. Enkel dezelfde dag, max. 4 uur;
een andere dag is een verplaatsing. Iedereen hoort het: beide clubs, de scheidsrechter(s) en de spelers
op de selectie (en hun ouders). Elke wijziging staat in een logboek (`aftrap-wijzigingen`).
Code: `src/lib/aftrap.ts`.

### Als het toestel uitvalt

- **Geen internet:** elke tik wordt op het toestel bewaard en in volgorde nagestuurd (nooit dubbel).
  Wat de server weigert, staat als "niet verwerkt" in beeld met *Opnieuw* / *Weggooien*. Tikken van
  een vorige sessie (> 15 min oud) worden pas na bevestiging verstuurd.
- **Batterij leeg / gsm vastgelopen:** op een ander toestel *Overnemen*. De scheidsrechter of de federatie
  kan dat meteen; een andere aantekenaar pas na 3 minuten zonder teken van leven van het eerste toestel
  (dat stuurt elke minuut een hartslag). De stand blijft wat er op de server staat.
- **Niemand kan verder:** het **noodblad** (📝 in het aantekenscherm en op de scheidsrechterspagina) is
  een PDF met de stand, de spelers en lege regels. Achteraf geeft de federatie op de wedstrijdpagina de
  **eindstand van papier** in; wat digitaal genoteerd stond blijft staan.

### Afgelasting

Terrein onbespeelbaar of slecht weer? De scheidsrechter gelast af op `/scheidsrechter/[id]`:
reden, toelichting en **minstens één foto** van de omstandigheden. De wedstrijd blijft gepland maar kan
niet starten; de clubs en de federatie krijgen een melding. De federatie (`/beheer/afgelastingen`,
dashboard) bekijkt de foto's en **plant een nieuwe datum** (of trekt de afgelasting in); clubs en
scheidsrechter horen het. Code: `src/lib/afgelasting.ts`.

### Blessures

Een doorgegeven blessure wordt meteen:
- een **ongevalsaangifte** (gekoppeld aan wedstrijd, speler en club);
- een regel bij "Opmerkingen / kwetsuren" op het wedstrijdblad;
- een melding voor de club, de speler (en zijn ouders) en de federatie.

De speler vindt op *Mijn profiel* de **vooraf ingevulde aangifte** en een **geneeskundig getuigschrift**
voor de dokter. Hij laat ze invullen, laadt ze op en dient in. Een club kan dat voor haar speler doen
(`/ongevallen`). De federatie ziet alle dossiers (`/ongevallen`, dashboard) en handelt af of stuurt terug
met een opmerking; de cijfers staan in de statistieken (per maand, categorie en club). De formulieren
horen **binnen de acht dagen** na het ongeval bij de federatie (RCVK item 41); op dag 6 krijgen de speler (of
ouder) en de club een herinnering. Op het bord staat die
termijn bij het dossier zolang de speler de documenten nog moet bezorgen.

**Wie ziet de aangifte?** De federatie, de scheidsrechter (of zijn vervanger) van die wedstrijd, wie ze doorgaf, de
clubstaf van de speler, en de speler of zijn ouder. Een andere scheidsrechter niet. De opmerkingen op het openbare
wedstrijdblad (`/match/[id]/sheet`), in de pdf en bij het aftekenen staan er enkel voor wie bij de wedstrijd hoort, want
er staan kwetsuren met naam in.
Code: `src/lib/blessure.ts`, `src/lib/ongeval-dossier.ts`.

### Boetes en scheidsrechterskosten

Het reglement in dit project bevat geen bedragen: de federatie zet de **boetelijst** op (beheerpaneel →
Federatie → Boetelijst: omschrijving, artikel, bedrag, en of het systeem ze voorstelt bij een forfait
(per moment: tijdig, laat, ter plaatse), een wedstrijdblad dat na X dagen niet ingediend is, een aftrap
die een club zelf later zette wegens file of ziekte, een voorbehoud dat niet bekrachtigd werd (item 25), of
een goedgekeurde verplaatsing (administratieve kost, item 33)). Elke soort heeft een **doelgroep** (alle,
senioren, jeugd): zo kost een verplaatsing 20 euro bij de senioren en 10 bij de jeugd. Het systeem maakt **voorstellen**; de federatie legt op (bedrag aanpasbaar) of schrapt
op `/beheer/boetes`, of legt manueel een boete op. Pas een opgelegde boete ziet de club op
`/club/boetes`: daar meldt ze *Betaald* of *betwist* met uitleg; de federatie bevestigt, handhaaft of
vernietigt. In de instellingen kiest de federatie wie de **scheidsrechterskosten** draagt (federatie,
thuisclub of gedeeld; bij forfait de ploeg die forfait gaf); de club ziet per wedstrijd wat ze verschuldigd
is (€13 + km-vergoeding, zoals op de kwitantie). Code: `src/lib/boetes.ts`.

### Facturen en betalingen

- **Facturen aan de clubs** (`/beheer/facturen`, menu "Facturen & betalingen"). De federatie maakt met één knop
  per club een **concept** uit wat de club verschuldigd is en nog niet gefactureerd werd:
  - aansluitingen (tarief per speler met geldige vergunning en per goedgekeurd gewoon lid, per seizoen),
  - opgelegde boetes,
  - scheidsrechterskosten (volgens de instelling wie betaalt).

  Elke lijn draagt sleutels (`aansluiting:<seizoen>:<lid>`, `boete:<id>`, `scheidsrechter:<soort>:<wedstrijd>`):
  niets komt twee keer op een factuur. Een concept kan aangepast worden (lijn weg, extra lijn, ook een negatieve
  "creditlijn"), met PDF-voorbeeld.
- **Versturen**: doorlopend nummer per jaar zonder gaten (onder een Postgres-slot), een **gestructureerde
  mededeling** (+++…+++, modulo 97) en een vervaldatum na de betaaltermijn; de club krijgt een melding. Daarna
  verandert de factuur niet meer; rechtzetten = annuleren (het nummer blijft, als geannuleerd) en een nieuwe maken.
- **Betalingen zijn onveranderlijk** (collection `betalingen`, zoals de worpen). Of een factuur open, deels
  betaald, betaald of vervallen is, wordt telkens **berekend** uit de betalingen (`betaalstand` in
  `src/lib/facturatie.ts`), nooit opgeslagen. Drie manieren:
  1. **bankafschrift (CSV)**: de kolommen worden herkend aan hun kop (KBC, BNP Paribas Fortis, Belfius, ING…);
     elke binnenkomende betaling met de mededeling van een factuur wordt eraan gekoppeld. Eerst een voorbeeld,
     dan boeken; dezelfde regel telt nooit twee keer;
  2. **manueel** (cash, een betaling zonder mededeling);
  3. **online via Mollie** (Bancontact e.d.), enkel met `MOLLIE_API_KEY`. De webhook vraagt de betaling zelf op
     bij Mollie en boekt ze één keer.

  Is een factuur volledig betaald, dan worden de boetes erop afgeboekt en hoort de club het.
- **De club** (`/club/facturen`, tegel "Facturen"): wat te betalen is, met bedrag, rekening, mededeling en een
  **betaal-QR** (EPC/SEPA: de bank-app vult alles in), de PDF, en eventueel "Online betalen"; daaronder de
  eerdere facturen.
- **Opvolging**: vervallen facturen op het dashboard; de club krijgt één herinnering per week
  (`lib/termijnen.ts`). **Boekhoudexport**: CSV met per factuur totaal, betaald en open.
- **E-factuur (Peppol)**: elke verstuurde factuur ook als UBL 2.1 volgens **Peppol BIS Billing 3.0**
  (`/api/facturen/<id>/ubl`, knop "e-factuur" bij de federatie en de club) — voor een boekhoudpakket of een
  Peppol-toegangspunt. Beide partijen worden aangeduid met hun ondernemingsnummer (schema 0208): vul dat in bij de
  club (clubgegevens → Facturatie) en bij de federatie. Btw: "niet onderworpen" (categorie O, vzw zonder
  btw-nummer) of "vrijgesteld" (categorie E, met btw-nummer); laat de boekhouder kiezen. **Versturen over het
  Peppol-netwerk** vraagt een toegangspunt (access point) waar de federatie zich aansluit (bv. Hermes van de
  FOD Financiën, of een commerciële dienst); dat bestand kan er zo in. Een geannuleerde factuur wordt (nog) geen
  creditnota in UBL.
- **Instellingen** (Federatie-instellingen → Facturatie aan de clubs): naam, adres, ondernemingsnummer, IBAN, BIC,
  btw-vermelding (laat de boekhouder die invullen), betaaltermijn, tarieven van de aansluitingen.
- Code: `src/lib/facturatie.ts` (puur: mededeling, bedragen in centen, betaalstand, bankafschrift),
  `facturatie-server.ts`, `submit/pdf-factuur.ts`. Tests: `tests/unit/facturatie.unit.spec.ts`,
  `tests/int/facturatie.int.spec.ts`.

### Termijnen en herinneringen

Elke ochtend loopt `/api/cron/recap` (GitHub-workflow *Dagelijks onderhoud*, `lib/termijnen.ts`): het maakt de
boetevoorstellen (ook als niemand `/beheer/boetes` opent) en stuurt **één** herinnering per termijn naar wie
aan zet is: de club op de laatste dag om een voorbehoud te bekrachtigen, de speler en de club op dag 6 van
de 8 voor een ongevalsaangifte, de scheidsrechter na 1 werkdag zonder rapport (en de federatie na 3), en de
ontvangende club na 3 dagen zonder handtekening onder een uitlening.

## 6. Dashboard en werkplatform — federatie

Wie federatie of admin is, werkt in een **werkplatform**: een vaste zijbalk met alle tools in groepen
(Competitie, Wedstrijddag, Tucht & geld, Clubs & leden, Seizoen, Systeem), een topbalk met kruimel,
zoeken (**Ctrl+K**: typ "boete", "kaart" of "weekend" en spring naar het juiste scherm), meldingen en
het accountmenu, en daarnaast de pagina zelf. Naast een menu-item staat hoeveel er nog open staat
(klachten, boetes, te keuren leden…); groepen met openstaand werk en de groep van je huidige scherm
staan open, de rest klapt in (en dat onthoudt de browser). Op een smal scherm schuift de zijbalk uit.

`/federatie` is het **dashboard**: kerncijfers (open, dringend, deze week, wedstrijden vandaag), de
takenlijst — dringendste eerst, met per taak de knop om het meteen op te lossen (aanvragen,
wedstrijden zonder scheidsrechter, opstellingen binnen 48 uur, bladen niet ingediend, wedstrijden die
te lang live staan, clubs zonder login) —, het bord in cijfers met wat bij jou ligt, de wedstrijden
van vandaag en de aantekenmodus.

**Snel doen** (de knop **+** in de topbalk, op elke pagina): scheidsrechter toevoegen (dossier, en met
e-mailadres meteen een login met uitnodigingslink, zoals bij een clubbeheerder), een taak op het bord
zetten, een bericht aan alle clubs / scheidsrechters / coaches / de federatie (melding + push), en de
sprongen naar club aanmaken, wedstrijd verplaatsen en leden keuren. Code: `components/fed-shell/SnelMenu.tsx`,
`/api/federatie/scheidsrechters`, `/api/federatie/bericht`.

### Het bord: aanvragen & taken

`/federatie/aanvragen` toont **alles wat binnenkomt** op één bord, in vier kolommen: *Nieuw* (nog
niemand mee bezig), *In behandeling* (een collega werkt eraan), *Wacht op anderen* (de bal ligt bij een
club, speler, scheidsrechter of extern) en *Afgehandeld* (laatste 14 dagen). Erop staan
verplaatsingsaanvragen, registraties, klachten, boetes (voorstel, betwist, betaling gemeld),
ongevalsdossiers, medische kaarten, afgelastingen, inschrijvingen, scheidsrechtersrapporten, uitleningen
van jeugdspelers — en **vrije taken** die de federatie
zelf aanmaakt ("verzekeringspolis vernieuwen").

- **Slepen** = oppakken (naar *In behandeling*: jij wordt behandelaar), doorgeven (de behandelaar
  kiezen in het paneel: de collega krijgt een melding met de link), op wacht zetten (naar *Wacht op
  anderen*: op wie?) of loslaten (naar *Nieuw*).
- **Beslissen** gebeurt met de knoppen op de kaart: goedkeuren, afwijzen, opleggen, afhandelen… —
  dezelfde functies als het werkscherm van die soort, dus met dezelfde meldingen en regels. Daarom kan
  je een aanvraag **niet** naar *Afgehandeld* slepen: afgehandeld is wat de aanvraag zelf zegt.
- Per kaart: behandelaar, op wie we wachten (en waarop), deadline (te laat = rood, bovenaan), notities
  voor je collega's, en een link naar het werkscherm.
- Filters: soort, "mijn dossiers", zoeken. `?dossier=klacht:12` opent een kaart meteen (zo verwijzen de
  meldingen ernaar). In de zijbalk staat als teller wat er *nieuw* is.

Waar de staat zit, en waarom zo:

| | Waar | |
|---|---|---|
| Status van de aanvraag (open, goedgekeurd, betaald, …) | de collection van die soort | **enige bron**; het bord leest ze |
| Behandelaar, wacht op, deadline, notities | `dossiers` (`collections/Dossiers.ts`), één rij per aanvraag, pas aangemaakt bij de eerste handeling | een laag erover, nooit een tweede status |
| Vrije taak | `dossiers` met `bron: 'taak'`, eigen `afgerondOp` | bestaat enkel hier |

Code: `src/lib/aanvragen-bord.ts` (puur: kolom, knoppen, sorteren, filteren — getest),
`src/lib/federatie-aanvragen.ts` (de lijst uit alle bronnen + de knoppen uitvoeren),
`src/lib/dossiers.ts` (de laag), `/api/federatie/aanvragen`, `/api/federatie/dossiers`,
`src/app/(frontend)/federatie/aanvragen/`. **Een nieuwe soort aanvraag** voeg je toe in
`aanvragen-bord.ts` (`Bron`, `BRON_META`, `actiesVoor`) en `federatie-aanvragen.ts` (lezen + uitvoeren),
en aan de enum in `collections/Dossiers.ts` (met migratie). Wat er nog ontbreekt tegenover andere
federaties: [FEDERATIE-ROADMAP.md](FEDERATIE-ROADMAP.md).

Wie het platform krijgt, en wie niet:

| Wie | Krijgt de zijbalk? |
|---|---|
| Federatie, admin | Ja — op `/federatie`, `/beheer/*`, `/wedstrijdbladen`, `/ongevallen`, `/knipjes`, `/bekerfinale` |
| Club, coach, scheidsrechter, speler, supporter, uitgelogd | Nee: elke pagina ziet er uit zoals voorheen |
| Federatie/admin in *Bekijk als supporter* (kijkmodus) | Nee: dan zie je de site zoals een gewoon lid van je club |
| Clubluiken onder `/beheer` (`club-team`, `spelers`, `training`) | Nee, ook niet voor de federatie: dat zijn tools van een club of coach |

Code: `src/components/fed-shell/` (zijbalk, topbalk, zoekpalet, `FedShellGate` die per layout beslist
wie de shell krijgt) en `src/lib/federatie-nav.ts` (de indeling). **Een nieuwe federatietool** voeg je
toe aan `FED_NAV` — dan staat ze in de zijbalk én in Ctrl+K — en een test bewaakt dat elke tool uit
`lib/profiles.ts` er ook in staat. Heeft ze een openstaande-taak-teller nodig, laat dan de taak in
`lib/federatie-dashboard.ts` naar dezelfde `href` verwijzen. De tellers komen van
`/api/federatie/taken`. De pagina's zelf blijven ongewijzigd: de gewone `SiteHeader` trekt zich terug
zodra de shell er staat (`components/fed-shell/context.ts`). Draait de federatie daardoor ergens
nieuw, voeg dan in die luik-map een `layout.tsx` toe met `<FedShellGate>` én een `loading.tsx`
(`export { default } from '../loading'`): zonder dat laatste toont een harde laadbeurt eerst de oude
header-layout en springt de zijbalk er pas in als de pagina klaar is. Een test bewaakt dit.

## 7. Referendum — speler, speelster en belofte van het jaar

`/federatie/referendum` toont altijd maar één stap: de clubs vragen, wachten op hun namen, het stemmen volgen,
sluiten, bekendmaken (komt in de Erelijst).

1. **Clubs geven hun spelers door.** De federatie vraagt het met één tik; elke club met een ploeg in 1ste nationale
   krijgt een melding en een taak (`/club/referendum`). Vier namen bij de heren, vier bij de dames, hoeveel ploegen
   de club er ook heeft. Een club zonder account vult de federatie zelf in.
2. **Stemmen kan pas starten als elke club doorgaf.** Wie stemt, kiest de federatie per ronde: de doorgegeven spelers
   (standaard) of iedereen uit 1ste nationale. Elke stemmer krijgt een persoonlijke link per mail, en een melding als
   hij een account heeft.
3. **Volgen per speler:** verstuurd, toegekomen, geopend, gestemd, of teruggekomen. Opnieuw sturen, het mailadres
   aanpassen of de link zelf doorgeven kan per speler. Op wie iemand stemde, ziet niemand, ook de federatie niet.
4. **De stem:** 5, 4, 3, 2 en 1 punt voor vijf spelers van de eigen competitie, niet voor zichzelf en niet voor de
   eigen club. Kiezen, nakijken, indienen. **Ingediend is definitief**: de keuze verdwijnt van het scherm en komt
   nooit terug, ook niet met dezelfde link.

- Gelijke stand: meer keer 5 punten wint, dan 4, enz.
- Belofte: de beste jonger dan 21 op de peildatum. Nergens staat welke leeftijd geldt; de federatie stelt ze per
  ronde in.
- Bij het bekendmaken worden de mailadressen en de persoonlijke links gewist.

Regels: `src/lib/referendum.ts` (met de bron per regel), server: `src/lib/referendum-server.ts`. "Toegekomen" komt van
Resend; zonder `RESEND_API_KEY` vertrekt er geen mail en blijft de persoonlijke link over.

## 8. Reglement en regels — federatie

`/federatie/reglement`: het reglement is heilig.
- **Reglement:** nieuwe versie als concept, daarna "laten gelden" (de vorige gaat naar het archief).
  `/reglement` toont altijd de geldende versie.
- **Verslagen:** kleine wijzigingen, vastgehangen aan een reglementversie; toevoegen, bewerken,
  intrekken of verwijderen.
- **Regels als bouwstenen**, elk met hun bron (reglement of verslag):
  - *Vastspelen*: na X keer hoger spelen zit een speler vast in die reeks. Speler, club en coach zien
    de teller (🎟️ 2/3), de selectie blokkeert hem in een lagere ploeg.
  - *Eindronde*: zodra de gekozen reeksen uitgespeeld zijn, maakt het systeem zelf de eindronde aan
    met kalender (`/eindronde/[id]`); de federatie krijgt een melding en kan verplaatsen.

Details en aannames: [REGELS-CONFORMITEIT.md §6](REGELS-CONFORMITEIT.md).

## 9. E-mail, login en medische kaart

- Elk lid vanaf 13 jaar (instelbaar) heeft een e-mailadres. Na goedkeuring krijgt het een eigen login.
- Het lid vraagt zijn medische kaart aan vanuit *Mijn profiel*; de club kan het ook voor het lid doen.
  De aanvraag gaat naar de federatie (`/beheer/leden`); de andere partij krijgt een melding (🔔).

### Medisch attest met QR-code

- Het **medisch attest** is het formulier van de federatie (krachtbal.be → formulieren → medisch attest),
  machineleesbaar gemaakt: één A4 per lid met de gegevens al ingevuld, "Geschikt voor de krachtbalsport",
  "Mag NIET 1 categorie hoger spelen" (aankruisen i.p.v. schrappen — zonder kruisje mag de speler volgens de
  spelregels 1 categorie hoger), datumhokjes, stempel en handtekening, en het vak "Ontvangen" voor de
  federatie. Een **QR-code** (ook leesbaar eronder, bv. `KYA-RWAXQPCD`): enkel een ondertekende
  code (dossiernummer + handtekening met het server-geheim), geen naam, niet te raden of te vervalsen.
- **Twee keer dezelfde QR** (sinds dec. 2026): groot rechtsboven, en nog eens onderaan naast de drie stappen. In
  hoofdletters, zodat de link met het zwaarste foutherstel (niveau H, tot 30 % beschadigd) even grove blokjes houdt. Een
  duim, stempel, vlek of plooi op de ene: het systeem leest de andere. Ziet het ze allebei, dan weet het precies hoe het
  blad ligt, ook als er een hoek buiten beeld valt. Papieren van vroeger (één QR) blijven gelden.
- **Twee wegen** (`src/lib/attest.ts`):
  - met de **persoonlijke QR** van een lid → **rechtstreeks naar de federatie**, wie het ook inscant;
  - **blanco** → eerst **naar de club**. De clubverantwoordelijke krijgt een melding, ziet de foto op `/club/attesten` en
    zegt van wie het is (het systeem stelt het lid voor als het er maar één kan zijn). Dan pas gaat het naar de
    federatie. *Niet van ons* geeft het door zonder lid; een mislukte foto kan weg. Een blanco attest keurt nooit
    zichzelf goed. Heeft de club geen verantwoordelijke met een login, dan gaat het meteen naar de federatie. De
    federatie ziet onder *Bij de clubs* wat er nog ligt en kan het zelf afwerken (`src/lib/attest-club.ts`).
- **Elk lid heeft zijn eigen attest.** De club maakt de ledenlijst aan; het lid (en elke ouder) vindt op
  *Mijn profiel* het attest van zichzelf en van de kinderen: afdrukken (`/api/medische-kaart/pdf?ids=…`),
  laten invullen, bezorgen. De club drukt ze af voor de eigen leden, de federatie voor iedereen.
- **Blanco attest** (`/api/attest/blanco`, voor iedereen): hetzelfde blad zonder lid; het lid schrijft men er met de hand
  op. Het blad van een club (`?club=12`, op `/club/attesten` af te drukken of door te sturen) draagt haar naam en een QR
  die haar aanwijst (`/B/12`): ingescand komt het vanzelf bij haar.
- **Bezorgen zonder login**: de algemene link **`/attest`** en de QR-link **`/k/<code>`**. Twee manieren:
  1. *Neem een foto* — de camera rekent uit de QR-codes waar de vier hoeken van het blad liggen (`attest-zicht.ts`): het
     kader kleurt groen als het hele blad erin staat, hoe het ook gedraaid ligt, en dan neemt het toestel zelf de foto (het
     scherpste van vier beelden). Lamp aan bij weinig licht. Geeft de browser geen camera, dan opent één knop de gewone.
  2. *Kies een bestand* — een scan (PDF), een foto, iets wat via WhatsApp doorgestuurd werd.
  Geen QR gezien: eerst een nieuwe foto, of de code onder de QR overtypen, of zeggen dat er geen op staat (dan naam,
  geboortedatum en club). Wie zonder login oplaadt, ziet enkel "Kaat K."; meer verklapt het systeem niet. Rate limit 60
  per kwartier per IP. Ingelogd oplaadt (Mijn profiel) gebruikt dezelfde schermen.
- **Elk bestand is goed** (`src/lib/attest-bestand.ts`): een iPhone-foto (HEIC), een foto van 48 megapixel, een bestand
  zonder type. **Een hele stapel in één PDF** (`splitsAttesten`): elk blad wordt een eigen attest met enkel dat blad erin,
  lege achterkanten vallen weg. Twee attesten op één foto worden geweigerd: anders stak het attest van de ene bij de andere.
- **Automatisch goedgekeurd als alles juist staat** (`src/lib/attest.ts`): de QR van het lid op de foto, het
  hele blad in beeld en uitgelijnd, "geschikt" duidelijk aangekruist, "mag niet hoger" duidelijk (aangekruist of leeg),
  en iets in het vak van de stempel en dat van de handtekening. Dan geldt de keuring meteen (datum: wat de uploader gaf, anders vandaag) en zien het
  lid, de ouders en de club het. Al de rest gaat **ter nakijken naar de federatie** (`/beheer/attesten`, met
  teller in het menu en op het dashboard): een blanco attest dat de club aan een lid koppelde, een foto zonder QR (bv. het eigen formulier van de arts), een onduidelijk vakje,
  "geschikt" niet aangekruist. De federatie koppelt het lid, zet de datum en keurt goed, of keurt af met een
  reden. Telkens een melding aan het lid, de ouders en de club; wie zonder login een e-mailadres gaf, een mail.
  Een attest dat wacht, raakt een eerder goedgekeurd attest niet aan. Keurt de federatie een registratie goed,
  dan ook het attest dat erbij lag.
- **Het lezen**: de QR's met ZXing (WebAssembly, van onze eigen server) in een reeks pogingen, van gewoon tot opgehaald
  contrast, met jsQR als laatste (`medische-kaart-scan.ts`); een PDF blad per blad getekend met PDFium. Daarna
  (`medische-kaart-lezen.ts`): QR (van wie) → de vier hoekmerken (alle volle zwarte
  vierkanten; per hoek het dichtste bij wat de QR voorspelt) → de foto rechtrekenen → elk vakje nog eens
  lokaal opzoeken aan zijn gedrukte kader (tot 4 mm ernaast: een blad dat bol ligt, gevouwen is of in de hand
  gehouden wordt) → inkt tegenover het papier ernaast (ook met schaduw). Vindt het een kader niet, dan zegt
  het niets over dat vakje (twijfel → nakijken). Getest op: scheef tot 25°, 1 cm bol over alle hoeken,
  schuin gefotografeerd, wazig, zwak licht met ruis, WhatsApp (1600 px, twee keer zwaar gecomprimeerd) en
  combinaties; lege vakjes worden nooit als kruisje gelezen. "Mag niet hoger" aangekruist → het doktersverbod
  staat meteen in het dossier (nooit vanzelf opgeheven). De maten staan op één plek
  (`src/lib/medische-kaart-layout.ts`) voor de PDF, de lezer én het camerakader.
- **Geldigheid**: één competitieseizoen — de keuring geldt tot 30 juni van het seizoen waarin ze gebeurde
  (`keuringGeldig` in `src/lib/registratie.ts`, seizoen vanaf 1 juli). Vanaf 1 juni "verloopt binnenkort"
  voor iedereen: dan is een attest voor het volgende seizoen nodig.
- Code: `src/lib/attest.ts` (wanneer goed), `attest-server.ts` (opslaan, beslissen, publiek, wachtrij),
  `attest-club.ts` (blanco bij de club), `medische-kaart-code.ts`, `medische-kaart-scan.ts` (QR uit foto of PDF),
  `medische-kaart-server.ts` (wie mag wat, een stapel opladen), `submit/pdf-medische-kaart.ts`,
  `src/components/AttestBezorgen.tsx` en `AttestCamera.tsx`. Tests: `tests/int/attest-club.int.spec.ts`, `tests/unit/attest.unit.spec.ts`,
  `medische-kaart-lezen.unit.spec.ts`, `medische-kaart-qr.unit.spec.ts`, `tests/int/medische-kaart-qr.int.spec.ts`.

### Ledenfiche, lidmaatschap en verzekerden

- **Ledenfiche** (`/lid/<id>`, vanuit *Mijn profiel*, de ledenlijst van de club (knop "📇 fiche") en het dossier
  bij de federatie): adres, telefoon, nationaliteit, noodcontact en toestemmingen (foto's/video, nieuwsbrief, met
  de datum waarop ze gegeven werden). Het lid zelf en elke ouder houden ze bij; de staf van de club en de
  federatie ook. De scheidsrechter ziet ze niet (enkel de geboortedatum, voor de categorie). Bewust **geen
  rijksregisternummer**: dat mag in België enkel verwerkt worden met een wettelijke machtiging.
- **Lidmaatschap per seizoen** (collection `lidmaatschappen`): aangesloten = actief en goedgekeurd (speler met
  geldige vergunning, of goedgekeurd gewoon lid). Elke dag (en bij het openen van de lijst) wordt vastgelegd wie
  aangesloten is, bij welke club, vanaf wanneer; wie stopt of van club verandert, krijgt een einddatum maar
  blijft in de lijst van dat seizoen. Zo blijft de lijst van een voorbij seizoen dezelfde.
- **Verzekerden** (`/beheer/verzekerden`): per seizoen, per club, of enkel wie aansloot sinds een datum (de
  aanvullingen voor de verzekeraar), met CSV-export (naam, geboortedatum, adres, club, soort, vanaf, tot).
- **Documenten per lid** (op de ledenfiche): het formulier van de mutualiteit, een identiteitskaart, een
  toestemming… Enkel de federatie, de club en het lid of de ouders zien ze; de club kan een document verbergen
  voor het lid (interne nota). Een lid verwijdert enkel wat het zelf opliet; de club hoort het als een lid iets
  oplaadt.
- **Attest van lidmaatschap** (PDF, op de ledenfiche): voor de mutualiteit (terugbetaling van het lidgeld) of de
  werkgever. De federatie verklaart de aansluiting; de club vult het ontvangen lidgeld in, tekent en stempelt.
- Code: `src/lib/ledenfiche.ts`, `lidmaatschap.ts`, `lid-documenten.ts`, `submit/pdf-attest-lidmaatschap.ts`.
  Tests: `tests/unit/ledenfiche-peppol.unit.spec.ts`, `tests/int/ledenfiche.int.spec.ts`.

### Ouders van jeugdspelers

- De club vult bij een jeugdspeler het **e-mailadres van één of twee ouders** in (`/club/leden`:
  `ouderEmail`, `ouder2Email`). Elk van die accounts krijgt het kind meteen (niet pas na goedkeuring);
  bestaat het nog niet, dan wordt het aangemaakt en krijgt de ouder een uitnodiging (of geeft de
  clubbeheerder de link door: knop "👪 ouder"). Beide ouders hebben dezelfde toegang.
- Op *Mijn profiel* ziet de ouder het **dossier van elk kind**: status, keuring, hoe het met het medisch attest
  staat (goedgekeurd, bij de federatie, afgekeurd met reden). Hij **drukt er het attest af** (met de QR van dat
  kind) en **bezorgt het** (camera met kader of bestand). De club krijgt telkens een melding.
- De club kan ook bij de ouder beginnen: *Nieuw lid* → *Ouder*, het kind zoeken en aantikken (`ouderOpslaan`). Onder *Ouders*
  staat wie van wie is; een volwassen lid kan op zijn eigen fiche aan zijn kinderen gekoppeld worden.
- Verandert de club het adres, dan ziet de vorige ouder het dossier niet meer. Een ouder kan zichzelf
  niet aan een kind koppelen: enkel de club (via het adres) of de federatie (`Users.kinderen`).
- Code: `src/lib/ouders.ts`, `src/lib/medische-kaart.ts` (`keuringInvoeren`), `/api/medische-kaart/keuring`.

## Online inschrijven en lidgeld van de club

- **Lid worden** (`/inschrijven/[club]`, publiek, enkel als de club het openzet): maakt een aanvraag. De clubstaf
  kiest op `/club/nieuwe-leden` een ploeg en keurt goed; pas dan bestaat het lid, krijgt de ouder een login en
  staat het lidgeld klaar. Een behandelde of geweigerde aanvraag wordt gewist.
- **Lidgeld** (`/club/lidgeld`, clubstaf): tarief per leeftijd, 1 tot 6 maandelijkse schijven, de eigen rekening
  van de club. Zonder geboortedatum telt de categorie van de ploeg. Of iemand betaald heeft, wordt altijd berekend
  uit de betalingen (`src/lib/lidgeld.ts`), nooit opgeslagen.
- **Betalen**: lid of ouder ziet op `/hub` het bedrag met betaal-QR en gestructureerde mededeling. Een
  bankafschrift (CSV) boekt op die mededeling, nooit dubbel. Cash of een overschrijving boekt de staf zelf.
- **Herinneren**: één keer per schijf na de vervaldag (dagelijkse cron), of met de knop.
- De federatie ziet het lidgeld van een club niet. Dit staat los van de facturen van de federatie aan de clubs.

- **Het formulier** vraagt ook de ouder (naam, telefoon, e-mail, eventueel een tweede), waar iemand wil **helpen** en
  een opmerking. De categorie volgt uit de geboortedatum.
- **Toeslag bij laat betalen** (hoogstens twee data): enkel voor wie op die dag een vervallen bedrag open had staan. Wie
  op schema betaalt of pas later lid werd, betaalt niets extra. De data liggen vast zodra het lidgeld klaarstaat.
  Een apart tarief geldt voor jeugdspelers die hier op **uitleenbasis** spelen.
- **Bestaande leden: "Blijf je?"** (`/club/verlengen`). De club stelt de vraag voor een seizoen, tot een datum. Lid of
  ouder tikt ja of nee op Start, kijkt zijn gegevens na en zegt waar hij wil helpen. De club ziet wie blijft, wie stopt
  en wie nog niets zei, en vult in voor wie belt. Vijf dagen vooraf gaat er één herinnering uit. Wie stopt, krijgt geen
  lidgeld. Code: `src/lib/verlengen.ts`.

## Wat een ploeg onderling regelt

- **Trainingen in "Kom je?"**: de coach zet vaste uren (of één losse training) op `/club/wie-komt`. De trainingen
  worden daaruit berekend, enkel de antwoorden worden bewaard. Eén training aflassen verwittigt de ploeg.
  Code: `src/lib/training-komt.ts`.
- **Vervoer**: bij een uitwedstrijd zegt iemand van de ploeg hoeveel plaatsen hij heeft; een ouder zet zichzelf of
  zijn kind erbij. Nooit meer dan er plaats is, nooit in twee auto's; wie "nee" antwoordt, geeft zijn plaats vrij.
- **Taken**: wie de ploeg leidt zet er klaar (kantine, tafel…), ouders en spelers nemen er een. Vervoer en taken
  staan op `/hub` en op `/club/wie-komt`. Namen ziet enkel wie bij de ploeg hoort. Code: `src/lib/samen.ts`.
- **Feedback** (`/club/feedback`): een compliment of tip voor één speler. Zien: de speler, zijn ouders en wie zijn
  ploeg leidt. Andere spelers en de federatie niet. Code: `src/lib/feedback.ts`.
- **Materiaal** (`/club/materiaal`): wat er is, wat vrij is en wie wat meekreeg. Code: `src/lib/materiaal.ts`.

## Velden per club

Het aantal velden (1 tot 6) staat bij de club en nergens anders. De club zet het bij *Komende wedstrijden* of in de
seizoensinschrijving; de federatie bij *Clubs & logins* of in de verdeling van de scheidsrechters. De kalenderplanner
en de scheidsrechtersverdeling lezen dezelfde waarde. Op `/beheer/scheidsrechters` staan de wedstrijden per terrein
en per veld; tik op een veld om te zien wie hoeveel wedstrijden na elkaar kan nemen. Welke wedstrijd op welk veld
valt, wordt berekend uit de aftrapuren (minstens 75 minuten ertussen) en niet bewaard. Code: `src/lib/velden.ts`.

## Wie hoort wat bij een wedstrijd

Verplaatst, afgelast, een ander uur of forfait: één lijst (`betrokkenen` in `src/lib/aftrap.ts`) beslist wie het hoort.
Dat zijn de staf van beide clubs, de scheidsrechter, en de spelers van beide ploegen met hun ouders.
De samenhang over de modules staat getest in `tests/int/samenhang.int.spec.ts`.

## Info over de sport en de federatie

- **De sport** (`/krachtbal`): zes bewegende taferelen op het veld, de twee worpen en de bal per leeftijd. De cijfers
  komen uit dezelfde modules als de live telling (`categories.ts`, `balgewicht.ts`). Code: `src/lib/spel-uitleg.ts`.
- **Test je kennis** (`/krachtbal/quiz`): tien vragen, beginner of kenner. Een regel gewijzigd? Pas ook de vraag aan in
  `src/lib/quiz.ts`. De beste score staat enkel op het toestel zelf.
- **Infopagina's** (`/info`): opleidingen, ethisch sporten, Jeugdsportfonds, tarieven… Elke pagina heeft een
  standaardtekst in `src/lib/paginas.ts`; past de federatie ze aan op `/beheer/paginas`, dan geldt haar tekst.
- **Contact** (`/contact`): het secretariaat (global `secretariaat`).
- Tekst die iemand schreef gaat altijd door `src/lib/tekst-html.ts`: lichte opmaak, nooit rauwe HTML.

## Tucht (RVIO art. 7 en 13 tot 23)

- **Een uitsluiting op het blad opent vanzelf een zaak** (`tuchtOpenen`, na het indienen); de federatie opent er ook
  zelf een (`/beheer/tucht`). Speler, ouder en club krijgen een melding en doen hun verhaal op `/tucht`.
- **Volgorde**: uitnodigen (minstens vijf werkdagen vooraf) → zitting → beslissen, met motivering. Twee keer niet
  verschenen: dan mag het zonder. Na één keer kan "geschorst tot verschijnen". Wie bij een betrokken club hoort,
  beslist niet mee. Zonder gevolg afsluiten mag altijd.
- **Een schorsing blokkeert de opstelling** (`schorsingenVoor` in `matchsheet-data.ts`). Ze wordt telkens afgeleid uit
  de zaak en de kalender en staat nergens apart: een speeldag is een weekend waarin de eigen ploeg speelt. Wie
  uitgesloten werd, speelt dat weekend ook niet meer (RCVK item 29.2).
- **Beroep** binnen vijf werkdagen (beker drie), daarna cassatie. Beroep schort op, behalve bij drie maanden of meer en
  bij uitsluiting. De tijd tijdens het beroep telt niet als uitgezeten.
- Code: `src/lib/tucht.ts` (regels), `src/lib/tucht-server.ts`.

## Clubwissel

De nieuwe club vraagt hem aan op `/club/wissels` met volledige naam en geboortedatum. In juni zegt de speler zelf op
(decreet van 24 juli 1996), daarbuiten geeft de vorige club vrij. De federatie bevestigt op het bord; de speler
verhuist met zijn dossier en knipjes. Code: `src/lib/clubwissel.ts`, `src/lib/clubwissel-server.ts`.

## Ledenbestand inlezen

`/beheer/ledenbestand`: een Excel- of CSV-bestand met alle leden in één keer. Eerst een overzicht (nieuw, gewijzigd,
nog te kiezen club), dan pas inlezen. De nieuwe leden zijn met één knop weer weg. Code: `src/lib/ledenbestand.ts`.

## Seizoen afsluiten

`/beheer/seizoen`: per reeks kampioen, stijgers en dalers, met testwedstrijd bij gelijke stand (RVIO art. 28 en 29).
Vastleggen zet de kampioenen in de erelijst; doorschuiven zet de ploegen in hun nieuwe reeks. Het klassement telt per
seizoen en is achteraf terug te kijken. Code: `src/lib/seizoen.ts`, `src/lib/standings.ts`.

## Opleiding en brevet van scheidsrechters (RVIO art. 6.3, 40, 44.3)

`/beheer/opleiding`: theorie → praktijk → stage → brevet. Een begeleider beoordeelt de stagewedstrijden vanuit zijn
portaal (tab *Dossier*). Het reglement noemt geen aantal stagewedstrijden: standaard drie, per kandidaat te wijzigen.
Wie nog geen examen heeft, inactief is of geen vergunning heeft, staat bij het verdelen op *kan niet*. Scheidsrechters
zonder dossier hadden hun brevet al. *Clubs* toont wie geen actieve scheidsrechter heeft (art. 23.3).
Code: `src/lib/sr-loopbaan.ts`, `src/lib/sr-loopbaan-server.ts`.

## Algemene vergadering (Statuten art. 9 tot 16)

- `/algemene-vergadering`: agenda, oproep (minstens 15 dagen vooraf), aan de deur, stemmen op de gsm, register als PDF.
  De werkende leden komen vanzelf uit de clubs met een ploeg en de comités; aanpassen kan tot de oproep.
- **Quorum en meerderheid** rekenen mee: de helft, of twee derde voor statuten, uitsluiting en ontbinding; vier vijfde
  voor het doel. Haalt een statutenwijziging geen quorum, dan plant de federatie een tweede vergadering.
- **Volmacht**: hoogstens één per persoon. **Geheim** over personen: het systeem bewaart enkel wie stemde en het totaal.
- Een stemming met handopsteken of op papier vul je in als telling. Bij gelijke stemmen beslist de voorzitter.
- Bij het sluiten staan verkozenen vanzelf in hun comité; het jaar *Sinds* bepaalt wanneer het mandaat afloopt (4 jaar).
- Code: `src/lib/algemene-vergadering.ts` (regels), `src/lib/algemene-vergadering-server.ts`.

## Alles downloaden

`/beheer/export` geeft alle gegevens van de federatie als één zip met CSV-bestanden (`src/lib/federatie-export.ts`).
Een nieuwe collection gaat er pas in als je ze daar zelf bij zet. Niet erin: wachtwoorden, privéberichten, training en
voeding, privé-analyses en medische stukken. Die laatste geef je bij een overdracht apart en versleuteld.

## Vergaderingen, verslagen en documenten

- **Comités** (`/beheer/comites`): de vaste lijst staat in `src/lib/organen.ts`; de federatie vult in wie erin zit en
  koppelt een account met zijn e-mailadres. Wie zo gekoppeld is, hoort bij de vergaderingen van dat comité, ook zonder
  andere rechten. De namen staan op `/contact`, tenzij het comité op "Niet publiek" staat.
- **Vergaderingen** (`/vergaderingen`): van een comité of van een club (haar staf). Eén scherm voor agenda, aanwezigen,
  verslag, beslissingen en taken; alles bewaart zichzelf en twee mensen kunnen samen schrijven. Een open taak komt bij
  de volgende vergadering vanzelf terug tot ze klaar is. Code: `src/lib/vergaderingen-server.ts`.
- **Verslag klaar**: kies wie het leest (enkel wij, alle clubs of de leden, iedereen). Die mensen krijgen een melding en
  de PDF. Aanpassen kan daarna enkel na *Heropen*.
- **Documenten** (`/documenten`): verslagen, formulieren, reglementen en folders op één plek, met dezelfde keuze wie wat
  ziet (`magZien` in `src/lib/documenten.ts`). Wat van een club is, ziet de federatie niet, tenzij het voor iedereen is.
- **Overnemen van krachtbal.be**: de knop neemt formulieren, folders, reglementen en alle verslagen sinds 2020-2021 over.
  Het bestand zelf wordt opgehaald bij de eerste keer openen en blijft dan hier staan. Daarna kijkt de dagelijkse taak
  (`/api/cron/recap`) elke dag of er nieuwe verslagen zijn. Verbergen blijft verborgen.

## Nieuws en nieuwsbrief

- **Nieuws schrijven** (`/redactie`): de federatie voor zichzelf, de clubstaf voor haar club. Een club raakt nooit aan
  het nieuws van een ander, ook niet via het beheerpaneel. De federatie kan bij elk bericht ingrijpen, want het staat op
  de gedeelde nieuwspagina.
- **Nieuwsbrief** (`/redactie/nieuwsbrief`): blokken met tekst, nieuws, uitslagen, komende wedstrijden en knoppen. Een
  nieuwe brief staat al klaar met het nieuws sinds de vorige. Tot hij vertrekt, wordt de inhoud telkens vers ingevuld;
  daarna ligt hij vast en staat hij in het archief op `/nieuwsbrief`.
- **Versturen** gebeurt in partijen van 100, elk zijn eigen mail. Stopt het onderweg (daglimiet, verbinding), dan gaat de
  knop *Verder* of de dagelijkse taak verder waar het stopte, zonder dubbels. Code: `src/lib/nieuwsbrief-server.ts`.
- **Lezers**: wie zijn eigen accountadres gebruikt is meteen ingeschreven; anders volgt een mail met een bevestigknop.
  Een bestaande lijst plakken kan, enkel voor wie de brief zelf vroeg. Wie zich uitschreef, komt er zo niet meer bij.
  De lijst van een club ziet enkel die club.
- **Mail koppelen**: `RESEND_API_KEY` en `PLATFORM_MAIL_FROM` (zie `.env.example`). Zonder kan een brief enkel online.

## Agenda en bestellen

- **Agenda** (`/agenda`, openbaar): instaptornooien, opleidingen en activiteiten. De federatie en elke club zetten er
  hun eigen dingen in; niemand beheert die van een ander.
- **Inschrijven**: per club met aantal ploegen (U8, U10, U12) of per persoon. Is het vol, dan komt men op de wachtlijst;
  valt er iemand weg, dan schuift de volgende door en krijgt die een melding. Wie erbij is, wordt telkens berekend uit
  de volgorde van inschrijven en nooit apart bewaard. Sluit standaard een week vooraf (instap) of de dag ervoor.
- **Wijzigt dag, uur of plaats, of gaat het niet door**: wie ingeschreven is krijgt een melding. De dag ervoor komt er
  een herinnering (dagelijkse taak `/api/cron/recap`).
- **krachtbal.be**: de knop haalt de instaptornooien van de oude site, de dagelijkse taak ook. Wat hier aangepast of
  verwijderd is, blijft zo.
- **Ballen bestellen** (`/bestellen`, openbaar): afhalen of verzenden. Een club bestelt op factuur; anderen krijgen de
  overschrijving met QR-code. De prijs komt altijd van de server.
- **Bestellingen afwerken** (`/beheer/bestellingen`): klaar of verzonden (de besteller krijgt bericht), betaald, factuur
  als concept bij *Facturen*, en de prijzen en voorraad. Code: `src/lib/agenda-server.ts`, `src/lib/winkel-server.ts`.

## Clubs samenvoegen

Staat een club dubbel, dan verhuist alles van de ene naar de andere (leden, facturen, ongevallen, documenten,
bestellingen …) voor de dubbele verdwijnt. Welke velden naar een club wijzen, komt uit de databankindeling zelf: een
nieuwe collectie verhuist vanzelf mee, zolang haar veld bovenaan staat en niet in een groep of lijst (een test kijkt dat
na). Bevat een unieke sleutel het clubnummer, zet hem dan bij `SLEUTELS` in `src/lib/clubs-samenvoegen.ts`.
