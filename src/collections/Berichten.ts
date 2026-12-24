import type { CollectionConfig } from 'payload'

// Berichten (/berichten). Wie bij een gesprek hoort, volgt voor ploeg, club, staf, scheidsrechters en federatie
// uit de rechten van nu (lib/berichten.ts) en staat dus nergens opgeslagen; enkel bij een persoonlijk gesprek
// of een eigen groep staan de leden in chat-leden. Lezen en schrijven kan alleen via /api/berichten: ook een
// beheerder leest hier geen gesprekken mee.
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }

export const Chats: CollectionConfig = {
  slug: 'chats',
  labels: { singular: 'Gesprek', plural: 'Gesprekken' },
  admin: { hidden: true },
  access: dicht,
  hooks: {
    beforeDelete: [
      async ({ req, id }) => {
        for (const collection of ['chat-berichten', 'chat-leden'] as const) await req.payload.delete({ collection, where: { chat: { equals: id } }, overrideAccess: true, req })
      },
    ],
  },
  fields: [
    // ploeg:12, club:3, tussen:12-40, direct:5-9, groep:… — zie lib/berichten.ts.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
    { name: 'naam', type: 'text', maxLength: 60 },
    // Bij een gesprek tussen twee ploegen: welke twee.
    { name: 'ploegA', type: 'number', index: true },
    { name: 'ploegB', type: 'number', index: true },
    // Het laatste bericht: zo is de lijst met gesprekken één vraag aan de databank.
    { name: 'laatste', type: 'number' },
  ],
}

export const ChatLeden: CollectionConfig = {
  slug: 'chat-leden',
  labels: { singular: 'Deelnemer', plural: 'Deelnemers' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'chat', type: 'relationship', relationTo: 'chats', required: true, index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
    // Hoort bij een persoonlijk gesprek of eigen groep. Elders houdt de rij enkel "gelezen" en "gedempt" bij.
    { name: 'lid', type: 'checkbox', defaultValue: false },
    { name: 'gelezen', type: 'number', defaultValue: 0 },
    { name: 'gedempt', type: 'checkbox', defaultValue: false },
    { name: 'blok', type: 'checkbox', defaultValue: false },
  ],
}

export const ChatBerichten: CollectionConfig = {
  slug: 'chat-berichten',
  labels: { singular: 'Bericht', plural: 'Berichten' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'chat', type: 'relationship', relationTo: 'chats', required: true, index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'tekst', type: 'textarea', maxLength: 2000 },
    { name: 'weg', type: 'checkbox', defaultValue: false },
  ],
}

// Wie is er online? Eén rij per persoon met het laatste teken van leven (hoogstens om de twee minuten).
export const ChatAanwezig: CollectionConfig = {
  slug: 'chat-aanwezig',
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, unique: true, index: true },
    { name: 'op', type: 'date', required: true, index: true },
    { name: 'stil', label: 'Toon mij niet als online', type: 'checkbox', defaultValue: false },
  ],
}
