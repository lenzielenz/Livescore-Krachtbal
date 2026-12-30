import type { CollectionConfig } from 'payload'

import { isFederationLevel } from '../lib/access'
import { MAX_LEEFTIJD_BELOFTE, NAMEN_PER_CLUB } from '../lib/referendum'

const COMPETITIES = [{ label: 'Heren', value: 'heren' }, { label: 'Dames', value: 'dames' }]

// Een stemronde van het referendum (speler/speelster/belofte van het jaar) — zie lib/referendum.ts.
// Eén ronde per seizoen: de clubs geven namen door, dan pas start het stemmen. Bij de bekendmaking komen de
// winnaars in het archief (referendum-awards). Wie meedoet staat in referendum-deelnemers, de stemmen in referendum-stemmen.
export const ReferendumRondes: CollectionConfig = {
  slug: 'referendum-rondes',
  labels: { singular: 'Referendum-ronde', plural: 'Referendum-rondes' },
  admin: { useAsTitle: 'seizoen', defaultColumns: ['seizoen', 'status'], group: 'Federatie' },
  access: {
    // Iedereen mag weten dat er een ronde loopt (de stempagina); de uitslag zit niet in dit document.
    read: () => true,
    create: ({ req }) => isFederationLevel(req.user),
    update: ({ req }) => isFederationLevel(req.user),
    delete: ({ req }) => isFederationLevel(req.user),
  },
  fields: [
    { name: 'seizoen', label: 'Seizoen', type: 'text', required: true, unique: true, admin: { description: 'Bv. 2026-2027.' } },
    {
      name: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      defaultValue: 'voorbereiding',
      options: [
        { label: 'In voorbereiding', value: 'voorbereiding' },
        { label: 'Clubs geven namen door', value: 'doorgeven' },
        { label: 'Stemmen open', value: 'open' },
        { label: 'Gesloten', value: 'gesloten' },
        { label: 'Uitslag bekend', value: 'gepubliceerd' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'reeksHeren', label: 'Reeks heren', type: 'text', defaultValue: '1NAH' },
        { name: 'reeksDames', label: 'Reeks dames', type: 'text', defaultValue: '1NAD' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'aantalNamen', label: 'Namen per club', type: 'number', defaultValue: NAMEN_PER_CLUB, min: 1, max: 20 },
        {
          name: 'stemmers',
          label: 'Wie stemt',
          type: 'select',
          defaultValue: 'doorgegeven',
          options: [{ label: 'De doorgegeven spelers', value: 'doorgegeven' }, { label: 'Iedereen uit de reeks', value: 'reeks' }],
        },
        { name: 'maxLeeftijdBelofte', label: 'Belofte: jonger dan', type: 'number', defaultValue: MAX_LEEFTIJD_BELOFTE, min: 10 },
        { name: 'peildatum', label: 'Peildatum leeftijd', type: 'date', admin: { description: 'Leeg = de dag dat de ronde sluit.' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'doorgevenTot', label: 'Namen doorgeven tot en met', type: 'date' },
        { name: 'stemmenTot', label: 'Stemmen tot en met', type: 'date' },
        { name: 'gevraagdOp', label: 'Clubs laatst gevraagd op', type: 'date', admin: { readOnly: true } },
      ],
    },
    { name: 'gepubliceerdOp', label: 'Uitslag bekendgemaakt op', type: 'date', admin: { readOnly: true } },
  ],
}

// Wie meedoet: de namen die de clubs doorgaven (`kandidaat`), en als de federatie dat koos ook de andere spelers uit de
// reeks, die enkel stemmen. Per speler het spoor van zijn bericht: verstuurd, toegekomen, geopend, gestemd. De token is
// zijn persoonlijke stemlink; die gaat enkel naar hem. Adres en link verdwijnen bij de bekendmaking.
export const ReferendumDeelnemers: CollectionConfig = {
  slug: 'referendum-deelnemers',
  labels: { singular: 'Referendum-deelnemer', plural: 'Referendum-deelnemers' },
  admin: { group: 'Federatie', hidden: true },
  access: {
    read: ({ req }) => isFederationLevel(req.user),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'ronde', type: 'relationship', relationTo: 'referendum-rondes', required: true, index: true },
    { name: 'speler', type: 'relationship', relationTo: 'players', required: true, index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'competitie', type: 'select', required: true, options: COMPETITIES },
    { name: 'kandidaat', type: 'checkbox', defaultValue: true },
    // ronde:speler — een speler doet één keer mee.
    { name: 'sleutel', type: 'text', required: true, unique: true },
    { name: 'token', type: 'text', unique: true, access: { read: () => false } },
    { name: 'email', type: 'text' },
    { name: 'mailId', type: 'text' },
    { name: 'mailFout', type: 'text' },
    { name: 'verstuurdOp', type: 'date' },
    { name: 'toegekomenOp', type: 'date' },
    { name: 'geopendOp', type: 'date' },
    { name: 'gestemdOp', type: 'date' },
  ],
}

// Eén stem: de stemmer (speler) en zijn vijf keuzes met 5..1 punten. Geheim: niemand leest ze, ook de federatie niet;
// de app toont enkel de optelling. Aanmaken gebeurt uitsluitend via /api/referendum/stem, dat de regels controleert.
// Een stem verandert nooit meer.
export const ReferendumStemmen: CollectionConfig = {
  slug: 'referendum-stemmen',
  labels: { singular: 'Referendum-stem', plural: 'Referendum-stemmen' },
  admin: { group: 'Federatie', hidden: true },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'ronde', type: 'relationship', relationTo: 'referendum-rondes', required: true, index: true },
    { name: 'stemmer', label: 'Stemmer (speler)', type: 'relationship', relationTo: 'players', required: true, index: true },
    // ronde:speler — één stem per speler, ook als hij twee keer tegelijk indient.
    { name: 'sleutel', type: 'text', unique: true },
    { name: 'competitie', type: 'select', required: true, options: COMPETITIES },
    {
      name: 'regels',
      type: 'array',
      required: true,
      minRows: 5,
      maxRows: 5,
      fields: [
        { name: 'speler', type: 'relationship', relationTo: 'players', required: true },
        { name: 'punten', type: 'number', required: true, min: 1, max: 5 },
      ],
    },
  ],
}
