// Robots die veel opvragen en waar het platform niets aan heeft (gemeten op 2026-12-22: samen een derde van alle
// aanvragen in drie dagen). Bewust een korte lijst: zoekmachines (Google, Bing, Apple) en de linkvoorbeelden van
// Facebook, Instagram en WhatsApp (facebookexternalhit, WhatsApp) horen hier NIET in.

export const GEWEERDE_ROBOTS = [
  'meta-externalagent', // verzamelt tekst voor Meta's AI; iets anders dan facebookexternalhit
  'SERankingBacklinksBot',
  'SemrushBot',
  'AhrefsBot',
  'MJ12bot',
  'DotBot',
] as const

const PATROON = new RegExp(GEWEERDE_ROBOTS.join('|'), 'i')

export function isGeweerdeRobot(userAgent: string | null | undefined): boolean {
  return PATROON.test(userAgent ?? '')
}
