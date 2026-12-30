import type { CollectionConfig } from 'payload'

import { fieldIsFederation, isFederationLevel } from '../lib/access'
import { analyseEntityFields } from '../lib/analyse-fields'
import { vergeetClubUit } from '../lib/club-rechten-server'
import { geocodePlaats } from '../lib/geocode'

// Bovenste niveau van de hiërarchie: Club → Ploegen (per categorie) → Spelers.
export const Clubs: CollectionConfig = {
  slug: 'clubs',
  labels: {
    singular: 'Club',
    plural: 'Clubs',
  },
  admin: {
    // Toon de naam + "(analyse)" als titel (ook in keuzelijsten), zodat een analyse-club en de
    // gelijknamige competitie-club uit elkaar te houden zijn. Relatie-keuzelijsten lezen enkel het
    // useAsTitle-veld (een opgeslagen kolom), daarom is displayTitle een echte, bijgehouden waarde.
    useAsTitle: 'displayTitle',
    defaultColumns: ['name', 'analyseOnly'],
    group: 'Beheer',
  },
  access: {
    read: () => true,
    create: ({ req }) => isFederationLevel(req.user),
    update: ({ req }) => isFederationLevel(req.user),
    delete: ({ req }) => isFederationLevel(req.user),
  },
  hooks: {
    // Vul de coördinaten automatisch in vanuit de gemeente/plaats wanneer ze nog ontbreken, zodat
    // de buienradar van de thuiswedstrijden meteen werkt na het invullen van de locatie.
    beforeChange: [
      async ({ data, req }) => {
        if (!data) return data
        // Weergavetitel bijhouden: "naam" voor een competitie-club, "naam (analyse)" voor een
        // analyse-only club. Zo zijn twee gelijknamige clubs (één in de competitie, één in de
        // analysemodule) overal — ook in relatie-keuzelijsten — uit elkaar te houden.
        const naam = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Club'
        data.displayTitle = data.analyseOnly ? `${naam} (analyse)` : naam
        const plaats = typeof data.plaats === 'string' ? data.plaats.trim() : ''
        const hasLat = typeof data.lat === 'number' && Number.isFinite(data.lat)
        const hasLng = typeof data.lng === 'number' && Number.isFinite(data.lng)
        // Enkel geocoderen wanneer er een plaats is én er nog geen coördinaten zijn — handmatig
        // ingegeven (exacte) coördinaten blijven dus altijd behouden.
        if (plaats && !(hasLat && hasLng) && !req.context?.zonderPlaats) {
          const coords = await geocodePlaats(plaats)
          if (coords) {
            data.lat = coords.lat
            data.lng = coords.lng
          }
        }
        return data
      },
    ],
    // Wat de federatie een club laat doen (rechtenUit) geldt meteen voor al haar accounts.
    afterChange: [vergeetClubUit],
    // Een club verwijderen ruimt alles netjes op, anders blokkeren FK's het verwijderen:
    //  1) de wedstrijden van haar ploegen (+ worpen/balbezit/wedstrijdblad/…),
    //  2) accounts die aan de club hingen worden losgekoppeld (niet verwijderd),
    //  3) de ploegen zelf (die op hun beurt hun spelers opruimen via de teams-hook).
    beforeDelete: [
      async ({ req, id }) => {
        const payload = req.payload
        const teamsRes = await payload
          .find({ collection: 'teams', where: { club: { equals: id } }, depth: 0, limit: 1000 })
          .catch(() => ({ docs: [] as { id: number }[] }))
        const teamIds = teamsRes.docs.map((t) => (t as { id: number }).id)
        // Wachtende aanvragen bevatten gegevens van minderjarigen: die blijven nooit achter zonder club.
        await payload.delete({ collection: 'chats', where: { or: [{ sleutel: { in: [`club:${id}`, `staf:${id}`] } }, { sleutel: { like: `helpt:${id}:` } }] }, overrideAccess: true, req })
        for (const collection of ['borden', 'vergaderingen', 'documenten', 'nieuwsbrieven', 'nieuwsbrief-abonnees', 'activiteiten', 'activiteit-inschrijvingen'] as const) await payload.delete({ collection, where: { club: { equals: id } }, overrideAccess: true, req })
        await payload.delete({ collection: 'lid-aanvragen', where: { club: { equals: id } }, overrideAccess: true, req })

        if (teamIds.length) {
          const matchesRes = await payload
            .find({ collection: 'matches', where: { or: [{ homeTeam: { in: teamIds } }, { awayTeam: { in: teamIds } }] }, depth: 0, limit: 2000 })
            .catch(() => ({ docs: [] as { id: number }[] }))
          const deps: ('throws' | 'possessions' | 'match-events' | 'matchsheets' | 'accidents')[] = [
            'throws',
            'possessions',
            'match-events',
            'matchsheets',
            'accidents',
          ]
          for (const m of matchesRes.docs) {
            const mid = (m as { id: number }).id
            for (const coll of deps) {
              await payload.delete({ collection: coll, where: { match: { equals: mid } }, overrideAccess: true }).catch(() => {})
            }
            await payload.delete({ collection: 'matches', id: mid, overrideAccess: true }).catch(() => {})
          }
        }

        // Accounts loskoppelen (niet verwijderen) zodat de FK de club niet blokkeert.
        await payload.update({ collection: 'users', where: { club: { equals: id } }, data: { club: null }, overrideAccess: true }).catch(() => {})
        // Ploegen verwijderen (ruimt hun spelers op via de teams-hook).
        await payload.delete({ collection: 'teams', where: { club: { equals: id } }, overrideAccess: true }).catch(() => {})
      },
    ],
  },
  fields: [
    {
      // Opgeslagen weergavetitel "naam" / "naam (analyse)". Een echte kolom (geen virtueel veld):
      // Payload laat een virtueel veld niet als useAsTitle toe, én keuzelijsten lezen enkel deze
      // kolom. De waarde wordt bij elke wijziging berekend en bewaard (zie beforeChange hierboven).
      name: 'displayTitle',
      type: 'text',
      admin: { hidden: true, readOnly: true },
    },
    {
      name: 'name',
      label: 'Naam',
      type: 'text',
      required: true,
    },
    {
      name: 'email',
      label: 'Contact-e-mail',
      type: 'email',
      admin: {
        description: 'Ontvangt het PDF-wedstrijdblad na indienen.',
      },
    },
    {
      name: 'logo',
      label: 'Logo (bestand)',
      type: 'upload',
      relationTo: 'media',
      admin: {
        description: 'Clublogo uploaden. Of gebruik hieronder een logo-URL.',
      },
    },
    {
      name: 'logoUrl',
      label: 'Logo via URL',
      type: 'text',
      admin: {
        description: 'Alternatief: directe URL naar een logo-afbeelding (gebruikt als er geen bestand is geüpload).',
        placeholder: 'https://…/logo.png',
      },
    },
    // Weergave-instelling: zoom + positie binnen de ronde badge. De aangepaste
    // Field-component toont een live ronde voorvertoning (exact zoals op de site)
    // met een zoom-schuifregelaar en sleep-om-te-positioneren.
    {
      name: 'logoZoom',
      label: 'Logo bijsnijden',
      type: 'number',
      defaultValue: 1,
      min: 1,
      max: 3,
      admin: {
        components: {
          Field: '/components/admin/LogoFitEditor#LogoFitEditor',
        },
      },
    },
    {
      name: 'logoOffsetX',
      type: 'number',
      defaultValue: 0,
      admin: { hidden: true },
    },
    {
      name: 'logoOffsetY',
      type: 'number',
      defaultValue: 0,
      admin: { hidden: true },
    },
    // Clubkleuren (primair + secundair). De aangepaste Field-component leidt ze
    // automatisch uit het logo af en laat ze handmatig bijstellen. Het secundaire
    // veld wordt door diezelfde component beheerd en is daarom verborgen.
    {
      name: 'colorPrimary',
      label: 'Clubkleuren',
      type: 'text',
      admin: {
        components: {
          Field: '/components/admin/LogoColorsEditor#LogoColorsEditor',
        },
      },
    },
    {
      name: 'colorSecondary',
      type: 'text',
      admin: { hidden: true },
    },
    {
      // Facturatie (lib/facturatie-server.ts, lib/peppol.ts): op de factuur en voor de e-factuur via Peppol.
      type: 'collapsible',
      label: 'Facturatie',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'ondernemingsnummer',
          label: 'Ondernemingsnummer (vzw)',
          type: 'text',
          admin: { description: 'Bv. 0412.345.678. Nodig voor de e-factuur via Peppol (de club is er zo te vinden).' },
        },
        { name: 'factuurStraat', label: 'Factuuradres: straat en nummer', type: 'text' },
        {
          type: 'row',
          fields: [
            { name: 'factuurPostcode', label: 'Postcode', type: 'text' },
            { name: 'factuurGemeente', label: 'Gemeente', type: 'text' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Accommodatie & contact',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'accommodatie',
          label: 'Terrein / accommodatie',
          type: 'textarea',
          admin: {
            description:
              'Naam stadion, volledig adres (straat + nr + gemeente), type terrein (bv. kunstgras). Dit adres bepaalt de "Route"-link naar Google Maps op de wedstrijdpagina — vul een volledig adres in als je wil dat die link naar het juiste plein wijst, niet naar het centrum van de gemeente.',
          },
        },
        {
          name: 'plaats',
          label: 'Gemeente / plaats (voor het weer)',
          type: 'text',
          admin: { description: 'Bv. "Brugge" of "Snellegem". Wordt gebruikt voor de buienradar van de thuiswedstrijden — de routelink hierboven gebruikt liever het volledige adres.', placeholder: 'Brugge' },
        },
        {
          type: 'row',
          fields: [
            {
              name: 'lat',
              label: 'Breedtegraad (optioneel)',
              type: 'number',
              admin: {
                description:
                  'Enkel voor de buienradar. Blijft leeg → wordt automatisch (grof) afgeleid uit de gemeente hierboven, dus dit is het centrum van de gemeente, NIET het exacte terrein. Voor een correcte routelink volstaat het adres bij "Terrein / accommodatie" hierboven — dit veld hoef je normaal niet zelf in te vullen.',
              },
            },
            { name: 'lng', label: 'Lengtegraad (optioneel)', type: 'number' },
          ],
        },
        { name: 'velden', label: 'Aantal velden', type: 'number', defaultValue: 1, min: 1, max: 6 },
        // Welke clubrechten de federatie UIT zette (lib/club-rechten.ts); leeg = de club heeft alles. Via /beheer/rechten.
        { name: 'rechtenUit', type: 'text', access: { read: fieldIsFederation, create: fieldIsFederation, update: fieldIsFederation }, admin: { hidden: true } },
        {
          type: 'row',
          fields: [
            { name: 'telefoon', label: 'Telefoon', type: 'text' },
            { name: 'website', label: 'Website', type: 'text' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Secretaris',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'secretarisNaam', label: 'Naam', type: 'text' },
            { name: 'secretarisEmail', label: 'E-mail', type: 'email' },
            { name: 'secretarisTelefoon', label: 'Telefoon', type: 'text' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Jeugdverantwoordelijke',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'jeugdNaam', label: 'Naam', type: 'text' },
            { name: 'jeugdEmail', label: 'E-mail', type: 'email' },
            { name: 'jeugdTelefoon', label: 'Telefoon', type: 'text' },
          ],
        },
      ],
    },
    {
      name: 'pronostiekPools',
      label: 'Pronostiek-pools (privé-competities)',
      type: 'json',
      admin: {
        hidden: true,
        description: 'Privé-pronostiekpools van clubleden: [{id,name,scope,ownerId,members,code,seizoen,createdAt}]. Automatisch beheerd.',
      },
    },
    ...analyseEntityFields,
  ],
}
