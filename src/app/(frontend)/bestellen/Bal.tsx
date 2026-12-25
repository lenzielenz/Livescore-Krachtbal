import type { Artikel } from '@/lib/winkel'

/** Een krachtbal in zijn kleur, met het gewicht erop. */
export function Bal({ a, maat = 92 }: { a: Pick<Artikel, 'code' | 'naam' | 'licht' | 'donker'>; maat?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={maat} height={maat} aria-hidden>
      <defs>
        <radialGradient id={`w-${a.code}`} cx="36%" cy="28%" r="82%">
          <stop offset="0" stopColor={a.licht} />
          <stop offset="1" stopColor={a.donker} />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill={`url(#w-${a.code})`} />
      <path d="M8 34Q50 62 92 34M5 57Q50 84 95 57M35 6Q17 50 37 95M66 6Q82 50 64 94" fill="none" stroke="#0004" strokeWidth="2" />
      <text x="50" y="57" textAnchor="middle" fontSize="19" fontWeight="800" fill="#06121f" stroke={a.licht} strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">
        {a.naam}
      </text>
    </svg>
  )
}
