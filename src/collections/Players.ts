import { APIError, type Access, type CollectionConfig, type FieldAccess } from 'payload'

import { fieldIsFederation, hasRole, isFederationLevel, userClubId } from '../lib/access'
import { magInClub } from '../lib/club-rechten'
import { analyseEntityFields } from '../lib/analyse-fields'
import { INDELING_OPTIONS } from '../lib/indeling'
import { POSITION_OPTIONS } from '../lib/positions'
import { GESLACHT_OPTIONS, REGISTRATIE_OPTIONS, SOORT_LID_OPTIONS, volledigeNaam } from '../lib/registratie'
import { bewaakSpelerVerwijderen } from '../lib/speler-verwijderen'

export { POSITION_OPTIONS }

export const VERGUNNING_OPTIONS = [
  { label: 'Geen', value: 'geen' },
  { label: 'Aangevraagd', value: 'aangevraagd' },
  { label: 'Geldig', value: 'geldig' },
] as const

export type VergunningStatus = 'geen' | 'aangevraagd' | 'geldig'

// Federatie/admin mogen alle leden bewerken; een club-beheerder enkel die van de eigen club
// (multi-tenant isolatie — AUDIT §4). Verwijderen enkel federatie.
const canWritePlayers: Access = ({ req }) => {
  if (isFederationLevel(req.user)) return true
  if (!magInClub(req.user, 'leden')) return false
  const clubId = userClubId(req.user)
  return clubId != null ? { 'team.club': { equals: clubId } } : false
}

// Gevoelige ledenvelden (geboortedatum, medisch) niet wereld-leesbaar: enkel interne rollen. Een
// club-beheerder ziet ze enkel van de EIGEN leden — vroeger las hij die van elke club.
const sensitiveFieldRead: FieldAccess = ({ req, doc }) => {
  if (isFederationLevel(req.user) || hasRole(req.user, 'scheidsrechter')) return true
  if (!hasRole(req.user, 'club-beheerder') || !magInClub(req.user, 'leden')) return false
  const eigen = userClubId(req.user)
  return eigen != null && relId((doc as { club?: unknown } | undefined)?.club) === String(eigen)
}

const relId = (v: unknown): string | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null ? null : String(id)
}

// Persoonsgegevens van de ledenfiche (adres, telefoon, noodcontact, toestemmingen): enkel de federatie en de
// staf van de eigen club — niet de scheidsrechter (die heeft enkel de geboortedatum nodig voor de categorie).
// Het lid zelf en de ouders lezen en wijzigen ze via "Mijn profiel" (server-side, lib/ledenfiche.ts).
const persoonsgegevensRead: FieldAccess = ({ req, doc }) => {
  if (isFederationLevel(req.user)) return true
  if (!magInClub(req.user, 'leden')) return false
  const eigen = userClubId(req.user)
  return eigen != null && relId((doc as { club?: unknown } | undefined)?.club) === String(eigen)
}

// Medisch attest en doktersverbod bepalen of iemand mag spelen: enkel de federatie zet ze (via
// /beheer/leden, dat met overrideAccess schrijft). Een club kon zijn eigen spelers anders zelf
// speelgerechtigd maken.
const federatieVeld = { update: fieldIsFederation, create: fieldIsFederation }

export const Players: CollectionConfig = {
  slug: 'players',
  labels: {
    singular: 'Speler',
    plural: 'Spelers',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['shirtNumber', 'name', 'team', 'vergunningsstatus', 'actief'],
    group: 'Beheer',
  },
  hooks: {
    // Een speler verwijderen mag het wedstrijdverslag niet herschrijven. Zie
    // lib/speler-verwijderen.ts: worpen, sancties en wedstrijdbladen houden het tegen (met
    // uitleg), zijn trainingsmetingen en de stemmen op hem gaan mee.
    beforeDelete: [
      async ({ req, id }) => {
        const speler = await req.payload
          .findByID({ collection: 'players', id, depth: 0, req })
          .catch(() => null)
        await bewaakSpelerVerwijderen(req.payload, id, String(speler?.name ?? ''), req)
      },
    ],
    // De club is enkel een hulpfilter voor de ploegkeuze; de PLOEG is de bron van waarheid.
    // Sync de club daarom altijd met de club van de gekozen ploeg. Zonder dit weigert de
    // filterOptions-validatie van het team-veld élke save zodra club ≠ club-van-de-ploeg
    // (bv. na een club-wissel zonder ploeg-wissel) → "400 / niets kan bewaard worden".
    beforeValidate: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data
        // Voornaam + naam ingevuld → de weergavenaam volgt (één bron, geen twee namen die verschillen).
        const orig = originalDoc as { voornaam?: string | null; achternaam?: string | null } | undefined
        const voornaam = String(data.voornaam ?? orig?.voornaam ?? '').trim()
        const achternaam = String(data.achternaam ?? orig?.achternaam ?? '').trim()
        if (voornaam && achternaam) data.name = volledigeNaam(voornaam, achternaam)
        // Een dag zonder uur ("1999-05-06") zou de databank in haar eigen tijdzone lezen: dan staat er een dag vroeger.
        for (const k of ['birthDate', 'medischeKeuringOp', 'lidSinds']) if (/^\d{4}-\d{2}-\d{2}$/.test(String(data[k] ?? ''))) data[k] = `${data[k]}T00:00:00.000Z`
        const rawTeam = data.team ?? (originalDoc as { team?: unknown } | undefined)?.team
        const teamId = rawTeam && typeof rawTeam === 'object' ? (rawTeam as { id?: unknown }).id : rawTeam
        if (teamId == null || !Number.isFinite(Number(teamId))) return data
        const team = await req.payload
          .findByID({ collection: 'teams', id: Number(teamId), depth: 0 })
          .catch(() => null)
        const rawClub = team?.club
        const clubId = rawClub && typeof rawClub === 'object' ? (rawClub as { id?: unknown }).id : rawClub
        if (clubId != null && Number.isFinite(Number(clubId))) data.club = Number(clubId)
        return data
      },
    ],
    // Clubstaf schrijft enkel in ploegen van de eigen club. De update-access filtert al op de
    // BESTAANDE ploeg, maar niet op de nieuwe: zonder dit kon een club een speler aanmaken in (of
    // verhuizen naar) een ploeg van een andere club. Federatie/admin en overrideAccess vallen erbuiten.
    beforeChange: [
      ({ data, originalDoc, req }) => {
        if (!req.user || isFederationLevel(req.user)) return data
        if (!magInClub(req.user, 'leden')) return data
        const eigen = userClubId(req.user)
        if (eigen == null || relId(data?.club ?? (originalDoc as { club?: unknown } | undefined)?.club) !== String(eigen)) {
          throw new APIError('Je kan enkel spelers in een ploeg van je eigen club zetten.', 403)
        }
        return data
      },
    ],
  },
  access: {
    read: () => true,
    create: canWritePlayers,
    update: canWritePlayers,
    delete: ({ req }) => isFederationLevel(req.user),
  },
  fields: [
    {
      name: 'name',
      label: 'Naam',
      type: 'text',
      required: true,
    },
    {
      // Kies eerst de club; daaronder kies je de ploeg (gefilterd op die club). De club wordt ook
      // gebruikt om de juiste ploegen te tonen — bv. wanneer dezelfde club meerdere ploegen heeft.
      name: 'club',
      label: 'Club',
      type: 'relationship',
      relationTo: 'clubs',
      // Niet verplicht in de DB (zo blijven bestaande spelers geldig), maar in de praktijk kies je
      // ze eerst: zonder club toont de ploegkeuze niets, dus je wordt er vanzelf naartoe geleid.
      admin: { description: 'Kies eerst de club. Daaronder verschijnen enkel de ploegen van die club.' },
    },
    {
      name: 'team',
      label: 'Ploeg / reeks',
      type: 'relationship',
      relationTo: 'teams',
      required: true,
      // Toon de ploegen van de gekozen club; de ploegnaam toont ook de reeks (Teams.displayTitle)
      // zodat gelijknamige ploegen te onderscheiden zijn. Geen club gekozen → toon álle ploegen
      // (zodat de lijst nooit leeg is en je altijd een ploeg kan kiezen).
      filterOptions: ({ data, siblingData }) => {
        const raw = (siblingData as { club?: unknown })?.club ?? (data as { club?: unknown })?.club
        const id = raw && typeof raw === 'object' ? (raw as { id?: unknown }).id : raw
        // '' zou via Number('') === 0 een onmogelijke filter (club=0) opleveren → lege lijst.
        const clubId = id != null && id !== '' ? Number(id) : NaN
        // Analyse-speler → enkel analyse-ploegen tonen; competitie-speler → analyse-ploegen verbergen.
        const isAnalyse = Boolean((siblingData as { analyseOnly?: boolean })?.analyseOnly ?? (data as { analyseOnly?: boolean })?.analyseOnly)
        const analyseClause = { analyseOnly: isAnalyse ? { equals: true } : { not_equals: true } }
        return Number.isFinite(clubId) && clubId > 0 ? { and: [{ club: { equals: clubId } }, analyseClause] } : analyseClause
      },
      admin: { description: 'Kies eerst een club hierboven om de lijst te beperken. De reeks staat bij de ploegnaam.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'shirtNumber',
          label: 'Rugnummer',
          type: 'number',
          required: true,
          min: 0,
          admin: {
            step: 1,
            description: 'Voorkeur-rugnummer. Geen gelijke nummers binnen één ploeg op het blad.',
          },
        },
        {
          name: 'position',
          label: 'Positie',
          type: 'select',
          options: [...POSITION_OPTIONS],
        },
      ],
    },
    {
      // Bepaalt automatisch de leeftijdscategorie (LEEFTIJDSCATEGORIE-SPEC). De berekende
      // categorie wordt afgeleid uit het geboortejaar t.o.v. het peiljaar (fase 2).
      name: 'birthDate',
      label: 'Geboortedatum',
      type: 'date',
      // Persoonsgegeven (vaak minderjarigen): niet publiek leesbaar.
      access: { read: sensitiveFieldRead },
      admin: {
        date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
        description: 'Bepaalt de leeftijdscategorie (peildatum 1 januari).',
      },
    },
    {
      // Read-only weergave: automatisch berekende categorie + peiljaar.
      name: 'berekendeCategorie',
      type: 'ui',
      admin: {
        components: {
          Field: '/components/admin/BerekendeCategorie#BerekendeCategorie',
        },
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'vergunningsstatus',
          label: 'Vergunning',
          type: 'select',
          options: [...VERGUNNING_OPTIONS],
          defaultValue: 'geen',
          // Enkel federatie/admin mag dit zetten (WEDSTRIJDBLAD-PROMPT §Members).
          access: {
            update: fieldIsFederation,
            create: fieldIsFederation,
          },
          admin: {
            description: 'Enkel de federatie/admin zet dit. Groen = geldig.',
            components: {
              Cell: '/components/admin/VergunningBol#VergunningBol',
            },
          },
        },
        {
          name: 'medischAttest',
          label: 'Medisch attest aanwezig',
          type: 'checkbox',
          defaultValue: false,
          access: { read: sensitiveFieldRead, ...federatieVeld },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          // Doktersverbod om één categorie hoger te spelen (LEEFTIJDSCATEGORIE-SPEC §4.2).
          // Met artsenattest aan de federatie gemeld.
          name: 'hogerSpelenVerbod',
          label: 'Doktersverbod hoger spelen',
          type: 'checkbox',
          defaultValue: false,
          access: { read: sensitiveFieldRead, ...federatieVeld },
          admin: {
            description: 'Speler mag dan niet één categorie hoger spelen.',
          },
        },
        {
          name: 'actief',
          label: 'Actief lid',
          type: 'checkbox',
          defaultValue: true,
        },
      ],
    },
    {
      // Zie lib/indeling.ts. In de poule en als vlinder zegt "Ploeg / reeks" enkel bij welke club hij hoort.
      name: 'indeling',
      label: 'Indeling',
      type: 'select',
      defaultValue: 'ploeg',
      options: INDELING_OPTIONS,
    },
    {
      // Spelersregistratie (lib/registratie.ts): de club vult dit in en dient in, de federatie keurt.
      label: 'Registratie',
      type: 'collapsible',
      admin: { initCollapsed: false },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'voornaam', label: 'Voornaam', type: 'text' },
            { name: 'achternaam', label: 'Naam', type: 'text' },
            { name: 'geslacht', label: 'Geslacht', type: 'select', options: [...GESLACHT_OPTIONS] },
          ],
        },
        {
          // Verplicht vanaf de leeftijd in Settings.emailVerplichtVanaf (standaard 13). Na goedkeuring
          // krijgt het lid hiermee een eigen login (lib/registratie-server.ts → zorgVoorLogin).
          name: 'email',
          label: 'E-mailadres',
          type: 'email',
          access: { read: sensitiveFieldRead },
          admin: { description: 'Verplicht vanaf 13 jaar (instelbaar). Hiermee krijgt het lid een eigen login.' },
        },
        {
          // Voor een jeugdspeler: de ouder krijgt met dit adres een login waarin het dossier van het
          // kind staat (medische kaart aanvragen, keuring invoeren). Zie lib/ouders.ts.
          name: 'ouderEmail',
          label: 'E-mailadres ouder',
          type: 'email',
          access: { read: sensitiveFieldRead },
          admin: { description: 'Voor jeugd: de ouder ziet het dossier van het kind in zijn eigen login.' },
        },
        {
          // De ledenfiche (lib/ledenfiche.ts): wat de federatie en de verzekeraar nodig hebben, en wat het lid zelf
          // op "Mijn profiel" bijhoudt. Bewust GEEN rijksregisternummer: dat mag enkel met een wettelijke machtiging.
          type: 'collapsible',
          label: 'Ledenfiche: adres en contact',
          admin: { initCollapsed: true },
          fields: [
            {
              type: 'row',
              fields: [
                { name: 'straat', label: 'Straat en nummer', type: 'text', access: { read: persoonsgegevensRead } },
                { name: 'postcode', label: 'Postcode', type: 'text', access: { read: persoonsgegevensRead } },
                { name: 'gemeente', label: 'Gemeente', type: 'text', access: { read: persoonsgegevensRead } },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'land', label: 'Land', type: 'text', defaultValue: 'BE', access: { read: persoonsgegevensRead } },
                { name: 'telefoon', label: 'Telefoon', type: 'text', access: { read: persoonsgegevensRead } },
                { name: 'nationaliteit', label: 'Nationaliteit', type: 'text', access: { read: persoonsgegevensRead } },
              ],
            },
            {
              type: 'row',
              fields: [
                { name: 'noodcontactNaam', label: 'Noodcontact: naam', type: 'text', access: { read: persoonsgegevensRead } },
                { name: 'noodcontactTelefoon', label: 'Noodcontact: telefoon', type: 'text', access: { read: persoonsgegevensRead } },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'toestemmingFoto',
                  label: "Toestemming foto's en video",
                  type: 'checkbox',
                  access: { read: persoonsgegevensRead },
                  admin: { description: 'Beeldmateriaal van wedstrijden en activiteiten mag gepubliceerd worden.' },
                },
                { name: 'toestemmingNieuws', label: 'Nieuwsbrief ontvangen', type: 'checkbox', access: { read: persoonsgegevensRead } },
                { name: 'toestemmingOp', label: 'Toestemmingen gegeven op', type: 'date', access: { read: persoonsgegevensRead }, admin: { readOnly: true } },
              ],
            },
            // Waar wil dit lid (of zijn ouder) de club bij helpen (lib/helpen.ts)?
            { name: 'helpt', type: 'json', access: { read: persoonsgegevensRead }, admin: { hidden: true } },
            { name: 'helptNota', type: 'text', access: { read: persoonsgegevensRead }, admin: { hidden: true } },
            { name: 'lidSinds', label: 'Lid sinds', type: 'date', admin: { date: { pickerAppearance: 'dayOnly' } } },
            // Kwam dit lid mee met het ledenbestand (lib/ledenbestand-server.ts)? Om die invoer terug te kunnen draaien.
            { name: 'importRef', type: 'text', index: true, access: { read: persoonsgegevensRead }, admin: { hidden: true } },
            { name: 'ficheBijgewerktOp', label: 'Ledenfiche bijgewerkt op', type: 'date', admin: { readOnly: true } },
          ],
        },
        {
          // Een tweede ouder: krijgt net zo goed een login met het dossier van het kind (lib/ouders.ts).
          name: 'ouder2Email',
          label: 'E-mailadres tweede ouder',
          type: 'email',
          access: { read: sensitiveFieldRead },
          admin: { description: 'Beide ouders zien het dossier en kunnen het medisch attest opladen.' },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'soortLid',
              label: 'Soort lid',
              type: 'select',
              options: [...SOORT_LID_OPTIONS],
              defaultValue: 'speler',
              admin: { description: 'Een gewoon lid speelt geen wedstrijden en heeft geen vergunning nodig.' },
            },
            {
              // Iedereen begint als lid. Staat dit aan, dan wordt het lid speler zodra zijn gegevens ingevuld zijn
              // (lib/registratie-server.ts → lidOpslaan); wie niet speelt, zet het uit.
              name: 'wordtSpeler',
              label: 'Wordt speler',
              type: 'checkbox',
              defaultValue: false,
            },
            {
              name: 'vergunningsnummer',
              label: 'Vergunningsnummer',
              type: 'text',
              access: { read: sensitiveFieldRead, ...federatieVeld },
              admin: { description: 'Enkel de federatie vult dit in.' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'medischeKeuringOp',
              label: 'Datum medische keuring',
              type: 'date',
              access: { read: sensitiveFieldRead },
              admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' } },
            },
            {
              name: 'medischAttestBestand',
              label: 'Doktersattest',
              type: 'upload',
              relationTo: 'medische-attesten',
              access: { read: sensitiveFieldRead },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'registratieStatus',
              label: 'Status registratie',
              type: 'select',
              options: [...REGISTRATIE_OPTIONS],
              // De club dient in via /api/club/leden, de federatie beslist via
              // /api/federatie/registraties (beide met overrideAccess); rechtstreeks enkel de federatie.
              access: federatieVeld,
              index: true,
            },
            { name: 'ingediendOp', label: 'Ingediend op', type: 'date', access: federatieVeld, admin: { readOnly: true } },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'beoordeeldOp', label: 'Beoordeeld op', type: 'date', access: federatieVeld, admin: { readOnly: true } },
            { name: 'beoordeeldDoor', label: 'Beoordeeld door', type: 'relationship', relationTo: 'users', access: federatieVeld, admin: { readOnly: true } },
          ],
        },
        { name: 'afkeurReden', label: 'Reden van afkeuring', type: 'text', access: federatieVeld },
      ],
    },
    // Functies van een lid zonder login, tot er een account aan hangt (lib/lid-functies.ts). Een functie geeft rechten:
    // enkel via /api/club/team, nooit rechtstreeks.
    { name: 'wachtFuncties', type: 'text', access: { read: fieldIsFederation, create: () => false, update: () => false }, admin: { hidden: true } },
    { name: 'wachtTeams', type: 'text', access: { read: fieldIsFederation, create: () => false, update: () => false }, admin: { hidden: true } },
    { name: 'wachtRechten', type: 'text', access: { read: fieldIsFederation, create: () => false, update: () => false }, admin: { hidden: true } },
    ...analyseEntityFields,
  ],
}
