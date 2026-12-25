'use client'

import { Check, FileText, Package, Tag, Truck } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import { type Artikel, BESTEL_STATUS, type BestelStatus, euroNl, statusNaam, VERZENDING } from '@/lib/winkel'
import type { BestelRij } from '@/lib/winkel-server'
import { Bal } from '../../bestellen/Bal'

const TAB: Record<BestelStatus, string> = { nieuw: 'Nieuw', klaar: 'Klaar', afgerond: 'Afgerond', geannuleerd: 'Geannuleerd' }

export function Bestellingen({ lijst, artikelen, verzending }: { lijst: BestelRij[]; artikelen: Artikel[]; verzending: number }) {
  const [tab, setTab] = useState<BestelStatus>('nieuw')
  const [prijzen, setPrijzen] = useState(false)
  const [aantal, setAantal] = useState(50)
  const [bezig, doe] = useActie('/api/federatie/bestellingen')
  const sluit = useCallback(() => setPrijzen(false), [])
  const zien = lijst.filter((b) => b.status === tab)
  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Bestellingen</h1>
        <div>
          <button type="button" className="db-knop" onClick={() => setPrijzen(true)}>
            <Tag size={17} aria-hidden />
            Prijzen
          </button>
        </div>
      </div>
      <div className="doc-chips" role="group" aria-label="Status">
        {BESTEL_STATUS.map((s) => {
          const n = lijst.filter((b) => b.status === s).length
          return (
            <button key={s} type="button" aria-pressed={tab === s} onClick={() => { setTab(s); setAantal(50) }}>
              {TAB[s]} {n > 0 && n}
            </button>
          )
        })}
      </div>
      <div className="bs-beheer">
        {zien.slice(0, aantal).map((b) => (
          <article key={b.id}>
            <header>
              <h3>{b.club ?? b.naam}</h3>
              <small>
                {b.id} · {formatDateBE(b.op, { day: 'numeric', month: 'short' })}
              </small>
            </header>
            <div className="bs-wat">
              {b.lijnen.map((l) => (
                <span key={l.code}>
                  {l.aantal} × {l.naam.replace('Krachtbal ', '')}
                </span>
              ))}
              <b>{euroNl(b.totaal)}</b>
            </div>
            <p>
              {b.club && `${b.naam} · `}
              <a href={`mailto:${b.email}`}>{b.email}</a>
              {b.telefoon && (
                <>
                  {' · '}
                  <a href={`tel:${b.telefoon.replace(/[^\d+]/g, '')}`}>{b.telefoon}</a>
                </>
              )}
              <br />
              {b.levering === 'verzenden' ? `Verzenden naar ${b.adres}` : 'Komt afhalen'}
              {b.opmerking && (
                <>
                  <br />
                  {b.opmerking}
                </>
              )}
            </p>
            <div className="bs-acties">
              {b.status === 'nieuw' && (
                <button type="button" className="db-knop aan" disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'status', status: 'klaar' }, 'Verwittigd')}>
                  {b.levering === 'verzenden' ? <Truck size={17} aria-hidden /> : <Package size={17} aria-hidden />}
                  {statusNaam('klaar', b.levering)}
                </button>
              )}
              {b.status === 'klaar' && (
                <button type="button" className="db-knop aan" disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'status', status: 'afgerond' }, 'Afgerond')}>
                  <Check size={17} aria-hidden />
                  Afgerond
                </button>
              )}
              {b.clubId != null ? (
                b.factuur ? (
                  <Link className="db-knop" href="/beheer/facturen">
                    <Check size={17} aria-hidden />
                    Factuur
                  </Link>
                ) : (
                  b.status !== 'geannuleerd' && (
                    <button type="button" className="db-knop" disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'factuur' }, 'Staat klaar bij Facturen')}>
                      <FileText size={17} aria-hidden />
                      Maak factuur
                    </button>
                  )
                )
              ) : (
                <button type="button" className={`db-knop ${b.betaald ? 'aan' : ''}`} aria-pressed={b.betaald} disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'betaald', betaald: !b.betaald })}>
                  {b.betaald && <Check size={17} aria-hidden />}
                  {b.betaald ? 'Betaald' : 'Nog niet betaald'}
                </button>
              )}
              {b.status === 'nieuw' && (
                <button type="button" className="db-knop" disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'status', status: 'geannuleerd' }, 'Geannuleerd')}>
                  Annuleer
                </button>
              )}
              {(b.status === 'geannuleerd' || b.status === 'afgerond') && (
                <button type="button" className="db-knop" disabled={bezig} onClick={() => void doe({ id: b.id, actie: 'status', status: b.status === 'afgerond' ? 'klaar' : 'nieuw' })}>
                  Terugzetten
                </button>
              )}
            </div>
          </article>
        ))}
        {!zien.length && <p className="empty">Niets.</p>}
        {zien.length > aantal && (
          <button type="button" className="db-knop" onClick={() => setAantal(aantal + 100)}>
            Toon meer
          </button>
        )}
      </div>
      {prijzen && <Prijzen artikelen={artikelen} verzending={verzending} sluit={sluit} />}
    </>
  )
}

function Prijzen({ artikelen, verzending, sluit }: { artikelen: Artikel[]; verzending: number; sluit: () => void }) {
  const [bezig, doe] = useActie('/api/federatie/bestellingen')
  const [v, setV] = useState<Record<string, { prijs: string; voorraad: boolean }>>(() => ({ ...Object.fromEntries(artikelen.map((a) => [a.code, { prijs: String(a.prijs), voorraad: a.voorraad }])), [VERZENDING.code]: { prijs: String(verzending), voorraad: true } }))
  const prijs = (code: string, label: string) => <input type="number" min={0} step="0.01" inputMode="decimal" required aria-label={`Prijs ${label}`} value={v[code]!.prijs} onChange={(e) => setV({ ...v, [code]: { ...v[code]!, prijs: e.target.value } })} />
  return (
    <FedDialoog titel="Prijzen en voorraad" onClose={sluit}>
      <form
        className="inf-bewerk"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await doe({ actie: 'prijzen', prijzen: v }, 'Bewaard')) sluit()
        }}
      >
        {artikelen.map((a) => (
          <div key={a.code} className="bs-prijs">
            <Bal a={{ ...a, naam: '' }} maat={42} />
            <b>
              {a.naam}
              <small>{v[a.code]!.voorraad ? 'In voorraad' : 'Niet in voorraad'}</small>
            </b>
            {prijs(a.code, a.naam)}
            <label>
              <input type="checkbox" aria-label={`${a.naam} in voorraad`} checked={v[a.code]!.voorraad} onChange={(e) => setV({ ...v, [a.code]: { ...v[a.code]!, voorraad: e.target.checked } })} />
            </label>
          </div>
        ))}
        <div className="bs-prijs">
          <Truck size={26} aria-hidden />
          <b>
            Verzenden
            <small>Per bal</small>
          </b>
          {prijs(VERZENDING.code, 'verzenden')}
        </div>
        <div className="inf-voet">
          <span className="rek" />
          <button type="submit" className="db-knop aan" disabled={bezig}>
            Bewaar
          </button>
        </div>
      </form>
    </FedDialoog>
  )
}
