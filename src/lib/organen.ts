// De comités van de federatie. De lijst staat in de code (zoals op krachtbal.be); wie erin zit, vult de
// federatie in op /beheer/comites. Een nieuw comité toevoegen kan daar ook. Puur: geen React, geen databank.

/** `s`: het jaar van de verkiezing. Een mandaat duurt vier jaar (lib/algemene-vergadering.ts mandaatTot). */
export type OrgaanLid = { n: string; f: string; u: number | null; s?: number | null }
export type Orgaan = { code: string; naam: string; kort: string; leden: OrgaanLid[]; publiek: boolean; eigen: boolean }

export const STANDAARD_ORGANEN: Pick<Orgaan, 'code' | 'naam' | 'kort'>[] = [
  { code: 'bestuur', naam: 'Bestuursorgaan', kort: 'Bestuur' },
  { code: 'nsc', naam: 'Nationaal Sportcomité', kort: 'NSC' },
  { code: 'src-wvl', naam: 'Scheidsrechterscomité West-Vlaanderen', kort: 'SR West' },
  { code: 'src-ovl', naam: 'Scheidsrechterscomité Oost-Vlaanderen, Antwerpen en Brabant', kort: 'SR Oost' },
  { code: 'limburg', naam: 'Regio Limburg', kort: 'Limburg' },
  { code: 'beroep', naam: 'Beroepscomité', kort: 'Beroep' },
  { code: 'weer', naam: 'Weercommissie', kort: 'Weer' },
]

const kort = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

const jaar = (v: unknown): number | null => (Number.isInteger(Number(v)) && Number(v) >= 1950 && Number(v) <= 2100 ? Number(v) : null)

/** Leden uit de databank of een aanvraag: enkel wie een naam heeft, hoogstens 40. */
export function leesLeden(v: unknown): OrgaanLid[] {
  if (!Array.isArray(v)) return []
  return v
    .slice(0, 40)
    .map((l: Record<string, unknown> | null) => ({ n: kort(l?.n, 80), f: kort(l?.f, 60), u: Number.isInteger(l?.u) && Number(l?.u) > 0 ? Number(l?.u) : null, ...(jaar(l?.s) ? { s: jaar(l?.s) } : {}) }))
    .filter((l) => l.n)
}

type Rij = { code: string; naam: string; kort?: string | null; leden?: unknown; publiek?: boolean | null }

export function organenLijst(rijen: Rij[]): Orgaan[] {
  const uitDb = new Map(rijen.map((r) => [r.code, r]))
  const maak = (r: Rij, eigen: boolean): Orgaan => ({ code: r.code, naam: r.naam, kort: r.kort || r.naam, leden: leesLeden(r.leden), publiek: r.publiek !== false, eigen })
  const vast = new Set(STANDAARD_ORGANEN.map((s) => s.code))
  return [...STANDAARD_ORGANEN.map((s) => maak(uitDb.get(s.code) ?? s, false)), ...rijen.filter((r) => !vast.has(r.code)).map((r) => maak(r, true))]
}
