import { AGE_CATEGORIES, categorieVoorGeboortedatum } from './age-categories'
import { dateStrBE, shiftDateStr } from './datetime'
import { centen, euro, ogmCijfers, ogmOpmaken } from './facturatie'

// Het lidgeld dat een CLUB aan haar leden vraagt (los van de facturen van de federatie aan de clubs).
// Zelfde kernregel als bij die facturen: een betaling is een feit, en of een lid betaald heeft wordt altijd
// berekend uit de betalingen — nooit opgeslagen. Puur: geen databank.

export const LIDGELD_SOORTEN = [...AGE_CATEGORIES, 'lid', 'uitleen'] as const
export type LidgeldSoort = (typeof LIDGELD_SOORTEN)[number]
export type Tarieven = Partial<Record<LidgeldSoort, number>>
export const SOORT_LABEL = (s: string): string => (s === 'senioren' ? 'Senioren' : s === 'lid' ? 'Lid (speelt niet)' : s === 'uitleen' ? 'Speler op uitleenbasis' : s)

export const MAX_SCHIJVEN = 6

export type Schijf = { bedrag: number; vervaldag: string }
/** Wie op dag `na` te laat is, betaalt `bedrag` extra. */
export type Toeslag = { na: string; bedrag: number }
export const MAX_TOESLAGEN = 2
export type Stand = 'betaald' | 'open' | 'deels' | 'laat' | 'kwijt'
export type LidgeldBeeld = { stand: Stand; totaal: number; /** Waarvan toeslag omdat het te laat was. */ toeslag: number; betaald: number; open: number; volgende: (Schijf & { nr: number; open: number }) | null }

/** Welk tarief geldt voor dit lid? Een niet-spelend lid heeft zijn eigen tarief. */
export function soortVoor(birthDate: string | Date | null | undefined, soortLid: string | null | undefined, startJaar: number): LidgeldSoort | null {
  return soortLid === 'lid' ? 'lid' : categorieVoorGeboortedatum(birthDate, startJaar)
}

/** Alleen geldige bedragen (0 < bedrag ≤ 5000), op centen. */
export function leesTarieven(v: unknown): Tarieven {
  const uit: Tarieven = {}
  if (v && typeof v === 'object') {
    for (const s of LIDGELD_SOORTEN) {
      const n = Number((v as Record<string, unknown>)[s])
      if (Number.isFinite(n) && n > 0 && n <= 5000) uit[s] = euro(centen(n))
    }
  }
  return uit
}

/** Zelfde dag, `n` maanden later; bestaat die dag niet (31 → februari), dan de laatste van de maand. */
export function plusMaanden(dag: string, n: number): string {
  const [y, m, d] = dag.split('-').map(Number)
  const laatste = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, laatste))).toISOString().slice(0, 10)
}

/** Het bedrag in schijven, één per maand. De centen die niet deelbaar zijn, zitten in de eerste schijven. */
export function maakSchijven(bedrag: number, aantal: number, binnenDagen: number, vandaag: string): Schijf[] {
  const n = Math.min(MAX_SCHIJVEN, Math.max(1, Math.floor(aantal) || 1))
  const c = centen(bedrag)
  const eerste = shiftDateStr(vandaag, binnenDagen)
  return Array.from({ length: n }, (_, i) => ({ bedrag: euro(Math.floor(c / n) + (i < c % n ? 1 : 0)), vervaldag: plusMaanden(eerste, i) }))
}

/** Geldige toeslagen, op datum. */
export function leesToeslagen(v: unknown): Toeslag[] {
  if (!Array.isArray(v)) return []
  return (v as Record<string, unknown>[])
    .map((x) => ({ na: typeof x?.na === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.na) ? x.na : '', bedrag: euro(centen(Number(x?.bedrag) || 0)) }))
    .filter((x) => x.na && x.bedrag > 0 && x.bedrag <= 500)
    .sort((a, b) => a.na.localeCompare(b.na))
    .slice(0, MAX_TOESLAGEN)
}

/** Welke toeslagen gelden er? Enkel wie op die dag een vervallen schijf open had staan: wie in schijven betaalt en
 *  op tijd is, of pas later lid werd, betaalt niets extra. */
function geldigeToeslagen(schijven: Schijf[], betalingen: { bedrag: number; datum: string }[], toeslagen: Toeslag[], vandaag: string): Schijf[] {
  const uit: Schijf[] = []
  for (const t of toeslagen) {
    if (vandaag <= t.na) break
    const nodig = [...schijven.filter((s) => s.vervaldag <= t.na), ...uit].reduce((n, s) => n + centen(s.bedrag), 0)
    const binnen = betalingen.filter((b) => b.datum <= t.na).reduce((n, b) => n + centen(b.bedrag), 0)
    if (binnen < nodig) uit.push({ bedrag: t.bedrag, vervaldag: t.na })
  }
  return uit
}

export function lidgeldBeeld(gewoon: Schijf[], betalingen: { bedrag: number; datum: string }[], kwijt: boolean, vandaag = dateStrBE(), toeslagen: Toeslag[] = []): LidgeldBeeld {
  const extra = geldigeToeslagen(gewoon, betalingen, toeslagen, vandaag)
  const schijven = [...gewoon, ...extra]
  const totaal = schijven.reduce((t, s) => t + centen(s.bedrag), 0)
  const betaald = betalingen.reduce((t, b) => t + centen(b.bedrag), 0)
  const open = kwijt ? 0 : Math.max(0, totaal - betaald)
  let volgende: LidgeldBeeld['volgende'] = null
  let gedekt = betaald
  for (const [i, s] of schijven.entries()) {
    const c = centen(s.bedrag)
    if (gedekt >= c) {
      gedekt -= c
      continue
    }
    volgende = { ...s, nr: i + 1, open: euro(c - gedekt) }
    break
  }
  if (open === 0) volgende = null
  const stand: Stand = kwijt ? 'kwijt' : open === 0 ? 'betaald' : volgende && volgende.vervaldag < vandaag ? 'laat' : betaald > 0 ? 'deels' : 'open'
  return { stand, totaal: euro(totaal), toeslag: euro(extra.reduce((t, s) => t + centen(s.bedrag), 0)), betaald: euro(betaald), open: euro(open), volgende }
}

// De gestructureerde mededeling volgt uit het nummer van het lidgeld: 9 + negen cijfers. De 9 houdt ze uit
// de buurt van de facturen van de federatie (die beginnen met een jaartal).
export const lidgeldOgm = (id: number): string => ogmOpmaken(`9${String(id).padStart(9, '0')}`)
export function lidgeldIdUitOgm(ogm: string): number | null {
  const c = ogmCijfers(ogm)
  return c && c[0] === '9' ? Number(c.slice(1, 10)) : null
}

/** Een geldig IBAN (vorm en controlegetal), zonder spaties; anders null. */
export function geldigIban(v: unknown): string | null {
  const s = String(v ?? '').replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith('BE') && s.length !== 16)) return null
  const cijfers = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55))
  return BigInt(cijfers) % 97n === 1n ? s : null
}
export const ibanTekst = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ')
