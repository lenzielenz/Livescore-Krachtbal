// De loopbaan van een scheidsrechter: theorie → praktijk → stage → brevet (RVIO art. 6.3, 40 en 44.3, RCVK item 5
// en 43). Puur. Het brevet geeft het scheidsrechterscomité na examen en een positieve stage; zonder vergunning voor
// het lopende seizoen is het ongeldig. In welke fase iemand zit, volgt uit wat er genoteerd is en staat nergens apart.

export type Examen = { op: string; geslaagd: boolean; score: number | null; door: string }
export type SeizoenAntwoord = 'ja' | 'soms' | 'nee'
export type SrLoopbaan = {
  gestart: string | null
  theorie: Examen | null
  praktijk: Examen | null
  /** Hoeveel gunstige stagewedstrijden nodig zijn. Het reglement noemt geen getal. */
  stageDoel: number
  brevetNr: string
  brevetOp: string | null
  inactief: boolean
  begeleider: number | null
  club: number | null
  /** Per startjaar: fluit hij dat seizoen? */
  seizoenen: Record<string, SeizoenAntwoord>
}
export const STAGE_DOEL = 3

export const SR_FASEN = ['theorie', 'praktijk', 'stage', 'toekennen', 'brevet'] as const
export type SrFase = (typeof SR_FASEN)[number]
export const FASE_LABEL: Record<SrFase, string> = { theorie: 'Theorie', praktijk: 'Praktijk', stage: 'Stage', toekennen: 'Brevet geven', brevet: 'Brevet' }

/** Zonder dossier was iemand al scheidsrechter voor dit platform er was: hij houdt zijn brevet. */
export function srFase(l: SrLoopbaan | null | undefined, gunstig: number): SrFase {
  if (!l || l.brevetOp || !l.gestart) return 'brevet'
  if (!l.theorie?.geslaagd) return 'theorie'
  if (!l.praktijk?.geslaagd) return 'praktijk'
  return gunstig < l.stageDoel ? 'stage' : 'toekennen'
}

/** Waarom deze persoon nu geen wedstrijd mag leiden, of null. Een stagiair mag (RCVK item 43b). */
export function srBeletsel(l: SrLoopbaan | null | undefined, gunstig: number, lid: boolean | null): string | null {
  if (l?.inactief) return 'inactief'
  const f = srFase(l, gunstig)
  if (f === 'theorie' || f === 'praktijk') return 'nog geen examen'
  return lid === false ? 'geen vergunning' : null
}

/** Is dit lid in orde voor het lopende seizoen? Null = we kennen zijn lidfiche niet. */
export function lidInOrde(p: { soortLid?: string | null; vergunningsstatus?: string | null; registratieStatus?: string | null; actief?: boolean | null } | null | undefined): boolean | null {
  if (!p) return null
  if (p.actief === false) return false
  return p.soortLid === 'lid' ? p.registratieStatus !== 'afgekeurd' : p.vergunningsstatus === 'geldig'
}

export const CRITERIA = ['regels', 'plaats', 'gezag', 'contact', 'blad'] as const
export type Criterium = (typeof CRITERIA)[number]
export const CRITERIUM: Record<Criterium, { i: string; t: string }> = {
  regels: { i: '📖', t: 'Spelregels' },
  plaats: { i: '👣', t: 'Plaatsing' },
  gezag: { i: '✋', t: 'Gezag' },
  contact: { i: '💬', t: 'Contact' },
  blad: { i: '📝', t: 'Blad' },
}
export type Scores = Partial<Record<Criterium, number>>
export function leesScores(v: unknown): Scores | null {
  const uit: Scores = {}
  for (const c of CRITERIA) {
    const n = Number((v as Record<string, unknown> | null)?.[c])
    if (!Number.isInteger(n) || n < 1 || n > 5) return null
    uit[c] = n
  }
  return uit
}
export const gemiddelde = (s: Scores): number => {
  const l = Object.values(s)
  return l.length ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : 0
}

/**
 * Beantwoordde hij meer dan de helft van de oproepen negatief (RVIO art. 23.3)? Een oproep is een speeldag waarop hij
 * antwoordde; een dag telt als neen als hij geen enkel dagdeel kan.
 */
export function weigering(dagen: { ja: boolean; nee: boolean }[]): { ja: number; nee: number; teVeel: boolean } {
  const ja = dagen.filter((d) => d.ja).length
  const nee = dagen.filter((d) => d.nee && !d.ja).length
  return { ja, nee, teVeel: nee > ja && ja + nee >= 4 }
}

const examen = (v: unknown): Examen | null => {
  const e = v as Partial<Examen> | null
  return e && typeof e === 'object' && typeof e.op === 'string' ? { op: e.op, geslaagd: e.geslaagd === true, score: typeof e.score === 'number' ? e.score : null, door: String(e.door ?? '') } : null
}
const id = (v: unknown): number | null => {
  const x = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return x == null || !Number.isFinite(Number(x)) ? null : Number(x)
}
export function leesLoopbaan(d: Record<string, unknown>): SrLoopbaan {
  return {
    gestart: typeof d.gestart === 'string' ? d.gestart : null,
    theorie: examen(d.theorie),
    praktijk: examen(d.praktijk),
    stageDoel: Number(d.stageDoel) >= 1 ? Number(d.stageDoel) : STAGE_DOEL,
    brevetNr: String(d.brevetNr ?? ''),
    brevetOp: typeof d.brevetOp === 'string' ? d.brevetOp : null,
    inactief: d.inactief === true,
    begeleider: id(d.begeleider),
    club: id(d.club),
    seizoenen: d.seizoenen && typeof d.seizoenen === 'object' ? (d.seizoenen as SrLoopbaan['seizoenen']) : {},
  }
}
