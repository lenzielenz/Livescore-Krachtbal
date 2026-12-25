import type { CollectionConfig } from 'payload'

// Nieuwsbrieven van de federatie en de clubs, en wie ze krijgt (lib/nieuwsbrief-server.ts). E-mailadressen zijn
// persoonsgegevens: alles loopt via de routes, en een club ziet enkel haar eigen lijst.
const dicht = { read: () => false, create: () => false, update: () => false, delete: () => false }

export const Nieuwsbrieven: CollectionConfig = {
  slug: 'nieuwsbrieven',
  labels: { singular: 'Nieuwsbrief', plural: 'Nieuwsbrieven' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    // Leeg = van de federatie.
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'onderwerp', type: 'text', required: true },
    { name: 'blokken', type: 'json' },
    { name: 'status', type: 'select', required: true, defaultValue: 'concept', options: [{ label: 'Concept', value: 'concept' }, { label: 'Wordt verstuurd', value: 'bezig' }, { label: 'Klaar', value: 'klaar' }] },
    // De brief zoals hij vertrok (het archief); leeg zolang het een concept is.
    { name: 'html', type: 'textarea' },
    { name: 'platteTekst', type: 'textarea' },
    { name: 'verstuurdOp', type: 'date', index: true },
    { name: 'aantal', label: 'Naar hoeveel adressen', type: 'number', defaultValue: 0 },
    { name: 'door', type: 'relationship', relationTo: 'users' },
  ],
}

export const NieuwsbriefAbonnees: CollectionConfig = {
  slug: 'nieuwsbrief-abonnees',
  labels: { singular: 'Abonnee', plural: 'Abonnees' },
  admin: { hidden: true },
  access: dicht,
  fields: [
    // `<club of 0>:<adres>`: één adres staat één keer op één lijst.
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true },
    { name: 'email', type: 'text', required: true, index: true },
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'status', type: 'select', required: true, defaultValue: 'wacht', index: true, options: [{ label: 'Wacht op bevestiging', value: 'wacht' }, { label: 'Ingeschreven', value: 'actief' }, { label: 'Uitgeschreven', value: 'uit' }] },
    // Geheim van de links in de mail: bevestigen en uitschrijven zonder login.
    { name: 'token', type: 'text', required: true, unique: true, index: true },
    { name: 'bron', label: 'Hoe ingeschreven', type: 'text' },
    { name: 'sinds', label: 'Ingeschreven of uitgeschreven op', type: 'date' },
    // De laatste brief die naar dit adres ging: zo gaat een onderbroken verzending verder waar ze stopte.
    { name: 'laatste', type: 'number' },
  ],
}
