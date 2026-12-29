'use client'

import { useRouter } from 'next/navigation'

// Reeks- en seizoenkeuze voor de rangschikking: navigeert naar /rangschikking?reeks=…&seizoen=…
export function ReeksPicker({ reeks, options, seizoen, seizoenen }: { reeks: string; options: { value: string; label: string }[]; seizoen: string; seizoenen: string[] }) {
  const router = useRouter()
  const ga = (r: string, s: string) => router.push(`/rangschikking?reeks=${r}${s !== seizoenen[0] ? `&seizoen=${s}` : ''}`)
  return (
    <>
      <select className="rang-picker" value={reeks} onChange={(e) => ga(e.target.value, seizoen)} aria-label="Kies een reeks">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {seizoenen.length > 1 && (
        <select className="rang-picker rang-seizoen" value={seizoen} onChange={(e) => ga(reeks, e.target.value)} aria-label="Kies een seizoen">
          {seizoenen.map((s) => (
            <option key={s} value={s}>
              {s.slice(2, 4)}–{s.slice(7)}
            </option>
          ))}
        </select>
      )}
    </>
  )
}
