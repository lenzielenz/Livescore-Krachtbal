import type { CollectionConfig } from 'payload'

import { AGENDA_SOORTEN, INSCHRIJVEN } from '../lib/agenda'
import { BESTEL_STATUS } from '../lib/winkel'

// De agenda met inschrijvingen (/agenda, lib/agenda-server.ts) en de bestellingen van ballen (/bestellen,
// lib/winkel-server.ts). Er staan namen en adressen in: alles loopt via de routes.
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }
const opties = (l: readonly string[]) => l.map((v) => ({ label: v, value: v }))

export const Activiteiten: CollectionConfig = {
  slug: 'activiteiten',
  labels: { singular: 'Activiteit', plural: 'Activiteiten' },
  admin: { hidden: true },
  access: dicht,
  hooks: {
    beforeDelete: [
      async ({ req, id }) => {
        await req.payload.delete({ collection: 'activiteit-inschrijvingen', where: { activiteit: { equals: id } }, overrideAccess: true, req })
      },
    ],
  },
  fields: [
    { name: 'soort', type: 'select', required: true, options: opties(AGENDA_SOORTEN) },
    // Wie ze organiseert; leeg = de federatie.
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'titel', type: 'text', required: true },
    { name: 'dag', label: 'Dag (jjjj-mm-dd)', type: 'text', required: true, index: true },
    { name: 'uur', type: 'text' },
    { name: 'tot', label: 'Tot (uu:mm)', type: 'text' },
    { name: 'plaats', type: 'text' },
    { name: 'info', type: 'textarea' },
    { name: 'link', type: 'text' },
    { name: 'inschrijven', type: 'select', required: true, defaultValue: 'nee', options: opties(INSCHRIJVEN) },
    { name: 'sluit', label: 'Inschrijven tot en met (jjjj-mm-dd)', type: 'text' },
    { name: 'max', label: 'Aantal plaatsen', type: 'number' },
    { name: 'prijs', type: 'number' },
    { name: 'afgelast', type: 'checkbox', defaultValue: false },
    { name: 'bron', label: 'Overgenomen van krachtbal.be', type: 'text', unique: true, index: true },
    // Verwijderd, maar het staat nog op krachtbal.be: zo komt het er morgen niet opnieuw bij.
    { name: 'weg', type: 'checkbox', defaultValue: false },
  ],
}

export const ActiviteitInschrijvingen: CollectionConfig = {
  slug: 'activiteit-inschrijvingen',
  labels: { singular: 'Inschrijving voor een activiteit', plural: 'Inschrijvingen voor activiteiten' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    // `<activiteit>:c<club>` of `<activiteit>:u<account>`: een club of persoon staat er één keer op.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
    { name: 'activiteit', type: 'relationship', relationTo: 'activiteiten', required: true, index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'naam', type: 'text', required: true },
    { name: 'aantallen', type: 'json' },
    { name: 'personen', type: 'number', defaultValue: 1 },
    { name: 'opmerking', type: 'text' },
  ],
}

export const Artikelen: CollectionConfig = {
  slug: 'artikelen',
  labels: { singular: 'Prijs in de winkel', plural: 'Prijzen in de winkel' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    // De artikelen zelf staan in lib/winkel.ts; hier enkel de prijs en de voorraad die de federatie aanpaste.
    { name: 'code', type: 'text', required: true, unique: true, index: true },
    { name: 'prijs', type: 'number' },
    { name: 'voorraad', type: 'checkbox' },
  ],
}

export const Bestellingen: CollectionConfig = {
  slug: 'bestellingen',
  labels: { singular: 'Bestelling', plural: 'Bestellingen' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'naam', type: 'text', required: true },
    { name: 'email', type: 'text', required: true },
    { name: 'telefoon', type: 'text' },
    { name: 'levering', type: 'select', required: true, options: opties(['afhalen', 'verzenden']) },
    { name: 'adres', type: 'text' },
    { name: 'opmerking', type: 'text' },
    // [{ code, naam, prijs, aantal }], tegen de prijs van toen. Het totaal wordt altijd berekend.
    { name: 'lijnen', type: 'json', required: true },
    { name: 'verzendPrijs', label: 'Verzending per bal', type: 'number', defaultValue: 0 },
    { name: 'status', type: 'select', required: true, defaultValue: 'nieuw', index: true, options: opties(BESTEL_STATUS) },
    { name: 'betaald', type: 'checkbox', defaultValue: false },
  ],
}
