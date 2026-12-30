import { KrachtbalIcon, type BalKleur } from '@/components/KrachtbalIcon'
import type { Artikel } from '@/lib/winkel'

/** Elk gewicht heeft zijn eigen kleur leder. */
const KLEUR: Record<string, BalKleur> = {
  'bal-0800': 'oranje',
  'bal-1000': 'geel',
  'bal-1500': 'roze',
  'bal-2000': 'rood',
  'bal-2500': 'lichtblauw',
  'bal-3000': 'blauw',
  'bal-4000': 'wit',
}

export function Bal({ a, maat = 104 }: { a: Pick<Artikel, 'code' | 'naam'>; maat?: number }) {
  return <KrachtbalIcon size={maat} kleur={KLEUR[a.code] ?? 'geel'} naam={`Krachtbal van ${a.naam}`} />
}
