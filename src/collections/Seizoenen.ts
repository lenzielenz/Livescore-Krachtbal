import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// De beslissingen van de federatie bij het einde van een seizoen (/beheer/seizoen, lib/seizoen-server.ts):
// kampioenen, stijgers, dalers en weigeraars. De rangschikking zelf staat hier NIET — die blijft afgeleid
// uit de wedstrijden van dat seizoen (lib/reeks-standings.ts).
export const Seizoenen: CollectionConfig = {
  slug: 'seizoenen',
  labels: { singular: 'Seizoen (beslissingen)', plural: 'Seizoenen (beslissingen)' },
  admin: { group: 'Federatie', useAsTitle: 'seizoen', defaultColumns: ['seizoen', 'vastgelegdOp', 'doorgeschovenOp'], hidden: ({ user }) => !isFederationLevel(user) },
  access: { read: ({ req }) => isFederationLevel(req.user), create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'seizoen', type: 'text', required: true, unique: true, index: true },
    // Keuzes (lib/seizoen.ts) zolang het open is.
    { name: 'keuzes', type: 'json' },
    // Vastgelegd: { kampioen: { reeks: ploeg }, van: { ploeg: oude reeks }, naar: { ploeg: nieuwe reeks } }.
    { name: 'besluit', type: 'json' },
    // Strafpunten waarmee ploegen DIT seizoen starten: { ploeg: 6 } (RVIO art. 28).
    { name: 'strafpunten', type: 'json' },
    { name: 'vastgelegdOp', label: 'Eindstand vastgelegd op', type: 'date' },
    { name: 'doorgeschovenOp', label: 'Ploegen doorgeschoven op', type: 'date' },
    { name: 'door', type: 'relationship', relationTo: 'users' },
  ],
}
