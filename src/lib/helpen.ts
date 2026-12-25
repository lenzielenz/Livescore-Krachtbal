// Waar wil iemand de club bij helpen? Gevraagd bij het inschrijven en bij het verlengen.
export const HELPT = {
  trainer: 'Trainer',
  coach: 'Coach',
  bestuur: 'Bestuur',
  bar: 'Bar',
  evenement: 'Evenementen',
  tafel: 'Aantekentafel',
  ander: 'Iets anders',
} as const
export type Helpt = keyof typeof HELPT

export const leesHelpt = (v: unknown): Helpt[] => (Array.isArray(v) ? (Object.keys(HELPT) as Helpt[]).filter((k) => v.includes(k)) : [])
export const leesNota = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '')
