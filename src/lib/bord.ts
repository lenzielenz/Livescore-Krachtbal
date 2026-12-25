// Kanbanborden: de vorm en de regels zonder databank, voor scherm en server samen.

export type BordSoort = 'eigen' | 'club' | 'federatie'
export type BordKolom = { id: string; naam: string }
export type BordKaart = { id: number; kolom: string; titel: string; wie: number | null; tegen: string | null; kleur: Kleur | null }
export type Bord = { id: number; naam: string; soort: BordSoort; magWeg: boolean; kolommen: BordKolom[]; kaarten: BordKaart[]; mensen: { id: number; naam: string }[] }

export const KLEUREN = ['blauw', 'groen', 'geel', 'rood', 'paars'] as const
export type Kleur = (typeof KLEUREN)[number]
export const SOORT_NAAM: Record<BordSoort, string> = { eigen: 'Enkel ik', club: 'Clubstaf', federatie: 'Federatie' }
export const MAX_KOLOMMEN = 6
export const STANDAARD_KOLOMMEN: BordKolom[] = [
  { id: 'doen', naam: 'Te doen' },
  { id: 'bezig', naam: 'Bezig' },
  { id: 'klaar', naam: 'Klaar' },
]

export const isKleur = (v: unknown): v is Kleur => (KLEUREN as readonly unknown[]).includes(v)

/** Kolommen uit de databank of een aanvraag. null = ongeldig. */
export function leesKolommen(v: unknown): BordKolom[] | null {
  if (!Array.isArray(v) || !v.length || v.length > MAX_KOLOMMEN) return null
  const uit: BordKolom[] = []
  for (const x of v as Record<string, unknown>[]) {
    const id = typeof x?.id === 'string' ? x.id : ''
    const naam = typeof x?.naam === 'string' ? x.naam.trim().slice(0, 30) : ''
    if (!/^[a-z0-9]{1,12}$/.test(id) || !naam || uit.some((k) => k.id === id)) return null
    uit.push({ id, naam })
  }
  return uit
}

/** Een kaart verplaatsen: naar `kolom`, vóór kaart `voor` (null = onderaan). */
export function verzet(kaarten: BordKaart[], id: number, kolom: string, voor: number | null): BordKaart[] {
  const k = kaarten.find((x) => x.id === id)
  if (!k || voor === id) return kaarten
  const rest = kaarten.filter((x) => x.id !== id)
  const plek = voor == null ? -1 : rest.findIndex((x) => x.id === voor && x.kolom === kolom)
  const nieuw = { ...k, kolom }
  return plek < 0 ? [...rest, nieuw] : [...rest.slice(0, plek), nieuw, ...rest.slice(plek)]
}
