import { KrachtbalIcon } from '@/components/KrachtbalIcon'
import type { Artikel } from '@/lib/winkel'

const donkerder = (kleur: string, deel: number) => `color-mix(in srgb, ${kleur} ${deel}%, black)`

/** De echte krachtbal (dezelfde als bij de reacties, met de naden en de rozet), in de kleur van zijn gewicht. */
export function Bal({ a, maat = 104 }: { a: Pick<Artikel, 'code' | 'naam' | 'licht' | 'donker'>; maat?: number }) {
  return (
    <KrachtbalIcon
      size={maat}
      tint={{
        id: a.code,
        naam: `Krachtbal van ${a.naam}`,
        hi: a.licht,
        mid: `color-mix(in srgb, ${a.licht} 35%, ${a.donker})`,
        edge: donkerder(a.donker, 82),
        seam: donkerder(a.donker, 58),
        ring: donkerder(a.donker, 68),
      }}
    />
  )
}
