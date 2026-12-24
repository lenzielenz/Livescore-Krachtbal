import type { CollectionConfig, Field } from 'payload'

import { isFederationLevel, userOfficialId } from '../lib/access'

const blok = (name: string, label: string): Field => ({
  name,
  label,
  type: 'select',
  options: [
    { label: 'Kan', value: 'ja' },
    { label: 'Kan niet', value: 'nee' },
  ],
})

// Wanneer kan een scheidsrechter fluiten? Eén rij per scheidsrechter per dag, met een antwoord per blok
// (leeg = nog niet ingevuld). De scheidsrechter vult dit zelf in (/scheidsrechter/portaal?tab=beschikbaar);
// de verantwoordelijke kan het ook doen voor wie belt of geen login heeft. Alles via
// /api/scheidsrechter/beschikbaarheid. De blokken en hun uren: lib/sr-beschikbaarheid.ts.
export const SrBeschikbaarheid: CollectionConfig = {
  slug: 'sr-beschikbaarheid',
  labels: { singular: 'Beschikbaarheid scheidsrechter', plural: 'Beschikbaarheid scheidsrechters' },
  admin: {
    group: 'Federatie',
    defaultColumns: ['official', 'dag', 'voormiddag', 'namiddag', 'avond'],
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
    { name: 'official', label: 'Scheidsrechter', type: 'relationship', relationTo: 'officials', required: true, index: true },
    { name: 'dag', label: 'Dag (jjjj-mm-dd)', type: 'text', required: true, index: true },
    // official|dag — uniek, zodat twee tikken vlak na elkaar nooit twee rijen maken.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true, admin: { hidden: true } },
    blok('voormiddag', 'Voormiddag'),
    blok('namiddag', 'Namiddag'),
    blok('avond', 'Avond'),
    { name: 'opmerking', label: 'Opmerking', type: 'text', maxLength: 200 },
  ],
}
