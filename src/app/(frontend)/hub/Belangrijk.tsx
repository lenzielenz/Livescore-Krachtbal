'use client'

import { Check, CircleAlert } from 'lucide-react'
import Link from 'next/link'

import { useActie } from '@/components/use-actie'
import type { Belangrijk as Een } from '@/lib/berichten'

/** Belangrijke berichten die ik nog niet bevestigde: bovenaan Start, tot ik "Gelezen" tik. */
export function Belangrijk({ lijst }: { lijst: Een[] }) {
  const [bezig, doe] = useActie('/api/berichten')
  return (
    <section className="hub-sec bg" aria-label="Belangrijk">
      {lijst.map((b) => (
        <article key={b.id}>
          <CircleAlert size={22} aria-hidden />
          <Link href={`/berichten?g=${encodeURIComponent(b.sleutel)}`}>
            <strong>{b.titel}</strong>
            <span>{b.tekst}</span>
            <small>{b.wie}</small>
          </Link>
          <button type="button" disabled={bezig} onClick={() => void doe({ g: b.sleutel, actie: 'las', bericht: b.id })}>
            <Check size={18} strokeWidth={3} aria-hidden /> Gelezen
          </button>
        </article>
      ))}
    </section>
  )
}
