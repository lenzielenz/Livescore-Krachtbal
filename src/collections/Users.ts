import type { CollectionConfig, FieldHook } from 'payload'

import { CLUB_FUNCTIE_OPTIONS } from '../lib/club-functies'
import { fieldIsFederation, ROLE_OPTIONS, hasRole, isAdmin, isFederationLevel } from '../lib/access'

/** Rollen die rechten binnen één club geven — wie ze draagt, wisselt niet zelf van club. */
const CLUBROLLEN = new Set(['club-beheerder', 'club-medewerker'])
import { leesClubUit } from '../lib/club-rechten-server'
import { lidVanGekozenClub } from '../lib/clublid'
import { neemWachtendeFuncties } from '../lib/lid-functies'
import { POSITION_OPTIONS } from '../lib/positions'

// Eerste gebruiker (bij lege database) wordt automatisch admin; daarna erft de waarde
// die de admin instelt.
const ensureFirstUserAdmin: FieldHook = async ({ req, operation, value }) => {
  if (operation !== 'create') return value
  const existing = await req.payload.count({ collection: 'users' })
  if (existing.totalDocs === 0) return ['admin']
  return value && Array.isArray(value) && value.length > 0 ? value : ['scorekeeper']
}

const idVan = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Gebruiker', plural: 'Gebruikers' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'roles', 'club'],
    group: 'Beheer',
  },
  // De sessie moet een kantineavond overleven — en een uitrol.
  //
  // Payload's standaard is 7200 seconden: twee uur. Wie het kantinescherm 's middags klaarzet,
  // is tegen de tweede helft uitgelogd, en dat merk je pas wanneer je de pagina herlaadt — bv.
  // net na een update. Vandaar dat het lang leek alsof de uitrol je uitlogde; de uitrol doet
  // dat niet, de klok deed het.
  //
  // Dertig dagen kan hier veilig omdat Payload de sessies in de database bijhoudt
  // (`useSessions` staat standaard aan): uitloggen verwijdert de sessie écht, en een gestolen
  // cookie is met één uitlog-actie waardeloos. Zou de token alleen op zijn handtekening
  // vertrouwen, dan was dertig dagen wél roekeloos.
  auth: {
    tokenExpiration: 60 * 60 * 24 * 30,
  },
  hooks: {
    // Wie een club koos, is er lid van (lib/clublid.ts). Een lid zonder login kan al een functie gekregen hebben: die
    // krijgt zijn account zodra het eraan hangt.
    beforeChange: [lidVanGekozenClub, neemWachtendeFuncties],
    // Een verwijderde gebruiker mag geen verweesde analyse-entiteiten achterlaten. Clubs/ploegen/
    // spelers hebben bewust geen DB-FK op analyse_owner_id (zie migratie 20260609_260000 — vermijdt
    // deploy-locks), dus we maken ze hier op app-niveau eigenaarloos — analoog aan de ON DELETE SET
    // NULL die matches.analyse_owner_id wél via z'n FK krijgt. Zo blijft het model consistent.
    beforeDelete: [
      async ({ req, id }) => {
        await req.payload.delete({ collection: 'borden', where: { and: [{ user: { equals: id } }, { soort: { equals: 'eigen' } }] }, overrideAccess: true, req })
        for (const collection of ['clubs', 'teams', 'players'] as const) {
          await req.payload
            .update({ collection, where: { analyseOwner: { equals: id } }, data: { analyseOwner: null }, overrideAccess: true })
            .catch(() => {})
        }
      },
    ],
    // Houd de inverses van "analyse delen met" bij op de ONTVANGER (analyseToegangTot voor
    // kijkers, analyseBewerkTot voor meedoeners), zodat de analyse-queries de gedeelde eigenaars
    // rechtstreeks uit het ingelogde user-object kunnen lezen (geen extra opzoeking per pagina).
    // De nestede updates wijzigen de bronvelden niet, dus deze hook loopt daarbij meteen leeg
    // (geen oneindige lus).
    // BELANGRIJK: geef `req` door aan élke nestede operatie. Zonder req draait de nestede update
    // in een eigen transactie, en die blokkeert op Postgres: de FK-check op users_rels wil een
    // lock op de rij van de deler, die nog vast zit in de open buitenste transactie → wederzijds
    // wachten tot de lock-timeout ("Failed query" bij het bewaren, inverses nooit geschreven).
    //
    // ÉN: de inverse-sync schrijft naar de users-collectie VANUIT de afterChange van users zelf.
    // Elke nestede users-update triggert deze hook dus opnieuw. Zonder rem cascadeert dat (zeker bij
    // een account met analyse-deelrelaties): het formulier blijft "Submitting…" hangen. Daarom een
    // re-entrancy-guard via `req.context`: de nestede updates zetten een vlag waardoor deze hook bij
    // hen meteen leeg terugkeert. Eén niveau diep volstaat — de doel-velden zijn dan al bijgewerkt.
    afterChange: [
      // Wie hier aan een scheidsrechtersdossier gekoppeld wordt, moet ook vanuit dat dossier te vinden zijn:
      // aanduidingen en herinneringen zoeken het account langs die kant (de omgekeerde hook staat in Officials.ts;
      // die stopt vanzelf zodra beide kanten kloppen).
      async ({ doc, previousDoc, req }) => {
        const nu = idVan((doc as { official?: unknown }).official)
        const vroeger = idVan((previousDoc as { official?: unknown } | undefined)?.official)
        if (nu === vroeger) return
        const me = Number(doc.id)
        if (nu != null) {
          const o = await req.payload.findByID({ collection: 'officials', id: nu, depth: 0, disableErrors: true, overrideAccess: true, req })
          if (o && idVan(o.user) == null) await req.payload.update({ collection: 'officials', id: nu, data: { user: me }, overrideAccess: true, req })
        }
        if (vroeger != null) {
          const o = await req.payload.findByID({ collection: 'officials', id: vroeger, depth: 0, disableErrors: true, overrideAccess: true, req })
          if (o && idVan(o.user) === me) await req.payload.update({ collection: 'officials', id: vroeger, data: { user: null }, overrideAccess: true, req })
        }
      },
      async ({ doc, previousDoc, req }) => {
        if ((req.context as { skipAnalyseInverse?: boolean } | undefined)?.skipAnalyseInverse) return
        const ids = (v: unknown): number[] =>
          Array.isArray(v)
            ? v
                .map((x) => Number(x && typeof x === 'object' ? (x as { id?: unknown }).id : x))
                .filter((n) => Number.isFinite(n) && n > 0)
            : []
        const me = Number((doc as { id: number | string }).id)
        const paren: { bron: string; doel: string }[] = [
          { bron: 'analyseDeeltMet', doel: 'analyseToegangTot' },
          { bron: 'analyseDeeltBewerkMet', doel: 'analyseBewerkTot' },
        ]
        for (const { bron, doel } of paren) {
          const voor = ids((previousDoc as Record<string, unknown> | undefined)?.[bron])
          const na = ids((doc as unknown as Record<string, unknown>)[bron])
          const erbij = na.filter((x) => !voor.includes(x))
          const eraf = voor.filter((x) => !na.includes(x))
          if (!erbij.length && !eraf.length) continue
          for (const uid of [...erbij, ...eraf]) {
            const u = await req.payload.findByID({ collection: 'users', id: uid, depth: 0, req }).catch(() => null)
            if (!u) continue
            const huidig = ids((u as unknown as Record<string, unknown>)[doel])
            const nieuw = erbij.includes(uid)
              ? huidig.includes(me)
                ? null
                : [...huidig, me]
              : huidig.includes(me)
                ? huidig.filter((x) => x !== me)
                : null
            if (nieuw) {
              await req.payload
                .update({ collection: 'users', id: uid, data: { [doel]: nieuw }, overrideAccess: true, req, context: { skipAnalyseInverse: true } })
                .catch(() => {})
            }
          }
        }
      },
    ],
  },
  access: {
    // Alleen admins beheren gebruikers; de eerste gebruiker mag aangemaakt worden bij lege db.
    create: isAdmin,
    // Privacy: enkel admin/federatie ziet álle accounts; een gewone gebruiker enkel zichzelf
    // (zodat /me en eigen profiel blijven werken, maar niemand andermans e-mails kan opvragen).
    read: ({ req }) => {
      if (isFederationLevel(req.user)) return true
      if (req.user) return { id: { equals: req.user.id } }
      return false
    },
    update: ({ req, id }) => hasRole(req.user, 'admin') || req.user?.id === id,
    delete: isAdmin,
  },
  fields: [
    {
      // Inloggen met Google, Microsoft of Apple (lib/oauth.ts, lib/oauth-login.ts): welke externe accounts
      // aan dit account gekoppeld zijn. Sleutel = 'dienst:sub' (het vaste id bij die dienst). Enkel de
      // server schrijft dit; de gebruiker zelf en de admin zien het.
      name: 'oauthIdentiteiten',
      label: 'Inloggen via',
      type: 'array',
      access: { create: () => false, update: () => false },
      admin: { readOnly: true, initCollapsed: true },
      fields: [
        { name: 'sleutel', type: 'text', required: true, index: true },
        { name: 'dienst', type: 'select', required: true, options: [{ label: 'Google', value: 'google' }, { label: 'Microsoft', value: 'microsoft' }, { label: 'Apple', value: 'apple' }] },
        { name: 'email', type: 'text' },
        { name: 'gekoppeldOp', type: 'date' },
      ],
    },
    {
      name: 'name',
      label: 'Naam',
      type: 'text',
    },
    {
      name: 'roles',
      label: 'Rollen / rechten',
      type: 'select',
      hasMany: true,
      options: [...ROLE_OPTIONS],
      defaultValue: ['scorekeeper'],
      admin: {
        description:
          'Elke rol geeft eigen rechten. Hiërarchie: Admin (volledige toegang, beheert gebruikers) staat boven Federatie (beheert competitie/vergunningen). Supporters registreren zichzelf; enkel een admin kent hier hogere rollen toe.',
      },
      // Enkel admins mogen rollen wijzigen.
      access: {
        update: ({ req }) => hasRole(req.user, 'admin'),
      },
      hooks: {
        beforeChange: [ensureFirstUserAdmin],
      },
    },
    {
      // De club waar deze gebruiker bij hoort. Wie er een kiest (bij registratie of op zijn profiel), is er
      // meteen lid van; voor een club-beheerder bepaalt ze de toegang tot leden en opstellingen
      // (WEDSTRIJDBLAD-PROMPT §Rollen).
      name: 'club',
      label: 'Club',
      type: 'relationship',
      relationTo: 'clubs',
      admin: {
        description: 'De eigen club. Wie er een kiest, is er lid van; een club-beheerder beheert ze.',
      },
      // Je kiest zelf je club. Wie een clubrol draagt (beheerder/medewerker), mag
      // niet zelf van club wisselen: anders "verhuist" hij zich naar een andere club en krijgt
      // hij daar de rechten (leden, opstellingen, herstellinks). Enkel admin/federatie zet dat.
      access: {
        update: ({ req, doc }) => {
          if (isFederationLevel(req.user)) return true
          const rollen = (doc as { roles?: string[] } | undefined)?.roles ?? []
          return !rollen.some((r) => CLUBROLLEN.has(r))
        },
      },
    },
    {
      // Eigen rol binnen de club: puur informatief voor speler/supporter/bestuur, maar bepalend
      // voor "coach" — die duidt op "Mijn profiel" niet één ploeg aan (het veld `team` hieronder)
      // maar meteen meerdere (myTeams verderop, hergebruikt van de bestaande "Mijn club"-focus),
      // en al die wedstrijden krijgen dan samen de highlight op het live-bord.
      name: 'functie',
      label: 'Mijn functie',
      type: 'select',
      options: [
        { label: 'Speler', value: 'speler' },
        { label: 'Coach / trainer', value: 'coach' },
        { label: 'Supporter / ouder', value: 'supporter' },
        { label: 'Bestuur', value: 'bestuur' },
      ],
      admin: {
        description: 'Je rol binnen je club. Als coach duid je meteen meerdere ploegen aan — al hun wedstrijden krijgen dan de highlight op het live-bord.',
      },
    },
    {
      // Eigen ploeg binnen de gekozen club (optioneel): voedt de lichte highlight op het live-bord
      // (LiveBoard) zodat je eigen wedstrijd meteen opvalt tussen alle andere. Enkel relevant als
      // `functie` niet 'coach' is — een coach kiest via `myTeams` hieronder in de plaats (meerdere
      // ploegen ineens). Zelfbeheerd via "Mijn profiel".
      name: 'team',
      label: 'Mijn ploeg',
      type: 'relationship',
      relationTo: 'teams',
      admin: {
        description: 'Eigen ploeg binnen de gekozen club — highlight haar wedstrijden op het live-bord. De gebruiker stelt dit zelf in via "Mijn profiel".',
      },
    },
    {
      // Functies die de CLUB toekent (lib/club-functies.ts) — anders dan `functie` hierboven, die de
      // gebruiker zelf invult en nergens rechten geeft. Meerdere tegelijk (een speler kan ook coach
      // zijn). Coach/trainer krijgen rechten op de ploegen in `functieTeams`; de
      // jeugdverantwoordelijke op alle jeugdploegen van de club. Enkel via /api/club/team (de
      // club-beheerder van de eigen club) of door de federatie.
      name: 'clubFuncties',
      label: 'Functies in de club (toegekend)',
      type: 'select',
      hasMany: true,
      options: [...CLUB_FUNCTIE_OPTIONS],
      access: { update: fieldIsFederation, create: fieldIsFederation },
      admin: { description: 'Toegekend door de club-beheerder (Clubteam) of de federatie.' },
    },
    {
      name: 'functieTeams',
      label: 'Ploegen van deze coach/trainer',
      type: 'relationship',
      relationTo: 'teams',
      hasMany: true,
      access: { update: fieldIsFederation, create: fieldIsFederation },
    },
    // Wat deze medewerker in zijn club mag ("leden,geld"); leeg = alles van de club (lib/club-rechten.ts). Enkel de
    // clubbeheerder (/api/club/team) of de federatie zet dit.
    { name: 'clubRechten', type: 'text', access: { update: fieldIsFederation, create: fieldIsFederation }, admin: { hidden: true } },
    // Niet bewaard: wat de federatie bij zijn club uitzette, telkens gelezen bij de club zelf.
    { name: 'clubUit', type: 'text', virtual: true, access: { update: () => false, create: () => false }, hooks: { afterRead: [leesClubUit] }, admin: { hidden: true } },
    {
      // Voor een supporter zonder eigen club (bv. "gewoon fan" of nog geen lid ergens): welke
      // club(s) hij toch wil volgen. Zo toont "Mijn club" op de hub en elders alsnog iets zinvols
      // i.p.v. de lege "stel je club in"-melding. Bewust apart van `club` (dat blijft de ÉÉN eigen
      // club voor leden/beheerders) en bewust hasMany: een supporter mag meerdere clubs volgen.
      // Zelfbeheerd via de registratie ("Alleen supporter") of nadien via "Mijn profiel".
      name: 'followedClubs',
      label: 'Gevolgde clubs (supporter zonder eigen club)',
      type: 'relationship',
      relationTo: 'clubs',
      hasMany: true,
      admin: {
        description: 'Clubs die deze supporter volgt i.p.v. een eigen club te kiezen. De gebruiker beheert dit zelf.',
      },
    },
    {
      // Eigen profielfoto: elk lid kan een foto uploaden en die op zijn profiel/scorecard tonen.
      // De foto zelf staat in de media-collectie; bijsnijden gebeurt — net als bij clublogo's —
      // met zoom + verschuiving (geen serverbewerking, de weergave gebruikt dezelfde CSS-transform).
      name: 'photo',
      label: 'Profielfoto',
      type: 'upload',
      relationTo: 'media',
      admin: { description: 'Eigen profielfoto (de gebruiker beheert dit zelf via "Mijn profiel").' },
    },
    {
      name: 'photoZoom',
      label: 'Foto-zoom',
      type: 'number',
      defaultValue: 1,
      admin: { description: 'Inzoomfactor van de profielfoto (1–3). De gebruiker stelt dit zelf in.' },
    },
    { name: 'photoOffsetX', label: 'Foto-verschuiving X', type: 'number', defaultValue: 0, admin: { hidden: true } },
    { name: 'photoOffsetY', label: 'Foto-verschuiving Y', type: 'number', defaultValue: 0, admin: { hidden: true } },
    {
      // Eigen speelpositie (krachtbal): tonen we op het profiel en later op de scorecard.
      name: 'position',
      label: 'Positie in het spel',
      type: 'select',
      options: [...POSITION_OPTIONS],
      admin: { description: 'De eigen speelpositie. De gebruiker stelt dit zelf in via "Mijn profiel".' },
    },
    {
      // Koppeling account → speler-dossier. Is het lid gekoppeld én heeft die speler wedstrijddata,
      // dan toont de scorecard de échte matchstatistiek (percentiel binnen de reeks). Zo niet, dan
      // valt de radar terug op de zelf-/coachbeoordeling (scorecardSkills).
      name: 'player',
      label: 'Mijn speler (voor matchstatistiek)',
      type: 'relationship',
      relationTo: 'players',
      // De koppeling legt de club-beheerder (api/club/team) of de federatie: anders kon iedereen
      // zich aan eender welke speler hangen en diens dossier bekijken.
      access: { update: fieldIsFederation, create: fieldIsFederation },
      admin: { description: 'Koppel je account aan je spelersdossier zodat je scorecard je echte cijfers toont.' },
    },
    {
      // Ouder → dossiers van de kinderen (jeugdspelers). Gelegd vanuit het e-mailadres van de ouder
      // dat de club bij de speler invult (lib/ouders.ts), of door de federatie. Niet zelf te zetten:
      // anders hangt iemand zich aan het medisch dossier van eender welk kind.
      name: 'kinderen',
      label: 'Kinderen (ouder van)',
      type: 'relationship',
      relationTo: 'players',
      hasMany: true,
      access: { update: fieldIsFederation, create: fieldIsFederation },
      admin: { description: 'De jeugdspelers waarvan dit account de ouder is. Ze staan op "Mijn profiel".' },
    },
    {
      // Zelf-/coachbeoordeling per radar-as (0..100). Vult de scorecard wanneer er (nog) geen
      // wedstrijddata is. De gebruiker (of zijn coach) beheert dit zelf via de scorecard.
      name: 'scorecardSkills',
      label: 'Scorecard-beoordeling',
      type: 'json',
      admin: { description: 'Eigen/coach-beoordeling per as (0–100) voor de scorecard. De gebruiker beheert dit zelf.' },
    },
    {
      // "Mijn ploegen": een trainer/coach duidt aan welke ploeg(en) van zijn club hij volgt,
      // zodat "Mijn club" meteen op die ploeg(en) focust (de selectie is al gebeurd) — en, sinds
      // `functie` hierboven, ook al hun wedstrijden een highlight geeft op het live-bord (zie
      // LiveBoard.tsx). Een lijst van team-ids (json) — zelfbeheerd via "Mijn club" (coach-focus)
      // of "Mijn profiel" (bij functie 'coach').
      name: 'myTeams',
      label: 'Mijn ploegen',
      type: 'json',
      admin: {
        description: 'Eigen voorkeur: op welke ploeg(en) "Mijn club" focust. De gebruiker stelt dit zelf in.',
      },
    },
    {
      // Persoonlijk kantinescherm: welke club(s), ploeg(en) en losse wedstrijden op de tv van
      // deze gebruiker komen. Vorm: { clubIds: number[], teamIds: number[], matchIds: number[] }
      // — zie src/lib/kantine-selectie.ts, dat alles wat hier staat eerst opschoont.
      //
      // Bewust json en niet drie relationships: dit is een persoonlijke voorkeur die de gebruiker
      // zelf beheert (zelfde patroon als myTeams hierboven), geen redactionele data waar de admin
      // op filtert.
      name: 'kantineScherm',
      label: 'Kantinescherm',
      type: 'json',
      admin: {
        description:
          'Eigen keuze: welke clubs, ploegen en losse wedstrijden op het kantinescherm van deze gebruiker komen. De gebruiker stelt dit zelf in via /kantine.',
      },
    },
    // De eigen indeling van Start: { tegels: [{ k, g }], ken: string[] } (lib/dashboard.ts). Leeg = standaard.
    { name: 'dashboard', type: 'json', admin: { hidden: true } },
    {
      // Persoonlijk voedingsprofiel: de gegevens die de gebruiker in de voedingsplanner invult
      // (geslacht, leeftijd, lengte, gewicht, activiteit, doel, tempo, macro-stijl, dieet,
      // streefgewicht). De gebruiker bewaart dit zelf zodat hij het niet telkens opnieuw invult.
      name: 'nutritionProfile',
      label: 'Voedingsprofiel',
      type: 'json',
      admin: {
        description: 'Eigen voorkeur: de bewaarde gegevens van de voedingsplanner. De gebruiker beheert dit zelf.',
      },
    },
    {
      // Persoonlijke calorie-tracker: de dagelijkse voedingslog en gewichtsmetingen die de gebruiker
      // bijhoudt. Vorm: { days: { 'YYYY-MM-DD': [{name,kcal,p,c,f}] }, weights: [{d,kg}] }.
      name: 'nutritionTracker',
      label: 'Calorie-tracker',
      type: 'json',
      admin: {
        description: 'Eigen voorkeur: bewaarde dagelijkse voedingslog + gewichtsmetingen. De gebruiker beheert dit zelf.',
      },
    },
    {
      // "Ik ben erbij": wedstrijden die deze supporter bijwoonde. Vorm: [{ m: matchId, d: ISO-datum }].
      // De knop is weg (30/12/2026); wat er staat blijft tellen voor badges en het supportersklassement.
      name: 'checkins',
      label: 'Bijgewoonde wedstrijden',
      type: 'json',
      admin: { description: 'Vroegere check-ins ("ik ben erbij"). Er komen er geen meer bij.' },
    },
    {
      // Bonusrad-booster: de top 3 van het weekend winnen een persoonlijke vermenigvuldiger die ze
      // op hun eigen voorspellingen kunnen gebruiken. Vorm: { mult, remaining, wonAt }. Automatisch beheerd.
      name: 'pronostiekPower',
      label: 'Bonusrad-booster',
      type: 'json',
      admin: {
        hidden: true,
        description: 'Gewonnen pronostiek-booster: { mult, remaining, wonAt }. Automatisch beheerd.',
      },
    },
    {
      // Trust-historiek van een aantekenaar in supporters-modus: hoeveel van zijn aangetekende
      // wedstrijden bevestigd dan wel betwist werden. Bewust ONZICHTBAAR voor de gebruiker zelf
      // (enkel federatie/admin leest ze): een zichtbare score nodigt uit tot spelen met het systeem.
      // Vorm: { confirmed, disputed, matches } — zie src/lib/score-trust.ts. Automatisch beheerd.
      name: 'scoreTrust',
      label: 'Trust-historiek (aantekenen)',
      type: 'json',
      access: {
        read: ({ req }) => isFederationLevel(req.user),
        update: ({ req }) => isFederationLevel(req.user),
      },
      admin: {
        hidden: true,
        description: 'Bevestigde/betwiste aangetekende wedstrijden: { confirmed, disputed, matches }. Automatisch beheerd.',
      },
    },
    {
      // Analyse-toegang: een admin kan een geregistreerd account toegang geven tot de
      // analysemodule (data per speler/ploeg), zonder admin te worden.
      name: 'analyseAccess',
      label: 'Analyse-toegang',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Geef dit account toegang tot de analyse (naast de admin-rol).',
      },
      access: {
        update: ({ req }) => hasRole(req.user, 'admin'),
      },
    },
    {
      // Idem voor het trainingsluik (progressie + aanwezigheid): toegang los van de admin-rol.
      name: 'trainingAccess',
      label: 'Training-toegang',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Geef dit account toegang tot het trainingsluik (progressie + aanwezigheid).',
      },
      access: {
        update: ({ req }) => hasRole(req.user, 'admin'),
      },
    },
    {
      // Aantekenrechten voor tornooien: op een tornooidag zit er iemand achter de tafel die geen
      // scheidsrechter en geen federatielid is (een ouder, een ploegverantwoordelijke). Bewust
      // géén bestaande rol: élk vers account krijgt standaard 'scorekeeper', dus die zou het
      // recht aan iedereen geven. Zie magTornooiAantekenen in lib/access.ts.
      name: 'aantekenRechten',
      label: 'Tornooi-aantekenrechten',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Dit account mag tornooiwedstrijden aantekenen (starten, scoren, beëindigen). Een tornooi aanmaken of loten blijft bij de federatie.',
      },
      access: {
        update: ({ req }) => hasRole(req.user, 'admin'),
      },
    },
    {
      // Koppelt een scheidsrechter-account aan zijn/haar official-dossier, zodat hij enkel z'n
      // EIGEN kwitantie/forfaitblad kan ophalen en enkel toegewezen wedstrijden kan tekenen
      // (voorkomt IDOR op financiële PII — zie AUDIT-2026-06.md §4/§5).
      name: 'official',
      label: 'Officialdossier (voor scheidsrechter/grensrechter)',
      type: 'relationship',
      relationTo: 'officials',
      // Enkel de federatie koppelt een dossier: anders kon iemand zich als een andere
      // scheidsrechter voordoen (kwitantie, aftekenen, forfait).
      access: { update: fieldIsFederation, create: fieldIsFederation },
      admin: {
        description: 'Enkel relevant voor de rol "Scheidsrechter". Beperkt de toegang tot de eigen kwitantie.',
        condition: (data) => Array.isArray(data?.roles) && data.roles.includes('scheidsrechter'),
      },
    },
    {
      // Analyse delen (alleen lezen): deze gebruikers mogen MIJN analyse-data (wedstrijden,
      // rapporten) mee bekijken. De eigenaar beheert dit zelf op de analyse-hub.
      name: 'analyseDeeltMet',
      label: 'Analyse delen met (lezen)',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: {
        description: 'Deze accounts zien jouw analysewedstrijden en -rapporten mee (alleen-lezen).',
      },
    },
    {
      // Analyse delen (meedoen): deze gebruikers mogen MIJN analyse-data ook aanpassen —
      // wedstrijden aantekenen, spelers/ploegen bewerken, opnames toevoegen aan mijn set.
      name: 'analyseDeeltBewerkMet',
      label: 'Analyse delen met (meedoen & aanpassen)',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: {
        description: 'Deze accounts mogen jouw analyses ook aantekenen en aanpassen.',
      },
    },
    {
      // Automatisch bijgehouden inverses (wiens analyses mag IK zien/bewerken) — zie de
      // afterChange-hook. Hidden: deze velden beheer je nooit rechtstreeks.
      name: 'analyseToegangTot',
      label: 'Analyse-toegang tot (lezen)',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: { hidden: true, readOnly: true },
      // Afgeleid door de afterChange-hook (overrideAccess); nooit rechtstreeks te zetten, anders
      // gaf iemand zichzelf toegang tot andermans analyses.
      access: { update: () => false, create: () => false },
    },
    {
      name: 'analyseBewerkTot',
      label: 'Analyse-toegang tot (bewerken)',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: { hidden: true, readOnly: true },
      // Afgeleid door de afterChange-hook (overrideAccess); nooit rechtstreeks te zetten, anders
      // gaf iemand zichzelf toegang tot andermans analyses.
      access: { update: () => false, create: () => false },
    },
  ],
}
