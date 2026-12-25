import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// "Kom je?" — één antwoord per speler per wedstrijd. De speler zelf, zijn ouder of de coach zet het
// (/api/wie-komt); geen rij = nog geen antwoord. Bewust zonder reden: die is vaak medisch en hoort hier
// niet. Lezen loopt via de schermen, die nagaan of je bij deze speler of ploeg hoort.
export const MatchKomt: CollectionConfig = {
  slug: 'match-komt',
  labels: { singular: 'Aanwezigheid wedstrijd', plural: 'Aanwezigheden wedstrijd' },
  admin: { group: 'Wedstrijden', defaultColumns: ['match', 'player', 'antwoord'], hidden: ({ user }) => !isFederationLevel(user) },
  access: {
    read: ({ req }) => isFederationLevel(req.user),
    create: () => false,
    update: () => false,
    delete: ({ req }) => isFederationLevel(req.user),
  },
  fields: [
    { name: 'match', label: 'Wedstrijd', type: 'relationship', relationTo: 'matches', required: true, index: true },
    { name: 'player', label: 'Speler', type: 'relationship', relationTo: 'players', required: true, index: true },
    // match|speler — uniek: twee tikken na elkaar (of twee ouders tegelijk) geven nooit twee rijen.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true, admin: { hidden: true } },
    {
      name: 'antwoord',
      label: 'Komt',
      type: 'select',
      required: true,
      options: [
        { label: 'Ja', value: 'ja' },
        { label: 'Nee', value: 'nee' },
      ],
    },
  ],
}
