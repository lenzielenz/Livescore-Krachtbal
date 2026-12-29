import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// De loopbaan van een scheidsrechter (lib/sr-loopbaan.ts): examens, stage, brevet. En de evaluaties van zijn
// wedstrijden. Alles loopt via lib/sr-loopbaan-server.ts; de gewone API geeft hier niets vrij, want een
// beoordeling is enkel voor het comité, de begeleider en de scheidsrechter zelf.
const dicht: CollectionConfig['access'] = {
  read: ({ req }) => isFederationLevel(req.user),
  create: () => false,
  update: () => false,
  delete: ({ req }) => isFederationLevel(req.user),
}
const verborgen = ({ user }: { user: unknown }) => !isFederationLevel(user as never)

export const SrLoopbanen: CollectionConfig = {
  slug: 'sr-loopbanen',
  labels: { singular: 'Scheidsrechtersloopbaan', plural: 'Scheidsrechtersloopbanen' },
  admin: { group: 'Federatie', defaultColumns: ['official', 'gestart', 'brevetOp'], description: 'Bewerken gaat via Opleiding & brevet (/beheer/opleiding).', hidden: verborgen },
  access: dicht,
  fields: [
    { name: 'official', label: 'Scheidsrechter', type: 'relationship', relationTo: 'officials', required: true, unique: true, index: true },
    { name: 'gestart', label: 'Opleiding gestart op', type: 'date' },
    { name: 'theorie', label: 'Theorie-examen', type: 'json' },
    { name: 'praktijk', label: 'Praktijkexamen', type: 'json' },
    { name: 'stageDoel', label: 'Stagewedstrijden nodig', type: 'number', defaultValue: 3, min: 1, max: 20 },
    { name: 'begeleider', label: 'Begeleider', type: 'relationship', relationTo: 'officials' },
    { name: 'club', label: 'Club', type: 'relationship', relationTo: 'clubs' },
    { name: 'brevetNr', label: 'Brevetnummer', type: 'text' },
    { name: 'brevetOp', label: 'Brevet gegeven op', type: 'date' },
    { name: 'inactief', label: 'Fluit nu niet', type: 'checkbox', defaultValue: false },
    { name: 'seizoenen', label: 'Beschikbaar per seizoen', type: 'json' },
  ],
}

export const SrEvaluaties: CollectionConfig = {
  slug: 'sr-evaluaties',
  labels: { singular: 'Evaluatie scheidsrechter', plural: 'Evaluaties scheidsrechters' },
  admin: { group: 'Federatie', defaultColumns: ['official', 'match', 'gunstig', 'op'], hidden: verborgen },
  access: dicht,
  fields: [
    { name: 'official', label: 'Scheidsrechter', type: 'relationship', relationTo: 'officials', required: true, index: true },
    { name: 'match', label: 'Wedstrijd', type: 'relationship', relationTo: 'matches', index: true },
    // Eén evaluatie per wedstrijd en beoordelaar.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true, admin: { hidden: true } },
    { name: 'wat', label: 'Wedstrijd (tekst)', type: 'text' },
    { name: 'door', label: 'Beoordelaar', type: 'relationship', relationTo: 'users', index: true },
    { name: 'doorNaam', label: 'Naam beoordelaar', type: 'text' },
    { name: 'op', label: 'Op', type: 'date', required: true },
    { name: 'stage', label: 'Stagewedstrijd', type: 'checkbox', defaultValue: false },
    { name: 'gunstig', label: 'Gunstig', type: 'checkbox', defaultValue: false },
    { name: 'scores', label: 'Scores', type: 'json' },
    { name: 'tekst', label: 'Opmerking', type: 'textarea' },
  ],
}
