import { balgewichtKg, type Geslacht } from './balgewicht'
import { type Category, categoryConfig, type TournamentCategory } from './categories'

// Zo speel je krachtbal: de tekeningen op /krachtbal als gegevens. Een tafereel is een reeks beelden; tussen
// twee beelden lopen de spelers naar hun nieuwe plaats en vliegt de bal. Plaatsen in tekeneenheden op een veld
// van 480 x 200, lengte op schaal: 46 m, doelgebied 10 m, vrijeworplijn 4 m voor de doellijn.
// De cijfers (worpen, minuten, ballen) komen uit dezelfde modules als de live telling, nooit uit deze tekst.
//
// Puur: geen React, geen databank.

export const VELD = { l: 480, b: 200, doelA: 104, vrijA: 146, midden: 240, vrijB: 334, doelB: 376 } as const

export type Punt = [number, number]
export type Beeld = {
  /** Duur in milliseconden. */
  ms: number
  a: Punt[]
  b: Punt[]
  /** De bal: van, naar en hoe hoog (0 = in de handen). */
  bal: { van: Punt; naar: Punt; h: number }
  /** Laat een spoor achter met dit nummer. */
  worp?: number
  /** Wat er op het veld oplicht. */
  licht?: 'doelen' | 'midden' | 'afstand' | 'zijlijn'
  /** Kort woord dat bij de bal opspringt. */
  roep?: { t: string; goed: boolean }
}
export type Tafereel = { k: string; titel: string; tekst: string; beelden: Beeld[] }

const A0: Punt[] = [[146, 100], [190, 45], [190, 155], [262, 100]]
const B0: Punt[] = [[404, 100], [330, 45], [330, 155], [285, 70]]

export const TAFERELEN: Tafereel[] = [
  {
    k: 'ploegen',
    titel: '4 tegen 4',
    tekst: 'Laat de bal vallen in het doelgebied van de ander.',
    beelden: [
      { ms: 1500, a: [[60, 100], [60, 50], [60, 150], [90, 100]], b: [[420, 100], [420, 50], [420, 150], [390, 100]], bal: { van: [60, 100], naar: [60, 100], h: 0 } },
      { ms: 1800, a: A0, b: B0, bal: { van: [60, 100], naar: [146, 100], h: 0 }, licht: 'doelen' },
      { ms: 1500, a: A0, b: B0, bal: { van: [146, 100], naar: [146, 100], h: 0 }, licht: 'doelen' },
    ],
  },
  {
    k: 'vooruit',
    titel: 'Gooi vooruit',
    tekst: 'Waar de bal valt, gooit een ploegmaat verder. Nooit twee keer dezelfde speler.',
    beelden: [
      { ms: 900, a: A0, b: B0, bal: { van: [146, 100], naar: [146, 100], h: 0 } },
      { ms: 1500, a: [[150, 100], [205, 70], [190, 155], [262, 120]], b: B0, bal: { van: [146, 100], naar: [222, 84], h: 70 }, worp: 1 },
      { ms: 900, a: [[165, 110], [222, 84], [215, 150], [275, 130]], b: [[404, 100], [345, 50], [345, 150], [300, 80]], bal: { van: [222, 84], naar: [222, 84], h: 0 } },
      { ms: 1500, a: [[180, 110], [226, 84], [285, 135], [290, 125]], b: [[404, 100], [352, 55], [350, 150], [330, 95]], bal: { van: [222, 84], naar: [303, 122], h: 74 }, worp: 2 },
      { ms: 1200, a: [[190, 110], [240, 80], [303, 122], [285, 95]], b: [[410, 100], [360, 60], [356, 155], [345, 100]], bal: { van: [303, 122], naar: [303, 122], h: 0 }, licht: 'midden' },
    ],
  },
  {
    k: 'scoren',
    titel: 'Scoor',
    tekst: 'Je hebt 3 worpen. Tot en met U14 zijn het er 4.',
    beelden: [
      { ms: 1000, a: [[150, 100], [205, 70], [190, 155], [262, 120]], b: B0, bal: { van: [146, 100], naar: [222, 84], h: 70 }, worp: 1 },
      { ms: 300, a: [[165, 110], [222, 84], [285, 135], [275, 130]], b: B0, bal: { van: [222, 84], naar: [222, 84], h: 0 } },
      { ms: 1000, a: [[180, 110], [226, 84], [300, 130], [290, 100]], b: [[404, 100], [352, 55], [350, 150], [330, 95]], bal: { van: [222, 84], naar: [310, 122], h: 74 }, worp: 2 },
      { ms: 400, a: [[190, 110], [240, 80], [310, 122], [295, 85]], b: [[410, 90], [372, 55], [366, 160], [352, 95]], bal: { van: [310, 122], naar: [310, 122], h: 0 } },
      { ms: 1500, a: [[190, 110], [240, 80], [318, 122], [295, 85]], b: [[418, 100], [396, 60], [388, 165], [360, 95]], bal: { van: [310, 122], naar: [432, 138], h: 84 }, worp: 3, licht: 'doelen' },
      { ms: 1900, a: [[215, 110], [262, 80], [325, 122], [305, 85]], b: [[424, 112], [400, 70], [398, 165], [364, 95]], bal: { van: [432, 138], naar: [432, 138], h: 0 }, licht: 'doelen', roep: { t: 'Punt!', goed: true } },
    ],
  },
  {
    k: 'vangen',
    titel: 'Vang de bal',
    tekst: 'Gevangen? Dan valt jouw ploeg aan, van op die plek.',
    beelden: [
      { ms: 800, a: [[190, 110], [240, 80], [262, 122], [285, 85]], b: [[410, 90], [350, 60], [346, 152], [325, 95]], bal: { van: [262, 122], naar: [262, 122], h: 0 } },
      { ms: 1500, a: [[190, 110], [240, 80], [268, 122], [285, 85]], b: [[410, 95], [352, 66], [350, 140], [328, 95]], bal: { van: [262, 122], naar: [350, 140], h: 70 }, worp: 1 },
      { ms: 1300, a: [[150, 100], [205, 70], [215, 140], [250, 90]], b: [[380, 95], [330, 66], [350, 140], [305, 100]], bal: { van: [350, 140], naar: [350, 140], h: 0 }, roep: { t: 'Gevangen', goed: true } },
      { ms: 1500, a: [[130, 100], [180, 62], [185, 145], [215, 95]], b: [[360, 95], [268, 72], [340, 140], [262, 100]], bal: { van: [350, 140], naar: [258, 82], h: 72 }, worp: 1 },
      { ms: 1000, a: [[120, 100], [175, 62], [180, 145], [205, 95]], b: [[350, 95], [258, 82], [320, 140], [250, 110]], bal: { van: [258, 82], naar: [258, 82], h: 0 } },
    ],
  },
  {
    k: 'verdedigen',
    titel: 'Blijf 2 meter weg',
    tekst: 'Geen lichamelijk contact. En gooien doe je binnen 5 seconden.',
    beelden: [
      { ms: 1200, a: [[190, 110], [240, 70], [270, 100], [300, 150]], b: [[410, 100], [360, 60], [356, 150], [340, 100]], bal: { van: [270, 100], naar: [270, 100], h: 0 } },
      { ms: 2600, a: [[190, 110], [240, 70], [270, 100], [300, 150]], b: [[410, 100], [345, 62], [345, 142], [317, 100]], bal: { van: [270, 100], naar: [270, 100], h: 0 }, licht: 'afstand' },
      { ms: 1300, a: [[200, 110], [250, 70], [276, 100], [310, 150]], b: [[414, 100], [370, 76], [366, 132], [312, 100]], bal: { van: [270, 100], naar: [352, 104], h: 86 }, worp: 1 },
      { ms: 800, a: [[210, 110], [262, 74], [280, 100], [330, 130]], b: [[412, 100], [372, 84], [368, 126], [330, 90]], bal: { van: [352, 104], naar: [352, 104], h: 0 } },
    ],
  },
  {
    k: 'buiten',
    titel: 'Buiten',
    tekst: 'Bal voor de ander. Drie keer je laatste worp rechtstreeks buiten? Vrije worp voor de ander.',
    beelden: [
      { ms: 800, a: [[190, 110], [240, 70], [270, 110], [300, 150]], b: [[410, 100], [350, 60], [350, 150], [320, 100]], bal: { van: [270, 110], naar: [270, 110], h: 0 } },
      { ms: 1500, a: [[195, 110], [245, 70], [276, 110], [305, 150]], b: [[410, 100], [352, 56], [352, 150], [322, 90]], bal: { van: [270, 110], naar: [358, 12], h: 60 }, worp: 1, licht: 'zijlijn' },
      { ms: 1300, a: [[180, 110], [215, 70], [235, 120], [262, 140]], b: [[400, 100], [358, 14], [340, 120], [310, 80]], bal: { van: [358, 12], naar: [358, 14], h: 0 }, licht: 'zijlijn', roep: { t: 'Buiten', goed: false } },
      { ms: 1300, a: [[160, 110], [195, 70], [205, 130], [232, 110]], b: [[390, 100], [354, 20], [322, 110], [296, 78]], bal: { van: [358, 14], naar: [300, 74], h: 36 } },
    ],
  },
]

export const duurVan = (t: Tafereel): number => t.beelden.reduce((s, b) => s + b.ms, 0)

// ── De bal per leeftijd ─────────────────────────────────────────────────────

export const LEEFTIJDEN: { c: TournamentCategory; jaar: string }[] = [
  { c: 'U8', jaar: '6-7' },
  { c: 'U10', jaar: '8-9' },
  { c: 'U12', jaar: '10-11' },
  { c: 'U14', jaar: '12-13' },
  { c: 'U16', jaar: '14-15' },
  { c: 'U18', jaar: '16-17' },
  { c: 'U20', jaar: '18-19' },
  { c: 'senioren', jaar: '20+' },
]

/** Diameter op de platte vlakken: het midden van de marges in de RCVK 2026 (§3.1). */
const DIAMETER: Record<number, number> = { 0.8: 24, 1: 28.5, 1.5: 30, 2: 30, 2.5: 34, 3: 34, 4: 35 }

export type Speelkaart = { gewicht: string; cm: number; worpen: number; helft: number | null }

/** Wat er geldt voor deze leeftijd. `helft` is null bij U8 en U10: die spelen tornooien, geen competitie. */
export function speelkaart(c: TournamentCategory, g: Geslacht): Speelkaart {
  const klein = c === 'U8' || c === 'U10'
  const kg = klein ? 0.8 : balgewichtKg(c as Category, g === 'dames' ? 'LD' : 'LH')
  const cfg = categoryConfig(c)
  return {
    gewicht: kg < 1 ? `${Math.round(kg * 1000)} g` : `${String(kg).replace('.', ',')} kg`,
    cm: DIAMETER[kg] ?? 35,
    worpen: cfg.throwsFromOwnHalf,
    helft: klein ? null : cfg.halfDurationSeconds / 60,
  }
}
