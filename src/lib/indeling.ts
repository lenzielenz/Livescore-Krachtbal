import type { Where } from 'payload'

// Waar staat een speler in zijn club? Bij een ploeg, in de poule (nog te verdelen), of als vlinder: die hoort bij geen
// ploeg en vult overal aan. Elk lid hangt in de databank aan een ploeg van zijn club (players.team); bij de poule en een
// vlinder zegt die enkel bij welke club hij hoort. Alles wat "de spelers van een ploeg" vraagt, neemt IN_PLOEG mee.

export type Indeling = 'ploeg' | 'poule' | 'vlinder'
export const INDELING_OPTIONS: { label: string; value: Indeling }[] = [
  { label: 'Bij een ploeg', value: 'ploeg' },
  { label: 'Nog te verdelen', value: 'poule' },
  { label: 'Vlinder', value: 'vlinder' },
]
export const leesIndeling = (v: unknown): Indeling => (v === 'poule' || v === 'vlinder' ? v : 'ploeg')

/** Echt bij die ploeg: niet in de poule en geen vlinder. */
export const IN_PLOEG: Where[] = [{ indeling: { not_equals: 'poule' } }, { indeling: { not_equals: 'vlinder' } }]
/** Naam van de ploeg waarin een ledenbestand zet wie nog geen ploeg heeft. Ze bestaat enkel om hen aan de club te hangen. */
export const INDELEN = 'In te delen'

/** Zonder vaste ploeg. */
export const ZONDER_PLOEG: Where = { indeling: { in: ['poule', 'vlinder'] } }
