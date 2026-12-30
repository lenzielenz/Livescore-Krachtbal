'use client'

import { Camera, Check, Pencil, Printer, Send, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { toast } from '@/components/Toaster'
import { STAPPEN } from '@/lib/intake'
import { ATTEST_ACCEPT, fotoKlaar } from '@/lib/foto-klaar'
import type { NieuweSpeler } from '@/lib/intake-server'
import { documentTitel, documentUrl, drukAf, stuurDoor } from '@/lib/pdf-delen'
import { post } from '@/lib/post'
import type { Ploeg, WordtSpeler } from './NieuwLid'

/** Waar zit elk nieuw lid, en wat is de volgende stap? Wie aan de club is, staat bovenaan. */
export function Weg({ spelers, ploegen, onVul }: { spelers: NieuweSpeler[]; ploegen: Ploeg[]; /** Een lid dat nog speler moet worden: verder naar stap 2. */ onVul: (l: WordtSpeler) => void }) {
  const naam = new Map(ploegen.map((p) => [p.id, p.naam]))
  const wacht = (s: NieuweSpeler) => s.stand.actie === 'federatie' || s.stand.actie === 'nakijken'
  const bezig = spelers.filter((s) => s.stand.actie !== 'klaar').sort((a, b) => Number(wacht(a)) - Number(wacht(b)))
  const klaar = spelers.filter((s) => s.stand.actie === 'klaar')
  if (!spelers.length) return null
  return (
    <>
      {bezig.length > 0 && <h2 className="lg-h">Onderweg <span>{bezig.length}</span></h2>}
      <ul className="lg-lijst">{bezig.map((s) => <Speler key={s.id} s={s} ploeg={naam.get(s.ploeg ?? -1) ?? ''} onVul={onVul} />)}</ul>
      {klaar.length > 0 && (
        <details className="nl-af">
          <summary><Check size={18} strokeWidth={3} aria-hidden /> Mag spelen <span>{klaar.length}</span></summary>
          <ul>{klaar.map((s) => <li key={s.id}><Link href={`/lid/${s.id}`}>{s.naam}</Link> <small>{naam.get(s.ploeg ?? -1)}</small></li>)}</ul>
        </details>
      )}
    </>
  )
}

function Speler({ s, ploeg, onVul }: { s: NieuweSpeler; ploeg: string; onVul: (l: WordtSpeler) => void }) {
  const router = useRouter()
  const kies = useRef<HTMLInputElement>(null)
  const [bezig, setBezig] = useState(false)
  const { af, actie, tekst } = s.stand

  const attest = async (f: File | undefined) => {
    if (!f) return
    setBezig(true)
    try {
      const fd = new FormData()
      fd.set('playerId', String(s.id))
      fd.set('bestand', await fotoKlaar(f))
      const res = await fetch('/api/club/leden/attest', { method: 'POST', body: fd, credentials: 'include' })
      const d = (await res.json().catch(() => ({}))) as { error?: string; status?: string }
      if (!res.ok) throw new Error(d.error ?? 'Opladen lukte niet')
      toast('success', d.status === 'goedgekeurd' ? 'Attest in orde, naar de federatie' : 'De federatie kijkt het attest na')
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
      if (kies.current) kies.current.value = ''
    }
  }
  const dienIn = async () => {
    setBezig(true)
    try {
      const r = await post<{ ingediend: number[]; overgeslagen: { reden: string }[] }>('/api/club/leden', { actie: 'indienen', playerIds: [s.id] })
      if (r.ingediend.length) toast('success', 'Naar de federatie')
      else toast('error', r.overgeslagen[0]?.reden ?? 'Niet gelukt')
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }

  return (
    <li className={`lg-kaart nl-speler ${actie}`} aria-busy={bezig}>
      <div className="nl-kop">
        <strong>{s.naam}</strong>
        <small>{ploeg}</small>
      </div>
      <ol className="nl-stappen">
        {STAPPEN.map((n, i) => (
          <li key={n} className={i < af ? 'ok' : i === af ? (actie === 'afgekeurd' ? 'nee' : 'nu') : ''}>
            <i aria-hidden>{i < af ? <Check size={14} strokeWidth={4} /> : i === af && actie === 'afgekeurd' ? <X size={14} strokeWidth={4} /> : null}</i>
            <span>{n}</span>
          </li>
        ))}
      </ol>
      <p className="nl-tekst">{tekst}</p>
      <div className="lg-acties">
        {(actie === 'dokter' || actie === 'afgekeurd') && (
          <>
            <button type="button" className="lg-knop hoofd" disabled={bezig} onClick={() => kies.current?.click()}><Camera size={18} aria-hidden /> {bezig ? 'Lezen…' : 'Attest'}</button>
            <button type="button" className="lg-knop" aria-label={`Doktersdocument van ${s.voornaam} doorsturen`} onClick={() => void stuurDoor(documentUrl(s.id), documentTitel(s.voornaam))}><Send size={18} aria-hidden /></button>
            <button type="button" className="lg-knop" aria-label={`Doktersdocument van ${s.voornaam} afdrukken`} onClick={() => drukAf(documentUrl(s.id))}><Printer size={18} aria-hidden /></button>
            <input ref={kies} type="file" accept={ATTEST_ACCEPT} hidden aria-label={`Attest van ${s.voornaam}`} onChange={(e) => void attest(e.target.files?.[0])} />
          </>
        )}
        {actie === 'indienen' && <button type="button" className="lg-knop hoofd" disabled={bezig} onClick={() => void dienIn()}><Send size={18} aria-hidden /> Dien in</button>}
        {actie === 'gegevens' && (s.lid ? <button type="button" className="lg-knop hoofd" onClick={() => onVul({ id: s.id, naam: s.naam, voornaam: s.voornaam, ...s.lid! })}><Pencil size={18} aria-hidden /> Vul aan</button> : <Link className="lg-knop hoofd" href={`/club/leden?lid=${s.id}`}><Pencil size={18} aria-hidden /> Vul aan</Link>)}
        {actie === 'afgekeurd' && <Link className="lg-knop" href={`/club/leden?lid=${s.id}`} aria-label={`Gegevens van ${s.voornaam} aanpassen`}><Pencil size={18} aria-hidden /></Link>}
      </div>
    </li>
  )
}
