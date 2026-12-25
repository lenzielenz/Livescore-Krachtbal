import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'
import { DOC_SOORTEN, ZICHT } from '../lib/documenten'
import { documentBestandWissen } from '../lib/document-bestand'

// Vergaderingen met hun verslag (/vergaderingen), de comités van de federatie (/beheer/comites) en de
// documentenbibliotheek (/documenten). Een vergadering of document hoort bij een comité óf bij een club.
// Alles loopt via de routes: die kijken na wie het mag zien (lib/documenten.ts magZien).
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }
const ZICHT_OPTIES = ZICHT.map((z) => ({ label: z, value: z }))

export const Organen: CollectionConfig = {
  slug: 'organen',
  labels: { singular: 'Comité', plural: 'Comités' },
  admin: { group: 'Federatie', useAsTitle: 'naam', hidden: ({ user }) => !isFederationLevel(user) },
  access: dicht,
  fields: [
    { name: 'code', type: 'text', required: true, unique: true, index: true },
    { name: 'naam', type: 'text', required: true },
    { name: 'kort', type: 'text' },
    // [{ n: naam, f: functie, u: account }]
    { name: 'leden', type: 'json' },
    { name: 'publiek', label: 'Namen op de contactpagina', type: 'checkbox', defaultValue: true },
  ],
}

export const Vergaderingen: CollectionConfig = {
  slug: 'vergaderingen',
  labels: { singular: 'Vergadering', plural: 'Vergaderingen' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'orgaan', label: 'Comité (code)', type: 'text', index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'titel', type: 'text', required: true },
    { name: 'datum', type: 'date', required: true, index: true },
    { name: 'plaats', type: 'text' },
    { name: 'status', type: 'select', required: true, defaultValue: 'open', options: [{ label: 'Open', value: 'open' }, { label: 'Verslag klaar', value: 'klaar' }] },
    { name: 'zicht', type: 'select', required: true, defaultValue: 'intern', options: ZICHT_OPTIES },
    // Vormen: lib/vergadering.ts.
    { name: 'aanwezig', type: 'json' },
    { name: 'punten', type: 'json' },
    { name: 'door', label: 'Verslag door', type: 'relationship', relationTo: 'users' },
  ],
}

export const Documenten: CollectionConfig = {
  slug: 'documenten',
  labels: { singular: 'Document', plural: 'Documenten' },
  admin: { hidden: true },
  access: dicht,
  hooks: {
    afterDelete: [({ doc }) => documentBestandWissen(doc.bestand)],
  },
  fields: [
    { name: 'titel', type: 'text', required: true },
    { name: 'soort', type: 'select', required: true, index: true, options: DOC_SOORTEN.map((s) => ({ label: s, value: s })) },
    { name: 'orgaan', label: 'Comité (code)', type: 'text' },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'datum', label: 'Datum (jjjj-mm-dd)', type: 'text' },
    { name: 'seizoen', type: 'text' },
    { name: 'zicht', type: 'select', required: true, defaultValue: 'intern', options: ZICHT_OPTIES },
    { name: 'ext', type: 'text', required: true },
    { name: 'bestand', label: 'Bestand op de schijf', type: 'text' },
    { name: 'grootte', type: 'number' },
    { name: 'bron', label: 'Adres op krachtbal.be', type: 'text', unique: true, index: true },
    { name: 'door', type: 'relationship', relationTo: 'users' },
  ],
}
