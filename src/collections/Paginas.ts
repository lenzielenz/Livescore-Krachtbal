import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'
import { PAGINA_ICONEN } from '../lib/paginas'

// Infopagina's van de federatie (/info): opleidingen, ethisch sporten, tarieven … Elke pagina heeft een
// standaardtekst in de code (lib/paginas.ts). Hier staat enkel wat de federatie zelf aanpaste of toevoegde.
export const Paginas: CollectionConfig = {
  slug: 'paginas',
  labels: { singular: 'Infopagina', plural: "Infopagina's" },
  admin: { group: 'Federatie', useAsTitle: 'titel', defaultColumns: ['titel', 'slug', 'zichtbaar'] },
  access: {
    read: ({ req }) => (isFederationLevel(req.user) ? true : { zichtbaar: { equals: true } }),
    create: ({ req }) => isFederationLevel(req.user),
    update: ({ req }) => isFederationLevel(req.user),
    delete: ({ req }) => isFederationLevel(req.user),
  },
  fields: [
    { name: 'slug', label: 'Adres', type: 'text', required: true, unique: true, index: true },
    { name: 'titel', label: 'Titel', type: 'text', required: true },
    { name: 'kort', label: 'Eén regel op de tegel', type: 'text' },
    { name: 'icoon', label: 'Icoon', type: 'select', defaultValue: 'info', options: PAGINA_ICONEN.map((i) => ({ label: i, value: i })) },
    { name: 'tekst', label: 'Tekst', type: 'textarea', required: true, admin: { rows: 20 } },
    { name: 'zichtbaar', label: 'Zichtbaar', type: 'checkbox', defaultValue: true },
  ],
}
