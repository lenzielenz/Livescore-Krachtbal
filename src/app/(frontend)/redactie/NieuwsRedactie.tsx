'use client'

import { ExternalLink, ImagePlus, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { Tekstvak } from '@/components/Tekstvak'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import type { NieuwsRij } from '@/lib/redactie'
import { Keuze } from '../documenten/Documenten'

const NIEUW: NieuwsRij = { id: 0, titel: '', intro: '', tekst: '', foto: null, fotos: false, publiek: true, op: null, club: null, vanClub: false }

export function NieuwsRedactie({ nieuws, keuze }: { nieuws: NieuwsRij[]; keuze: boolean }) {
  const [open, setOpen] = useState<NieuwsRij | null>(null)
  const sluit = useCallback(() => setOpen(null), [])
  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Nieuws</h1>
        <div>
          <button type="button" className="db-knop aan" onClick={() => setOpen(NIEUW)}>
            <Plus size={18} aria-hidden />
            Nieuw
          </button>
        </div>
      </div>
      <div className="rd-lijst">
        {nieuws.map((n) => (
          <button key={n.id} type="button" onClick={() => setOpen(n)}>
            {n.foto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={n.foto} alt="" loading="lazy" />
            ) : (
              <i aria-hidden><Ic>📰</Ic></i>
            )}
            <span>
              {n.titel}
              <small>{[n.club, n.publiek && n.op && formatDateBE(n.op, { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}</small>
            </span>
            {!n.publiek && <em>Concept</em>}
          </button>
        ))}
      </div>
      {!nieuws.length && <p className="empty">Nog geen nieuws.</p>}
      {open && <Bewerk key={open.id} n={open} keuze={keuze} sluit={sluit} />}
    </>
  )
}

function Bewerk({ n, keuze, sluit }: { n: NieuwsRij; keuze: boolean; sluit: () => void }) {
  const router = useRouter()
  const [v, setV] = useState({ titel: n.titel, intro: n.intro, tekst: n.tekst, van: 'federatie' })
  const [foto, setFoto] = useState<{ f: File; url: string } | null>(null)
  const [weg, setWeg] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [zeker, setZeker] = useState(false)
  useEffect(() => () => {
    if (foto) URL.revokeObjectURL(foto.url)
  }, [foto])
  const stuur = async (extra: Record<string, string>, klaar: string) => {
    setBezig(true)
    try {
      const f = new FormData()
      for (const [k, x] of Object.entries({ ...v, id: n.id ? String(n.id) : '', ...(weg ? { fotoWeg: 'true' } : {}), ...extra })) f.set(k, x)
      if (foto) f.set('foto', foto.f)
      const res = await fetch('/api/redactie/nieuws', { method: 'POST', body: f, credentials: 'include' })
      const a = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(a.error ?? 'Niet gelukt')
      toast('success', klaar)
      sluit()
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
      setBezig(false)
    }
  }
  const beeld = foto?.url ?? (weg ? null : n.foto)
  return (
    <FedDialoog titel={n.id ? 'Bericht' : 'Nieuw bericht'} onClose={sluit} breed>
      <form
        className="inf-bewerk"
        onSubmit={(e) => {
          e.preventDefault()
          void stuur({ actie: 'bewaar', publiek: 'true' }, n.publiek && n.id ? 'Bewaard' : 'Staat online')
        }}
      >
        <label className={`rd-foto ${beeld ? 'vol' : ''}`}>
          {beeld ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={beeld} alt="" />
          ) : (
            <>
              <ImagePlus size={28} aria-hidden />
              Foto
            </>
          )}
          <input
            type="file"
            accept="image/*"
            aria-label="Foto kiezen"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) setFoto({ f, url: URL.createObjectURL(f) })
            }}
          />
        </label>
        {beeld && (
          <button type="button" className="db-knop" style={{ justifySelf: 'start' }} onClick={() => { setFoto(null); setWeg(true) }}>
            <Trash2 size={17} aria-hidden />
            Foto weg
          </button>
        )}
        {keuze && !n.id && <Keuze label="Van" waarde={v.van} zet={(van) => setV({ ...v, van })} opties={[['federatie', 'Federatie'], ['club', 'Mijn club']]} />}
        <label>
          Titel
          <input value={v.titel} required maxLength={140} onChange={(e) => setV({ ...v, titel: e.target.value })} />
        </label>
        <label>
          Korte intro
          <input value={v.intro} maxLength={300} onChange={(e) => setV({ ...v, intro: e.target.value })} />
        </label>
        <Tekstvak label="Tekst" waarde={v.tekst} zet={(tekst) => setV((o) => ({ ...o, tekst }))} />
        <div className="inf-voet">
          {n.id > 0 && (
            <button type="button" className="db-knop" disabled={bezig} onClick={() => (zeker ? void stuur({ actie: 'weg' }, 'Verwijderd') : setZeker(true))}>
              <Trash2 size={17} aria-hidden />
              {zeker ? 'Zeker?' : 'Verwijderen'}
            </button>
          )}
          {n.id > 0 && n.publiek && (
            <Link className="db-knop" href={`/nieuws/${n.id}`} target="_blank">
              <ExternalLink size={17} aria-hidden />
              Bekijk
            </Link>
          )}
          <span className="rek" />
          <button type="button" className="db-knop" disabled={bezig} onClick={() => void stuur({ actie: 'bewaar', publiek: 'false' }, 'Bewaard als concept')}>
            {n.id && n.publiek ? 'Offline halen' : 'Concept'}
          </button>
          <button type="submit" className="db-knop aan" disabled={bezig}>
            {bezig ? 'Bezig…' : n.id && n.publiek ? 'Bewaar' : 'Zet online'}
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
