import type { CSSProperties } from 'react'

import type { KrachtbalKleur } from '@/lib/reeksen'

/** De kleuren per reeks (dames rood, heren wit, U12/U14 geel, U16/U18 blauw) en de extra gewichten in de winkel. */
export type BalKleur = KrachtbalKleur | 'oranje' | 'roze' | 'lichtblauw'

/**
 * De krachtbal: acht bolle schelpen, diepe naden en een ronde dop. Overal hetzelfde 3D-model, in beeld gebracht door
 * `scripts/ballen/render.mjs`. Teken nergens een eigen bal en gebruik geen voetbal of volleybal.
 */
export function KrachtbalIcon({
  size = '1.1em',
  kleur = 'wit',
  className,
  style,
  naam = 'krachtbal',
}: {
  size?: string | number
  kleur?: BalKleur
  className?: string
  style?: CSSProperties
  /** Voor wie het beeld niet ziet; leeg = enkel versiering. */
  naam?: string
}) {
  // Vanaf 48 px het grote beeld, met KRACHTBAL op de schelp; kleiner leest die tekst toch niet.
  const groot = typeof size === 'number' && size >= 48
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/ballen/${kleur}${groot ? '-groot' : ''}.webp`} alt={naam} className={className} draggable={false} style={{ width: size, height: size, maxWidth: 'none', ...style }} />
}
