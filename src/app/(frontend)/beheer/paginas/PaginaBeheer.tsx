'use client'

import { ExternalLink, EyeOff, Plus, RotateCcw, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { PaginaIcoon } from '@/components/PaginaIcoon'
import { Tekstvak } from '@/components/Tekstvak'
import { useActie } from '@/components/use-actie'
import { type Pagina, PAGINA_ICONEN } from '@/lib/paginas'

type Rij = Pagina & { html: string }
const NIEUW: Rij = { slug: '', titel: '', kort: '', icoon: 'info', tekst: '', zichtbaar: true, aangepast: false, eigen: true, html: '' }

export function PaginaBeheer({ paginas }: { paginas: Rij[] }) {
  const [open, setOpen] = useState<Rij | null>(null)
  const sluit = useCallback(() => setOpen(null), [])
  return (
    <>
      <div className="inf-lijst">
        {paginas.map((p) => (
          <button key={p.slug} type="button" onClick={() => setOpen(p)}>
            <PaginaIcoon naam={p.icoon} />
            <span>
              {p.titel}
              <small>{p.kort}</small>
            </span>
            {!p.zichtbaar && (
              <em>
                <EyeOff size={14} aria-label="Verborgen" />
              </em>
            )}
            {p.aangepast && !p.eigen && <em>Aangepast</em>}
          </button>
        ))}
        <button type="button" onClick={() => setOpen(NIEUW)}>
          <Plus size={26} aria-hidden />
          <span>Nieuwe pagina</span>
        </button>
      </div>
      {open && <Bewerk key={open.slug} p={open} sluit={sluit} />}
    </>
  )
}

function Bewerk({ p, sluit }: { p: Rij; sluit: () => void }) {
  const [v, setV] = useState(p)
  const [zeker, setZeker] = useState(false)
  const [bezig, doe] = useActie('/api/federatie/paginas')
  const weg = p.eigen ? 'Verwijderen' : 'Standaardtekst terug'
  return (
    <FedDialoog titel={p.slug ? p.titel : 'Nieuwe pagina'} onClose={sluit} breed>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          const { slug, titel, kort, icoon, tekst, zichtbaar } = v
          if (await doe({ actie: 'bewaar', slug, titel, kort, icoon, tekst, zichtbaar }, 'Bewaard')) sluit()
        }}
      >
        <label>
          Titel
          <input value={v.titel} maxLength={80} required onChange={(e) => setV({ ...v, titel: e.target.value })} />
        </label>
        <label>
          Eén regel op de tegel
          <input value={v.kort} maxLength={80} onChange={(e) => setV({ ...v, kort: e.target.value })} />
        </label>
        <div className="inf-iconen" role="group" aria-label="Icoon">
          {PAGINA_ICONEN.map((i) => (
            <button key={i} type="button" aria-pressed={v.icoon === i} aria-label={i} onClick={() => setV({ ...v, icoon: i })}>
              <PaginaIcoon naam={i} size={22} />
            </button>
          ))}
        </div>
        <Tekstvak label="Tekst" waarde={v.tekst} zet={(tekst) => setV((o) => ({ ...o, tekst }))} />
        <div className="inf-voet">
          <button type="button" className="db-knop" aria-pressed={!v.zichtbaar} onClick={() => setV({ ...v, zichtbaar: !v.zichtbaar })}>
            <EyeOff size={17} aria-hidden />
            {v.zichtbaar ? 'Verbergen' : 'Verborgen'}
          </button>
          {p.slug && p.aangepast && (
            <button
              type="button"
              className="db-knop"
              disabled={bezig}
              onClick={async () => {
                if (!zeker) return setZeker(true)
                if (await doe({ actie: 'weg', slug: p.slug }, p.eigen ? 'Verwijderd' : 'Teruggezet')) sluit()
              }}
            >
              {p.eigen ? <Trash2 size={17} aria-hidden /> : <RotateCcw size={17} aria-hidden />}
              {zeker ? 'Zeker?' : weg}
            </button>
          )}
          {p.slug && p.zichtbaar && (
            <Link className="db-knop" href={`/info/${p.slug}`} target="_blank">
              <ExternalLink size={17} aria-hidden />
              Bekijk
            </Link>
          )}
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig}>
            Bewaar
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
