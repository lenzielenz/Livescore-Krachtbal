'use client'

import { BellRing, Check, MessageSquareText, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import { toast } from '@/components/Toaster'
import { dateStrBE, formatDateBE } from '@/lib/datetime'
import type { Beschikbaarheid } from '@/lib/scheidsrechter-planning'
import { BLOK_KORT, blokUren, blokVan, dagSleutel, type Antwoord, type Blok, type SpeelWeekend } from '@/lib/sr-beschikbaarheid'
import type { SrPersoon, SrWedstrijd } from './typen'
import { VervoerIcoon } from './Vervoer'

const volgende = (a: Antwoord | null): Antwoord | null => (a == null ? 'ja' : a === 'ja' ? 'nee' : null)

export function BeschikbaarTab({
  weekend,
  wedstrijden,
  personen,
  antwoorden,
  opmerkingen,
  onZet,
}: {
  weekend: SpeelWeekend
  wedstrijden: SrWedstrijd[]
  personen: SrPersoon[]
  antwoorden: Beschikbaarheid
  opmerkingen: Record<string, string | undefined>
  onZet: (officialId: number, dag: string, blok: Blok, a: Antwoord | null) => void
}) {
  const [zoek, setZoek] = useState('')
  const [enkelOpen, setEnkelOpen] = useState(false)
  const [bezig, setBezig] = useState(false)
  const vandaag = dateStrBE()

  const kolommen = useMemo(
    () => weekend.dagen.flatMap((d) => d.blokken.map((blok, i) => ({ dag: d.dag, blok, eerste: i === 0 }))),
    [weekend],
  )
  const van = (id: number, dag: string, blok: Blok) => antwoorden[dagSleutel(id, dag)]?.[blok] ?? null
  const niets = personen.filter((p) => kolommen.every((k) => van(p.id, k.dag, k.blok) == null))
  const teVerwittigen = niets.filter((p) => p.heeftLogin)
  const q = zoek.trim().toLowerCase()
  const zichtbaar = (enkelOpen ? niets : personen).filter((p) => !q || p.naam.toLowerCase().includes(q))

  const herinner = async () => {
    setBezig(true)
    try {
      const res = await fetch('/api/federatie/sr-herinnering', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ zaterdag: weekend.zaterdag, officialIds: teVerwittigen.map((p) => p.id) }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string; verwittigd?: number }
      if (!res.ok) toast('error', d.error ?? 'Versturen mislukt.')
      else toast('success', `${d.verwittigd ?? 0} ${d.verwittigd === 1 ? 'scheidsrechter kreeg' : 'scheidsrechters kregen'} een herinnering.`)
    } catch {
      toast('error', 'Geen verbinding.')
    } finally {
      setBezig(false)
    }
  }

  return (
    <>
      <div className="srp-balk">
        <input className="srp-zoek" type="search" placeholder="Zoek op naam" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />
        <button type="button" className={`srp-knop filter${enkelOpen ? ' aan' : ''}`} aria-pressed={enkelOpen} onClick={() => setEnkelOpen((v) => !v)}>
          Nog niets ingevuld ({niets.length})
        </button>
        <button type="button" className="srp-knop" disabled={bezig || teVerwittigen.length === 0} onClick={herinner}>
          <BellRing size={16} aria-hidden /> Herinner {teVerwittigen.length}
        </button>
      </div>

      <div className="srp-tabel-wrap">
        <table className="srp-tabel">
          <thead>
            <tr>
              <th rowSpan={2} scope="col" className="srp-naamkolom">
                Scheidsrechter
              </th>
              {weekend.dagen.map((d) => (
                <th key={d.dag} colSpan={d.blokken.length} scope="colgroup" className="eerste">
                  <span className="lang">{formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                  <span className="kort">{formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'short', day: 'numeric' })}</span>
                </th>
              ))}
            </tr>
            <tr>
              {kolommen.map((k) => {
                const nodig = wedstrijden.filter((w) => w.dag === k.dag && blokVan(w.aftrap) === k.blok).length
                const kan = personen.filter((p) => van(p.id, k.dag, k.blok) === 'ja').length
                return (
                  <th key={`${k.dag}${k.blok}`} scope="col" className={k.eerste ? 'eerste' : ''}>
                    <span className="lang">{k.blok}</span>
                    <span className="kort">{BLOK_KORT[k.blok]}</span>
                    <small className="lang">{blokUren(k.dag, k.blok)}</small>
                    <em title={`${kan} kunnen, ${nodig} wedstrijden`}>
                      <b>{kan}</b>
                      <span className="lang"> kunnen</span> / {nodig}
                      <span className="lang"> wedstr.</span>
                    </em>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {zichtbaar.map((p) => {
              const nota = weekend.dagen.map((d) => opmerkingen[dagSleutel(p.id, d.dag)]).filter(Boolean).join(' · ')
              return (
                <tr key={p.id}>
                  <th scope="row" className="srp-naamkolom">
                    <span>
                      {p.naam} <VervoerIcoon vervoer={p.profiel.vervoer} size={13} />
                    </span>
                    {nota && (
                      <small>
                        <MessageSquareText size={11} aria-hidden /> {nota}
                      </small>
                    )}
                  </th>
                  {kolommen.map((k) => {
                    const a = van(p.id, k.dag, k.blok)
                    const fluit = wedstrijden.filter((w) => w.scheidsrechter === p.id && w.dag === k.dag && blokVan(w.aftrap) === k.blok).length
                    return (
                      <td key={`${k.dag}${k.blok}`} className={k.eerste ? 'eerste' : ''}>
                        <button
                          type="button"
                          className={`srp-cel ${a ?? 'open'}`}
                          disabled={k.dag < vandaag}
                          aria-label={`${p.naam}, ${formatDateBE(`${k.dag}T12:00:00Z`, { weekday: 'long' })} ${k.blok}: ${a === 'ja' ? 'kan' : a === 'nee' ? 'kan niet' : 'niet ingevuld'}${fluit ? `, fluit ${fluit}` : ''}`}
                          onClick={() => onZet(p.id, k.dag, k.blok, volgende(a))}
                        >
                          {a === 'ja' ? <Check size={16} strokeWidth={3} aria-hidden /> : a === 'nee' ? <X size={16} strokeWidth={3} aria-hidden /> : null}
                          {fluit > 0 && <span className="srp-fluit">{fluit}×</span>}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {zichtbaar.length === 0 && <p className="empty">{enkelOpen && !q ? '✓ Iedereen vulde dit weekend in.' : 'Niemand gevonden.'}</p>}
      </div>
      <p className="srp-uitleg">
        Belt iemand door? Tik op een vakje: kan, kan niet, leeg. Het is meteen bewaard. <b>2×</b> betekent dat die persoon in dat blok al twee wedstrijden heeft.
      </p>
    </>
  )
}
