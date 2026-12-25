// Ballen bestellen (/bestellen). Puur: geen React, geen databank (zie winkel-server.ts).
// De lijst en de prijzen komen van krachtbal.be (december 2026); de federatie past ze aan op /beheer/bestellingen.

export type Artikel = { code: string; naam: string; voor: string; prijs: number; voorraad: boolean; licht: string; donker: string }

export const ARTIKELEN: Artikel[] = [
  { code: 'bal-0800', naam: '800 g', voor: 'U8 en U10', prijs: 55, voorraad: true, licht: '#ffb057', donker: '#d9730d' },
  { code: 'bal-1000', naam: '1 kg', voor: 'U12, meisjes U14', prijs: 65, voorraad: true, licht: '#ffe27a', donker: '#d8a411' },
  { code: 'bal-1500', naam: '1,5 kg', voor: 'Meisjes U16', prijs: 70, voorraad: true, licht: '#ffd9d3', donker: '#d23a3a' },
  { code: 'bal-2000', naam: '2 kg', voor: 'Jongens U14, vrouwen', prijs: 75, voorraad: true, licht: '#ff9d92', donker: '#c62f2f' },
  { code: 'bal-2500', naam: '2,5 kg', voor: 'Jongens U16', prijs: 85, voorraad: false, licht: '#dbe8ff', donker: '#2f74d0' },
  { code: 'bal-3000', naam: '3 kg', voor: 'Jongens U18', prijs: 95, voorraad: true, licht: '#8cb8ff', donker: '#1f5bb0' },
  { code: 'bal-4000', naam: '4 kg', voor: 'Mannen', prijs: 115, voorraad: true, licht: '#ffffff', donker: '#c3c8c5' },
]
/** Verzenden, per bal. */
export const VERZENDING = { code: 'verzending', prijs: 10 }

export const BESTEL_STATUS = ['nieuw', 'klaar', 'afgerond', 'geannuleerd'] as const
export type BestelStatus = (typeof BESTEL_STATUS)[number]
export const statusNaam = (s: BestelStatus, levering: Levering): string => ({ nieuw: 'Nieuw', klaar: levering === 'verzenden' ? 'Verzonden' : 'Klaar om af te halen', afgerond: 'Afgerond', geannuleerd: 'Geannuleerd' })[s]
export type Levering = 'afhalen' | 'verzenden'
/** Zoals besteld: de prijs van toen blijft. */
export type BestelLijn = { code: string; naam: string; prijs: number; aantal: number }

type Rij = { code: string; prijs?: number | null; voorraad?: boolean | null }
export function metPrijzen(rijen: Rij[]): { artikelen: Artikel[]; verzending: number } {
  const m = new Map(rijen.map((r) => [r.code, r]))
  const prijs = (code: string, d: number) => {
    const p = m.get(code)?.prijs
    return typeof p === 'number' && p >= 0 ? p : d
  }
  return { artikelen: ARTIKELEN.map((a) => ({ ...a, prijs: prijs(a.code, a.prijs), voorraad: m.get(a.code)?.voorraad ?? a.voorraad })), verzending: prijs(VERZENDING.code, VERZENDING.prijs) }
}

/** Wat iemand bestelt, tegen de prijzen van nu. null = leeg, onbekend of niet in voorraad. */
export function maakLijnen(v: unknown, artikelen: Artikel[]): BestelLijn[] | null {
  if (!v || typeof v !== 'object') return null
  const uit: BestelLijn[] = []
  for (const [code, n] of Object.entries(v as Record<string, unknown>)) {
    const aantal = Number(n)
    if (aantal === 0) continue
    const a = artikelen.find((x) => x.code === code)
    if (!a?.voorraad || !Number.isInteger(aantal) || aantal < 0 || aantal > 50) return null
    uit.push({ code, naam: `Krachtbal ${a.naam}`, prijs: a.prijs, aantal })
  }
  return uit.length ? uit : null
}

export const aantalBallen = (l: Pick<BestelLijn, 'aantal'>[]): number => l.reduce((s, x) => s + x.aantal, 0)
/** In centen gerekend, zodat er nooit een cent verspringt. */
export const totaalVan = (l: Pick<BestelLijn, 'aantal' | 'prijs'>[], verzendPrijs: number): number => (l.reduce((s, x) => s + x.aantal * Math.round(x.prijs * 100), 0) + aantalBallen(l) * Math.round(verzendPrijs * 100)) / 100
export const leesLijnen = (v: unknown): BestelLijn[] => (Array.isArray(v) ? (v as BestelLijn[]) : [])
export const euroNl = (n: number): string => `€ ${(Number.isInteger(n) ? String(n) : n.toFixed(2)).replace('.', ',')}`
