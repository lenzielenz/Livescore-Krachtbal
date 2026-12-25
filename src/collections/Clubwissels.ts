import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'
import { WISSEL_SOORT_LABEL, WISSEL_STATUS_LABEL } from '../lib/clubwissel'

// Eén record = één wissel van club (lib/clubwissel-server.ts, /club/wissels, het bord van de federatie). Blijft
// bestaan als geschiedenis. Lezen en schrijven enkel via de routes: die weten wie erbij betrokken is.
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }
const opties = <T extends string>(l: Record<T, string>) => (Object.entries(l) as [T, string][]).map(([value, label]) => ({ value, label }))

export const Clubwissels: CollectionConfig = {
  slug: 'clubwissels',
  labels: { singular: 'Clubwissel', plural: 'Clubwissels' },
  admin: { group: 'Federatie', hidden: ({ user }) => !isFederationLevel(user) },
  access: { ...dicht, read: ({ req }) => isFederationLevel(req.user) },
  fields: [
    { name: 'speler', type: 'relationship', relationTo: 'players', required: true, index: true },
    { name: 'spelerNaam', type: 'text', required: true },
    { name: 'vanClub', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'naarClub', type: 'relationship', relationTo: 'clubs', required: true, index: true },
    { name: 'naarPloeg', type: 'relationship', relationTo: 'teams' },
    { name: 'soort', type: 'select', required: true, options: opties(WISSEL_SOORT_LABEL) },
    { name: 'status', type: 'select', required: true, index: true, options: opties(WISSEL_STATUS_LABEL) },
    { name: 'brief', label: 'Poststempel (jjjj-mm-dd)', type: 'text' },
    { name: 'ingang', label: 'Gaat in op (jjjj-mm-dd)', type: 'text' },
    { name: 'door', label: 'Aangevraagd door', type: 'relationship', relationTo: 'users' },
    { name: 'clubDoor', label: 'Antwoord vorige club door', type: 'relationship', relationTo: 'users' },
    { name: 'clubOp', type: 'date' },
    { name: 'behandeldDoor', type: 'relationship', relationTo: 'users' },
    { name: 'behandeldOp', type: 'date' },
    { name: 'toelichting', type: 'textarea' },
  ],
}
