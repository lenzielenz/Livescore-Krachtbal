import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// Eén record = één tuchtzaak (lib/tucht-server.ts, /beheer/tucht, /tucht). Gevoelig: wie ze mag zien, bepaalt de
// server — de federatie, de betrokkene (en zijn ouder) en de staf van zijn club. Nooit publiek, ook niet voor de
// scheidsrechter of de tegenpartij.
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }

export const Tuchtzaken: CollectionConfig = {
  slug: 'tuchtzaken',
  labels: { singular: 'Tuchtzaak', plural: 'Tuchtzaken' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'speler', type: 'relationship', relationTo: 'players', index: true },
    { name: 'naam', label: 'Betrokkene', type: 'text', required: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'tegenClub', type: 'relationship', relationTo: 'clubs' },
    { name: 'match', type: 'relationship', relationTo: 'matches', index: true },
    { name: 'beker', type: 'checkbox', defaultValue: false },
    { name: 'bron', type: 'text' },
    // Eén zaak per uitsluiting op een blad.
    { name: 'sleutel', type: 'text', unique: true, index: true },
    { name: 'feiten', type: 'textarea', required: true },
    { name: 'ontvangen', type: 'date', required: true },
    { name: 'status', type: 'select', required: true, defaultValue: 'open', index: true, options: ['open', 'beslist', 'gesloten'].map((value) => ({ value, label: value })) },
    // lib/tucht.ts: Ronde[].
    { name: 'rondes', type: 'json' },
    // [{ op, door, tekst }]
    { name: 'verweer', type: 'json' },
    { name: 'boete', type: 'relationship', relationTo: 'boetes' },
  ],
}
