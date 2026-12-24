import type { CollectionConfig } from 'payload'

import { hasRole } from '../lib/access'

// Inschrijven en lidgeld van een club (lib/lidgeld.ts, lib/lidgeld-server.ts, lib/lid-aanvraag.ts).
//
// Alles loopt via de eigen routes, die nagaan of je bij de staf van DIE club hoort (of zelf het lid of de
// ouder bent). Rechtstreeks via de API kan niemand erbij behalve een beheerder van het platform: het gaat
// om geld en om gegevens van minderjarigen. Ook de federatie kijkt niet in de kas van een club.
const dicht = {
  read: ({ req }: { req: { user: unknown } }) => hasRole(req.user, 'admin'),
  create: () => false,
  update: () => false,
  delete: () => false,
}
const admin = { group: 'Clubs', hidden: true }

export const ClubLidgeld: CollectionConfig = {
  slug: 'club-lidgeld',
  labels: { singular: 'Instellingen lidgeld', plural: 'Instellingen lidgeld' },
  admin,
  access: dicht,
  fields: [
    { name: 'club', type: 'relationship', relationTo: 'clubs', unique: true, index: true },
    { name: 'open', label: 'Online inschrijven open', type: 'checkbox', defaultValue: false },
    { name: 'rekeninghouder', type: 'text' },
    { name: 'iban', type: 'text' },
    { name: 'tarieven', type: 'json' },
    { name: 'schijven', type: 'number', defaultValue: 1 },
    { name: 'binnenDagen', type: 'number', defaultValue: 14 },
    // [{ na: 'jjjj-mm-dd', bedrag }]: komt erbij voor wie op die dag te laat is.
    { name: 'toeslagen', type: 'json' },
    // "Blijf je?" (lib/verlengen.ts): voor welk seizoen, en tot wanneer.
    { name: 'verlengSeizoen', type: 'text' },
    { name: 'verlengTegen', type: 'text' },
  ],
}

export const LidAanvragen: CollectionConfig = {
  slug: 'lid-aanvragen',
  labels: { singular: 'Aanvraag lidmaatschap', plural: 'Aanvragen lidmaatschap' },
  admin,
  access: dicht,
  fields: [
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'soortLid', type: 'select', options: ['speler', 'lid'], defaultValue: 'speler' },
    { name: 'voornaam', type: 'text', required: true },
    { name: 'achternaam', type: 'text', required: true },
    { name: 'birthDate', type: 'text', required: true },
    { name: 'geslacht', type: 'select', options: ['m', 'v'], required: true },
    { name: 'email', type: 'text' },
    { name: 'ouderEmail', type: 'text' },
    { name: 'telefoon', type: 'text' },
    { name: 'straat', type: 'text' },
    { name: 'postcode', type: 'text' },
    { name: 'gemeente', type: 'text' },
    { name: 'toestemmingFoto', type: 'checkbox', defaultValue: false },
    { name: 'ouderNaam', type: 'text' },
    { name: 'ouderTelefoon', type: 'text' },
    { name: 'ouder2Email', type: 'text' },
    { name: 'helpt', type: 'json' },
    { name: 'opmerking', type: 'text' },
  ],
}

export const Lidgelden: CollectionConfig = {
  slug: 'lidgelden',
  labels: { singular: 'Lidgeld', plural: 'Lidgelden' },
  admin,
  access: dicht,
  fields: [
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    // Niet verplicht: verdwijnt het lid, dan blijft staan wat er betaald werd (met de naam hieronder).
    { name: 'player', type: 'relationship', relationTo: 'players', index: true },
    { name: 'naam', type: 'text', required: true },
    { name: 'seizoen', type: 'text', required: true, index: true },
    { name: 'soort', type: 'text' },
    { name: 'schijven', type: 'json', required: true },
    // De toeslagen zoals ze golden toen dit lidgeld klaargezet werd: later wijzigen treft niemand achteraf.
    { name: 'toeslagen', type: 'json' },
    { name: 'kwijt', type: 'checkbox', defaultValue: false },
    // seizoen|speler — uniek: nooit twee keer lidgeld voor hetzelfde seizoen.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
  ],
}

export const LidgeldBetalingen: CollectionConfig = {
  slug: 'lidgeld-betalingen',
  labels: { singular: 'Betaling lidgeld', plural: 'Betalingen lidgeld' },
  admin,
  access: dicht,
  fields: [
    { name: 'lidgeld', type: 'relationship', relationTo: 'lidgelden', required: true, index: true },
    { name: 'bedrag', type: 'number', required: true },
    { name: 'datum', type: 'text', required: true },
    { name: 'bron', type: 'select', options: ['cash', 'overschrijving', 'bank'], required: true },
    // Een verrichting uit een bankafschrift wordt nooit twee keer geboekt, ook niet bij opnieuw opladen.
    { name: 'sleutel', type: 'text', unique: true, index: true },
    { name: 'door', type: 'relationship', relationTo: 'users' },
  ],
}

// "Blijf je?": het antwoord van een bestaand lid voor een seizoen.
export const LidVerlengingen: CollectionConfig = {
  slug: 'lid-verlengingen',
  labels: { singular: 'Verlenging', plural: 'Verlengingen' },
  admin,
  access: dicht,
  fields: [
    { name: 'player', type: 'relationship', relationTo: 'players', required: true, index: true },
    { name: 'seizoen', type: 'text', required: true, index: true },
    { name: 'antwoord', type: 'select', options: ['ja', 'nee'], required: true },
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
  ],
}
