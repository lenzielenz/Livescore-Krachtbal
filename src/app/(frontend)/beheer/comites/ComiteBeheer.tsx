'use client'

import { Eye, EyeOff, Plus, Trash2, Users, X } from 'lucide-react'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { useActie } from '@/components/use-actie'

type Lid = { n: string; f: string; mail: string; s: string }
type Comite = { code: string; naam: string; kort: string; publiek: boolean; eigen: boolean; leden: Lid[] }
const LEEG: Lid = { n: '', f: '', mail: '', s: '' }

export function ComiteBeheer({ comites }: { comites: Comite[] }) {
  const [open, setOpen] = useState<Comite | null>(null)
  const sluit = useCallback(() => setOpen(null), [])
  return (
    <>
      <div className="inf-lijst">
        {comites.map((c) => (
          <button key={c.code} type="button" onClick={() => setOpen(c)}>
            <Users size={24} aria-hidden />
            <span>
              {c.naam}
              <small>{c.leden.map((l) => l.n).join(', ') || 'Nog niemand'}</small>
            </span>
            {c.leden.length > 0 && <em>{c.leden.length}</em>}
          </button>
        ))}
        <button type="button" onClick={() => setOpen({ code: '', naam: '', kort: '', publiek: true, eigen: true, leden: [] })}>
          <Plus size={24} aria-hidden />
          <span>Nieuw comité</span>
        </button>
      </div>
      {open && <Bewerk key={open.code} c={open} sluit={sluit} />}
    </>
  )
}

function Bewerk({ c, sluit }: { c: Comite; sluit: () => void }) {
  const [v, setV] = useState({ ...c, leden: [...c.leden, LEEG] })
  const [bezig, doe] = useActie('/api/federatie/comites')
  const lid = (i: number, d: Partial<Lid>) =>
    setV((o) => {
      const leden = o.leden.map((l, k) => (k === i ? { ...l, ...d } : l))
      // Er staat altijd één lege rij onderaan klaar.
      return { ...o, leden: leden.at(-1)?.n ? [...leden, LEEG] : leden }
    })
  return (
    <FedDialoog titel={c.code ? c.naam : 'Nieuw comité'} onClose={sluit} breed>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await doe({ actie: 'bewaar', code: v.code, naam: v.naam, kort: v.kort, publiek: v.publiek, leden: v.leden.filter((l) => l.n.trim()) }, 'Bewaard')) sluit()
        }}
      >
        <label>
          Naam
          <input value={v.naam} required maxLength={100} onChange={(e) => setV({ ...v, naam: e.target.value })} />
        </label>
        <div className="inf-leden">
          {v.leden.map((l, i) => (
            <div key={i}>
              <input aria-label="Naam" placeholder="Naam" value={l.n} maxLength={80} onChange={(e) => lid(i, { n: e.target.value })} />
              <input aria-label="Functie" placeholder="Functie" value={l.f} maxLength={60} onChange={(e) => lid(i, { f: e.target.value })} />
              <input aria-label="E-mail van het account" type="email" placeholder="E-mail van het account" value={l.mail} onChange={(e) => lid(i, { mail: e.target.value })} />
              <input aria-label="Verkozen in (jaar)" className="jaar" inputMode="numeric" placeholder="Sinds" value={l.s} maxLength={4} onChange={(e) => lid(i, { s: e.target.value.replace(/\D/g, '') })} />
              {i < v.leden.length - 1 && (
                <button type="button" aria-label={`${l.n || 'Rij'} weghalen`} onClick={() => setV({ ...v, leden: v.leden.filter((_, k) => k !== i) })}>
                  <X size={19} aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="inf-voet">
          <button type="button" className="db-knop" aria-pressed={v.publiek} onClick={() => setV({ ...v, publiek: !v.publiek })}>
            {v.publiek ? <Eye size={17} aria-hidden /> : <EyeOff size={17} aria-hidden />}
            {v.publiek ? 'Op de contactpagina' : 'Niet publiek'}
          </button>
          {c.eigen && c.code && (
            <button type="button" className="db-knop" disabled={bezig} onClick={async () => (await doe({ actie: 'weg', code: c.code }, 'Verwijderd')) && sluit()}>
              <Trash2 size={17} aria-hidden />
              Verwijderen
            </button>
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
