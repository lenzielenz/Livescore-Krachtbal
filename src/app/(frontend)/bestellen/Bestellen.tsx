'use client'

import { CircleCheck, Minus, Plus, ShoppingCart, Store, Truck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { QrCode } from '@/components/QrCode'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import { type Artikel, euroNl, type Levering, statusNaam, totaalVan } from '@/lib/winkel'
import type { Betaalinfo, BestelRij } from '@/lib/winkel-server'
import { Bal } from './Bal'

type Klaar = { nummer: number; betaal: Betaalinfo | null; club: boolean }

export function Bestellen({ artikelen, verzending, mijn, ik, afhalen }: { artikelen: Artikel[]; verzending: number; mijn: BestelRij[]; ik: { naam: string; email: string; club: string | null }; afhalen: string }) {
  const router = useRouter()
  const [aantallen, setAantallen] = useState<Record<string, number>>({})
  const [v, setV] = useState({ naam: ik.naam, email: ik.email, telefoon: '', levering: 'afhalen' as Levering, adres: '', opmerking: '', voorClub: ik.club != null, website: '' })
  const [bezig, setBezig] = useState(false)
  const [klaar, setKlaar] = useState<Klaar | null>(null)
  const lijnen = artikelen.filter((a) => aantallen[a.code]).map((a) => ({ prijs: a.prijs, aantal: aantallen[a.code]! }))
  const totaal = totaalVan(lijnen, v.levering === 'verzenden' ? verzending : 0)
  const zet = (code: string, n: number) => setAantallen((o) => ({ ...o, [code]: Math.max(0, Math.min(50, n)) }))

  if (klaar)
    return (
      <div className="bs-klaar" role="status">
        <CircleCheck size={60} aria-hidden />
        <h1 className="page-title">Besteld</h1>
        <p>Bestelling {klaar.nummer}</p>
        {klaar.betaal ? (
          <div className="bs-betaal">
            {klaar.betaal.qr && <QrCode value={klaar.betaal.qr} size={190} />}
            <dl>
              <dt>Bedrag</dt>
              <dd>{euroNl(klaar.betaal.bedrag)}</dd>
              <dt>Rekening</dt>
              <dd>{klaar.betaal.iban}</dd>
              <dt>Naam</dt>
              <dd>{klaar.betaal.naam}</dd>
              <dt>Mededeling</dt>
              <dd>{klaar.betaal.mededeling}</dd>
            </dl>
          </div>
        ) : (
          <p>{klaar.club ? 'Je club krijgt een factuur.' : 'De federatie neemt contact op over de betaling.'}</p>
        )}
        <button type="button" className="db-knop" onClick={() => { setKlaar(null); setAantallen({}); router.refresh() }}>
          Nog iets bestellen
        </button>
      </div>
    )

  return (
    <>
      <h1 className="page-title">Ballen bestellen</h1>
      <div className="bs-rek">
        {artikelen.map((a) => {
          const n = aantallen[a.code] ?? 0
          return (
            <article key={a.code} className={`${n ? 'gekozen' : ''} ${a.voorraad ? '' : 'op'}`}>
              <Bal a={a} />
              <h2>{a.naam}</h2>
              <b>{euroNl(a.prijs)}</b>
              <small>{a.voor}</small>
              {!a.voorraad ? (
                <em>Niet in voorraad</em>
              ) : n ? (
                <div role="group" aria-label={`Bal van ${a.naam}`}>
                  <button type="button" aria-label="Een minder" onClick={() => zet(a.code, n - 1)}>
                    <Minus size={18} aria-hidden />
                  </button>
                  <output>{n}</output>
                  <button type="button" aria-label="Een meer" onClick={() => zet(a.code, n + 1)}>
                    <Plus size={18} aria-hidden />
                  </button>
                </div>
              ) : (
                <button type="button" className="bs-neem" aria-label={`Bal van ${a.naam} kiezen`} onClick={() => zet(a.code, 1)}>
                  <Plus size={18} aria-hidden />
                </button>
              )}
            </article>
          )
        })}
      </div>
      {lijnen.length > 0 && (
        <form
          className="bs-form inf-bewerk"
          onSubmit={async (e) => {
            e.preventDefault()
            setBezig(true)
            try {
              const r = await post<{ nummer: number; betaal: Betaalinfo | null }>('/api/bestellen', { ...v, aantallen })
              setKlaar({ ...r, club: v.voorClub })
              window.scrollTo({ top: 0 })
            } catch (err) {
              toast('error', (err as Error).message)
            }
            setBezig(false)
          }}
        >
          <div className="bs-lever" role="group" aria-label="Levering">
            <button type="button" aria-pressed={v.levering === 'afhalen'} onClick={() => setV({ ...v, levering: 'afhalen' })}>
              <Store size={24} aria-hidden />
              <b>Afhalen</b>
              <small>{afhalen}</small>
            </button>
            <button type="button" aria-pressed={v.levering === 'verzenden'} onClick={() => setV({ ...v, levering: 'verzenden' })}>
              <Truck size={24} aria-hidden />
              <b>Verzenden</b>
              <small>{euroNl(verzending)} per bal</small>
            </button>
          </div>
          {ik.club && (
            <label className="bs-ja">
              <input type="checkbox" checked={v.voorClub} onChange={(e) => setV({ ...v, voorClub: e.target.checked })} />
              Voor {ik.club}, op factuur
            </label>
          )}
          <label>
            Naam
            <input value={v.naam} required maxLength={100} autoComplete="name" onChange={(e) => setV({ ...v, naam: e.target.value })} />
          </label>
          <div className="bs-twee">
            <label>
              E-mail
              <input type="email" value={v.email} required maxLength={160} autoComplete="email" onChange={(e) => setV({ ...v, email: e.target.value })} />
            </label>
            <label>
              Telefoon
              <input type="tel" value={v.telefoon} maxLength={30} autoComplete="tel" onChange={(e) => setV({ ...v, telefoon: e.target.value })} />
            </label>
          </div>
          {v.levering === 'verzenden' && (
            <label>
              Adres
              <input value={v.adres} required maxLength={200} autoComplete="street-address" placeholder="Straat 1, 8000 Brugge" onChange={(e) => setV({ ...v, adres: e.target.value })} />
            </label>
          )}
          <label>
            Opmerking
            <input value={v.opmerking} maxLength={300} onChange={(e) => setV({ ...v, opmerking: e.target.value })} />
          </label>
          <input className="bs-val" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={v.website} onChange={(e) => setV({ ...v, website: e.target.value })} />
          <button type="submit" className="bs-koop" disabled={bezig}>
            <ShoppingCart size={21} aria-hidden />
            {bezig ? 'Bezig…' : `Bestel · ${euroNl(totaal)}`}
          </button>
        </form>
      )}
      {mijn.length > 0 && (
        <section className="bs-mijn">
          <h2>Mijn bestellingen</h2>
          <ul className="ag-lijst">
            {mijn.map((b) => (
              <li key={b.id}>
                <span>
                  {b.lijnen.map((l) => `${l.aantal} × ${l.naam.replace('Krachtbal ', '')}`).join(', ')}
                  <small>
                    {b.id} · {formatDateBE(b.op, { day: 'numeric', month: 'short', year: 'numeric' })} · {euroNl(b.totaal)}
                  </small>
                </span>
                <i className={`bs-status ${b.status}`}>{statusNaam(b.status, b.levering)}</i>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
