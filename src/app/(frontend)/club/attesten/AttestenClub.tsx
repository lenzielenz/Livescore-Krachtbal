'use client'

import { Check, FileText, Printer, Search, Send, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { KaartenOpladen } from '@/components/KaartenOpladen'
import { toast } from '@/components/Toaster'
import { naamPast } from '@/lib/attest'
import type { BlancoRij, LidKeuze, OnderwegRij } from '@/lib/attest-club'
import { formatDateBE } from '@/lib/datetime'
import { drukAf, stuurDoor } from '@/lib/pdf-delen'
import { post } from '@/lib/post'

export function AttestenClub({ club, blanco, leden, onderweg }: { club: number; blanco: BlancoRij[]; leden: LidKeuze[]; onderweg: OnderwegRij[] }) {
  const papier = `/api/attest/blanco?club=${club}`
  const terug = onderweg.filter((a) => a.status === 'afgekeurd')
  const weg = onderweg.filter((a) => a.status !== 'afgekeurd')
  return (
    <div className="lg ac">
      <KaartenOpladen />

      {blanco.length > 0 && (
        <section className="ac-deel">
          <h2 className="lg-h">
            Van wie is dit? <span>{blanco.length}</span>
          </h2>
          <ul className="ac-lijst">
            {blanco.map((a) => (
              <Blanco key={a.id} a={a} leden={leden} />
            ))}
          </ul>
        </section>
      )}

      {terug.length > 0 && (
        <section className="ac-deel">
          <h2 className="lg-h">
            Niet in orde <span>{terug.length}</span>
          </h2>
          <ul className="ac-rijen">
            {terug.map((a) => (
              <li key={a.id}>
                <X size={20} className="nee" aria-hidden />
                <div>
                  <strong>{a.naam}</strong>
                  <small>{a.reden}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {weg.length > 0 && (
        <details className="nl-af">
          <summary>
            <Send size={18} aria-hidden /> Bij de federatie <span>{weg.length}</span>
          </summary>
          <ul>
            {weg.map((a) => (
              <li key={a.id}>
                {a.naam} <small>{formatDateBE(a.op)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="ac-papier">
        <FileText size={26} aria-hidden />
        <strong>Blanco attest</strong>
        <div className="lg-acties">
          <button type="button" className="lg-knop" onClick={() => void stuurDoor(papier, 'Blanco medisch attest')}>
            <Send size={18} aria-hidden /> Stuur door
          </button>
          <button type="button" className="lg-knop" onClick={() => drukAf(papier)}>
            <Printer size={18} aria-hidden /> Druk af
          </button>
        </div>
      </section>
    </div>
  )
}

const wie = (l: LidKeuze) => [l.geboren ? formatDateBE(l.geboren) : '', l.ploeg].filter(Boolean).join(' · ')

/** Eén blanco blad: de foto (de naam staat bovenaan), en het lid waar het bij hoort. */
function Blanco({ a, leden }: { a: BlancoRij; leden: LidKeuze[] }) {
  const router = useRouter()
  const [zoek, setZoek] = useState('')
  const [lid, setLid] = useState<number | null>(a.voorstel)
  const [ander, setAnder] = useState(a.voorstel == null)
  const [weg, setWeg] = useState(false)
  const [bezig, setBezig] = useState(false)
  const gekozen = leden.find((l) => l.id === lid) ?? null
  const treffers = useMemo(() => {
    const t = zoek.trim() || a.naam
    return t ? leden.filter((l) => naamPast(t, l.naam)).slice(0, 6) : []
  }, [zoek, a.naam, leden])

  const doe = async (body: Record<string, unknown>, klaar: string) => {
    setBezig(true)
    try {
      await post('/api/club/attesten', { id: a.id, ...body })
      toast('success', klaar)
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
      setBezig(false)
    }
  }

  return (
    <li className="ac-kaart" aria-busy={bezig}>
      <a className="ac-foto" href={a.url ?? '#'} target="_blank" rel="noopener" aria-label="Attest groot bekijken">
        {/* eslint-disable-next-line @next/next/no-img-element -- medisch bestand achter access-control, niet via de image-optimizer */}
        {a.url && !a.pdf ? <img src={a.url} alt="Ingescand attest" loading="lazy" /> : <span><FileText size={34} aria-hidden /> Open de PDF</span>}
      </a>
      <div className="ac-doen">
        {a.naam && (
          <p className="ac-naam">
            <strong>{a.naam}</strong>
            {a.geboren && <small>{formatDateBE(a.geboren)}</small>}
          </p>
        )}
        {ander && (
          <>
            <label className="ac-zoek">
              <Search size={18} aria-hidden />
              <input value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek het lid" aria-label="Zoek het lid" autoComplete="off" />
            </label>
            {treffers.length > 0 && (
              <ul className="ac-treffers">
                {treffers.map((l) => (
                  <li key={l.id}>
                    <button type="button" aria-pressed={lid === l.id} onClick={() => setLid(l.id)}>
                      <strong>{l.naam}</strong>
                      <small>{wie(l)}</small>
                      {lid === l.id && <Check size={18} strokeWidth={3} aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {(zoek.trim().length > 2 || a.naam) && !treffers.length && (
              <p className="ac-geen">
                Niet gevonden. <Link href="/club/nieuwe-leden">Schrijf in als nieuwe speler</Link>
              </p>
            )}
          </>
        )}
        {gekozen && (
          <button type="button" className="ac-hoofd" disabled={bezig} onClick={() => void doe({ actie: 'toewijzen', playerId: gekozen.id }, `Bij ${gekozen.naam}. Nu naar de federatie.`)}>
            <Send size={19} aria-hidden />
            <span>
              Van {gekozen.naam}
              <small>{ander ? 'Naar de federatie' : wie(gekozen) || 'Naar de federatie'}</small>
            </span>
          </button>
        )}
        <div className="lg-acties">
          {!ander && (
            <button type="button" className="lg-knop" disabled={bezig} onClick={() => setAnder(true)}>
              Iemand anders
            </button>
          )}
          <button type="button" className="lg-knop" disabled={bezig} onClick={() => void doe({ actie: 'federatie' }, 'De federatie zoekt verder')}>
            Niet van ons
          </button>
          {weg ? (
            <button type="button" className="lg-knop nee" disabled={bezig} onClick={() => void doe({ actie: 'wissen' }, 'Gewist')}>
              Ja, wis
            </button>
          ) : (
            <button type="button" className="lg-knop" aria-label="Wis deze foto" disabled={bezig} onClick={() => setWeg(true)}>
              <Trash2 size={18} aria-hidden />
            </button>
          )}
        </div>
      </div>
    </li>
  )
}
