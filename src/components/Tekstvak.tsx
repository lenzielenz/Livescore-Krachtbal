'use client'

import { useRef } from 'react'

// Een tekstvak met opmaakknoppen (lichte markdown, lib/tekst-html.ts). Wie de tekens kent, typt ze gewoon.
const KNOPPEN = [
  { t: 'Kop', voor: '## ', regel: true },
  { t: 'Vet', voor: '**', na: '**' },
  { t: 'Lijst', voor: '- ', regel: true },
  { t: 'Link', voor: '[', na: '](https://)' },
] as const

export function Tekstvak({ waarde, zet, label, rijen = 12 }: { waarde: string; zet: (t: string) => void; label: string; rijen?: number }) {
  const vak = useRef<HTMLTextAreaElement>(null)
  const pas = (k: (typeof KNOPPEN)[number]) => {
    const el = vak.current
    if (!el) return
    const { selectionStart: s, selectionEnd: e } = el
    let nieuw: string
    let cursor: number
    if ('regel' in k) {
      const begin = waarde.lastIndexOf('\n', s - 1) + 1
      const deel = waarde.slice(begin, e).split('\n').map((r) => k.voor + r).join('\n')
      nieuw = waarde.slice(0, begin) + deel + waarde.slice(e)
      cursor = begin + deel.length
    } else {
      const deel = k.voor + (waarde.slice(s, e) || 'tekst') + k.na
      nieuw = waarde.slice(0, s) + deel + waarde.slice(e)
      cursor = s + deel.length
    }
    zet(nieuw)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(cursor, cursor)
    })
  }
  return (
    <>
      <div className="inf-opmaak" role="toolbar" aria-label="Opmaak">
        {KNOPPEN.map((k) => (
          <button key={k.t} type="button" onClick={() => pas(k)}>
            {k.t}
          </button>
        ))}
      </div>
      <label>
        {label}
        <textarea ref={vak} rows={rijen} value={waarde} onChange={(e) => zet(e.target.value)} />
      </label>
    </>
  )
}
