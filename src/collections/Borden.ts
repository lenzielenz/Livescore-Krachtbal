import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'

// Kanbanborden (/borden, en als tegel op Start). Een bord is van één persoon, van een club (haar staf) of
// van de federatie. Alles loopt via /api/borden, dat nakijkt of je bij het bord hoort (lib/borden.ts).
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }

export const Borden: CollectionConfig = {
  slug: 'borden',
  labels: { singular: 'Bord', plural: 'Borden' },
  admin: { group: 'Beheer', useAsTitle: 'naam', hidden: ({ user }) => !isFederationLevel(user) },
  access: dicht,
  hooks: {
    beforeDelete: [
      async ({ req, id }) => {
        await req.payload.delete({ collection: 'bord-kaarten', where: { bord: { equals: id } }, overrideAccess: true, req })
      },
    ],
  },
  fields: [
    { name: 'naam', type: 'text', required: true, maxLength: 60 },
    {
      name: 'soort',
      type: 'select',
      required: true,
      options: [
        { label: 'Van mij', value: 'eigen' },
        { label: 'Van de club', value: 'club' },
        { label: 'Van de federatie', value: 'federatie' },
      ],
    },
    { name: 'user', label: 'Gemaakt door', type: 'relationship', relationTo: 'users', index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    // [{ id, naam }], in volgorde.
    { name: 'kolommen', type: 'json', required: true },
  ],
}

export const BordKaarten: CollectionConfig = {
  slug: 'bord-kaarten',
  labels: { singular: 'Kaart', plural: 'Kaarten' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'bord', type: 'relationship', relationTo: 'borden', required: true, index: true },
    { name: 'kolom', type: 'text', required: true },
    { name: 'volgorde', type: 'number', required: true },
    { name: 'titel', type: 'text', required: true, maxLength: 200 },
    { name: 'wie', type: 'relationship', relationTo: 'users', index: true },
    { name: 'tegen', label: 'Tegen (jjjj-mm-dd)', type: 'text' },
    { name: 'kleur', type: 'text' },
  ],
}
