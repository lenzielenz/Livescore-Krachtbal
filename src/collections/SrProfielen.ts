import type { CollectionConfig } from 'payload'

import { isFederationLevel, userOfficialId } from '../lib/access'

// De afspraken met een scheidsrechter: hoe hij komt, van waar, op welke terreinen hij fluit, welke clubs
// en reeksen niet. Bewust NIET op Officials zelf: dat dossier is publiek leesbaar (namen op het
// wedstrijdblad), en iemands woonplaats of een persoonlijke afspraak hoort daar niet bij.
//
// Lezen: de federatie, en de scheidsrechter zijn eigen profiel (zonder de interne notitie). Schrijven
// loopt via /api/federatie/sr-profiel, waar ook de verantwoordelijke met een functietoekenning bij mag.
export const SrProfielen: CollectionConfig = {
  slug: 'sr-profielen',
  labels: { singular: 'Scheidsrechtersprofiel', plural: 'Scheidsrechtersprofielen' },
  admin: {
    group: 'Federatie',
    defaultColumns: ['official', 'vervoer', 'plaats', 'beperkt'],
    description: 'Bewerken gaat het vlotst via Scheidsrechters verdelen (/beheer/scheidsrechters).',
    hidden: ({ user }) => !isFederationLevel(user),
  },
  access: {
    read: ({ req }) => {
      if (isFederationLevel(req.user)) return true
      const eigen = userOfficialId(req.user)
      return eigen != null ? { official: { equals: eigen } } : false
    },
    create: () => false,
    update: () => false,
    delete: ({ req }) => isFederationLevel(req.user),
  },
  fields: [
    { name: 'official', label: 'Scheidsrechter', type: 'relationship', relationTo: 'officials', required: true, unique: true, index: true },
    {
      name: 'vervoer',
      label: 'Vervoer',
      type: 'select',
      options: [
        { label: 'Auto', value: 'auto' },
        { label: 'Fiets', value: 'fiets' },
        { label: 'Openbaar vervoer', value: 'openbaar' },
        { label: 'Rijdt mee', value: 'meerijden' },
      ],
    },
    { name: 'plaats', label: 'Vertrekplaats', type: 'text' },
    { name: 'lat', type: 'number' },
    { name: 'lng', type: 'number' },
    { name: 'beperkt', label: 'Enkel op gekozen terreinen', type: 'checkbox', defaultValue: false },
    { name: 'terreinen', label: 'Toegelaten terreinen (club-id’s)', type: 'json' },
    { name: 'nietClubs', label: 'Fluit deze clubs niet (club-id’s)', type: 'json' },
    { name: 'reeksen', label: 'Enkel deze reeksen', type: 'json' },
    { name: 'maxPerDag', label: 'Maximum per dag', type: 'number', min: 1, max: 6 },
    {
      name: 'notitie',
      label: 'Interne notitie',
      type: 'textarea',
      access: { read: ({ req }) => isFederationLevel(req.user) },
    },
  ],
}
