import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// De algemene vergadering van de federatie (/algemene-vergadering, regels in lib/algemene-vergadering.ts): werkende
// leden, agenda, aanwezigheid, volmachten en stemmingen. Alles loopt via lib/algemene-vergadering-server.ts, onder een
// slot per vergadering. Bij een geheime stemming staat hier enkel wié stemde en het totaal, nooit wie wat koos.
export const AlgemeneVergaderingen: CollectionConfig = {
  slug: 'algemene-vergaderingen',
  labels: { singular: 'Algemene vergadering', plural: 'Algemene vergaderingen' },
  admin: { hidden: ({ user }) => !isFederationLevel(user), group: 'Federatie', defaultColumns: ['datum', 'soort', 'status'] },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'datum', type: 'date', required: true, index: true },
    { name: 'plaats', type: 'text' },
    { name: 'soort', type: 'select', required: true, defaultValue: 'gewoon', options: [{ label: 'Jaarlijks', value: 'gewoon' }, { label: 'Buitengewoon', value: 'buitengewoon' }, { label: 'Tweede vergadering', value: 'tweede' }] },
    { name: 'status', type: 'select', required: true, defaultValue: 'voorbereiding', index: true, options: ['voorbereiding', 'opgeroepen', 'bezig', 'gesloten'].map((v) => ({ label: v, value: v })) },
    { name: 'opgeroepenOp', type: 'date' },
    { name: 'leden', type: 'json' },
    { name: 'punten', type: 'json' },
    { name: 'komt', type: 'json' },
    { name: 'aanwezig', type: 'json' },
    { name: 'volmachten', type: 'json' },
    { name: 'stemmen', type: 'json' },
    { name: 'voorstellen', type: 'json' },
    { name: 'boeteOp', label: 'Afwezigen beboet op', type: 'date' },
  ],
}
