'use client'

import { MapPin, Sparkles, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'

import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { beoordeel, vulAutomatisch, type Beoordeling, type Beschikbaarheid, type PlanWedstrijd } from '@/lib/scheidsrechter-planning'
import { afstandKm, blokVan, dagSleutel, type SpeelWeekend } from '@/lib/sr-beschikbaarheid'
import { Paneel } from './Paneel'
import type { SrClub, SrPersoon, SrWedstrijd } from './typen'
import { VervoerIcoon } from './Vervoer'

type Kandidaat = { p: SrPersoon; b: Beoordeling; km: number | null; dag: number; totaal: number }

export function VerdeelTab({
  weekend,
  wedstrijden,
  personen,
  clubs,
  antwoorden,
  opmerkingen,
  fouten,
  gewijzigd,
  onKies,
}: {
  weekend: SpeelWeekend
  wedstrijden: SrWedstrijd[]
  personen: SrPersoon[]
  clubs: SrClub[]
  antwoorden: Beschikbaarheid
  opmerkingen: Record<string, string | undefined>
  fouten: Map<number, string[]>
  gewijzigd: Set<number>
  onKies: (wijziging: Map<number, number | null>) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [enkelAandacht, setEnkelAandacht] = useState(false)
  const [ookOnbekend, setOokOnbekend] = useState(false)

  const dagen = useMemo(() => new Set(weekend.dagen.map((d) => d.dag)), [weekend])
  const lijst = useMemo(() => wedstrijden.filter((w) => dagen.has(w.dag)), [wedstrijden, dagen])
  const naam = useMemo(() => new Map(personen.map((p) => [p.id, p.naam])), [personen])
  const clubVan = useMemo(() => new Map(clubs.map((c) => [c.id, c])), [clubs])
  const van = useMemo(() => {
    const m = new Map<number, PlanWedstrijd[]>()
    for (const w of wedstrijden) if (w.scheidsrechter != null) m.set(w.scheidsrechter, [...(m.get(w.scheidsrechter) ?? []), w])
    return m
  }, [wedstrijden])
  // Hoeveel mensen kunnen elke wedstrijd nog fluiten? Zo zie je meteen waar het krap wordt.
  const kunnen = useMemo(
    () => new Map(lijst.map((w) => [w.matchId, personen.filter((p) => beoordeel(w, p, van.get(p.id) ?? [], antwoorden).stand === 'kan').length])),
    [lijst, personen, van, antwoorden],
  )

  const leeg = lijst.filter((w) => w.scheidsrechter == null).length
  const aandacht = (w: SrWedstrijd) => w.scheidsrechter == null || fouten.has(w.matchId)
  const nAandacht = lijst.filter(aandacht).length
  const gekozen = lijst.find((w) => w.matchId === open) ?? null

  const vul = () => {
    const plan = vulAutomatisch(wedstrijden, personen, {
      beschikbaar: antwoorden,
      enkelWieKan: !ookOnbekend,
      enkel: new Set(lijst.map((w) => w.matchId)),
    })
    const nieuw = new Map<number, number | null>()
    plan.forEach((w, i) => {
      if (w.scheidsrechter !== wedstrijden[i].scheidsrechter) nieuw.set(w.matchId, w.scheidsrechter)
    })
    onKies(nieuw)
    const rest = leeg - nieuw.size
    if (!nieuw.size) toast('info', ookOnbekend ? 'Niemand meer vrij voor de lege plaatsen.' : 'Niemand gaf door dat hij kan. Neem eventueel mee wie nog niets invulde.')
    else toast('success', `${nieuw.size} voorgesteld${rest ? `, ${rest} blijven leeg` : ''}. Kijk na en bewaar.`)
  }

  const kies = (w: SrWedstrijd, id: number | null) => {
    onKies(new Map([[w.matchId, id]]))
    // Meteen door naar de volgende lege wedstrijd: zo verdeel je een weekend zonder telkens te sluiten.
    if (id != null && w.scheidsrechter == null) {
      const i = lijst.indexOf(w)
      const volgende = [...lijst.slice(i + 1), ...lijst.slice(0, i)].find((x) => x.scheidsrechter == null)
      setOpen(volgende?.matchId ?? null)
    } else setOpen(null)
  }

  if (!lijst.length) return <p className="empty">Geen wedstrijden in dit weekend.</p>

  return (
    <>
      <div className="srp-balk">
        <button type="button" className="srp-knop primair" disabled={leeg === 0} onClick={vul}>
          <Sparkles size={16} aria-hidden /> Vul automatisch
        </button>
        <label className="srp-vink">
          <input type="checkbox" checked={ookOnbekend} onChange={(e) => setOokOnbekend(e.target.checked)} />
          ook wie nog niets invulde
        </label>
        <button type="button" className={`srp-knop filter${enkelAandacht ? ' aan' : ''}`} aria-pressed={enkelAandacht} onClick={() => setEnkelAandacht((v) => !v)}>
          Vraagt aandacht ({nAandacht})
        </button>
      </div>

      <div className={`srp-werkvlak${gekozen ? ' open' : ''}`}>
        <div className="srp-dagen">
          {enkelAandacht && nAandacht === 0 && <p className="empty">✓ Alles is verdeeld en klopt.</p>}
          {weekend.dagen.map((d) => {
            const vandaag = lijst.filter((w) => w.dag === d.dag && (!enkelAandacht || aandacht(w)))
            if (!vandaag.length) return null
            return (
              <section key={d.dag} className="srp-dag">
                <h2>{formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
                {d.blokken.map((b) => {
                  const w2 = vandaag.filter((w) => blokVan(w.aftrap) === b)
                  if (!w2.length) return null
                  return (
                    <div key={b} className="srp-blok">
                      <h3>{b}</h3>
                      <div className="srp-kaarten">
                        {w2.map((w) => {
                          const fout = fouten.get(w.matchId)
                          const n = kunnen.get(w.matchId) ?? 0
                          return (
                            <button
                              key={w.matchId}
                              type="button"
                              className={`srp-wedstrijd${w.scheidsrechter == null ? ' leeg' : ''}${fout ? ' fout' : ''}${gewijzigd.has(w.matchId) ? ' nieuw' : ''}${open === w.matchId ? ' aan' : ''}`}
                              aria-expanded={open === w.matchId}
                              onClick={() => setOpen((o) => (o === w.matchId ? null : w.matchId))}
                            >
                              <span className="srp-uur">{w.uur}</span>
                              <span className="srp-wie">
                                <strong>
                                  {w.thuis} <i>–</i> {w.uit}
                                </strong>
                                <small>
                                  {w.reeksNaam}
                                  {w.terrein && (
                                    <>
                                      {' · '}
                                      <MapPin size={11} aria-hidden /> {w.terrein}
                                    </>
                                  )}
                                </small>
                              </span>
                              <span className="srp-ref">
                                {w.scheidsrechter != null ? (
                                  <b>{naam.get(w.scheidsrechter) ?? 'Onbekend'}</b>
                                ) : (
                                  <>
                                    <b>Kies</b>
                                    <small className={n === 0 ? 'geen' : ''}>{n === 0 ? 'niemand kan' : `${n} ${n === 1 ? 'kan' : 'kunnen'}`}</small>
                                  </>
                                )}
                              </span>
                              {fout && (
                                <span className="srp-fout">
                                  <TriangleAlert size={14} aria-hidden /> {fout.join(' · ')}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>

        {gekozen && (
          <Paneel
            key={gekozen.matchId}
            titel={`${gekozen.thuis} – ${gekozen.uit}`}
            sub={`${formatDateBE(`${gekozen.dag}T12:00:00Z`, { weekday: 'long' })} ${gekozen.uur} · ${gekozen.reeksNaam}${gekozen.terrein ? ` · ${gekozen.terrein}` : ''}`}
            onSluit={() => setOpen(null)}
          >
            <Kandidaten
              w={gekozen}
              personen={personen}
              van={van}
              antwoorden={antwoorden}
              opmerkingen={opmerkingen}
              weekend={weekend}
              terrein={clubVan.get(gekozen.clubs[0] ?? -1) ?? null}
              onKies={(id) => kies(gekozen, id)}
            />
          </Paneel>
        )}
      </div>
    </>
  )
}

function Kandidaten({
  w,
  personen,
  van,
  antwoorden,
  opmerkingen,
  weekend,
  terrein,
  onKies,
}: {
  w: SrWedstrijd
  personen: SrPersoon[]
  van: Map<number, PlanWedstrijd[]>
  antwoorden: Beschikbaarheid
  opmerkingen: Record<string, string | undefined>
  weekend: SpeelWeekend
  terrein: SrClub | null
  onKies: (id: number | null) => void
}) {
  const [zoek, setZoek] = useState('')
  const q = zoek.trim().toLowerCase()
  const alle: Kandidaat[] = personen
    .map((p) => {
      const heeft = (van.get(p.id) ?? []).filter((x) => x.matchId !== w.matchId)
      return {
        p,
        b: beoordeel(w, p, heeft, antwoorden),
        km: afstandKm(p.profiel, terrein),
        dag: heeft.filter((x) => x.dag === w.dag).length,
        totaal: heeft.length,
      }
    })
    .filter((k) => !q || k.p.naam.toLowerCase().includes(q))
    .sort((a, b) => a.totaal - b.totaal || (a.km ?? 999) - (b.km ?? 999) || a.p.naam.localeCompare(b.p.naam))
  const groep = (s: Beoordeling['stand']) => alle.filter((k) => k.b.stand === s && k.p.id !== w.scheidsrechter)
  const huidig = alle.find((k) => k.p.id === w.scheidsrechter)

  const rij = (k: Kandidaat, nu = false) => {
    const nota = weekend.dagen.map((d) => opmerkingen[dagSleutel(k.p.id, d.dag)]).filter(Boolean).join(' · ')
    return (
      <li key={k.p.id}>
        <button type="button" className={`srp-kandidaat ${k.b.stand}${nu ? ' nu' : ''}`} onClick={() => onKies(nu ? null : k.p.id)}>
          <span className="srp-kandidaat-naam">
            <strong>{k.p.naam}</strong>
            <VervoerIcoon vervoer={k.p.profiel.vervoer} />
            {k.km != null && <small>± {Math.round(k.km)} km</small>}
          </span>
          <span className="srp-last">{nu ? 'Weghalen' : k.totaal === 0 ? 'nog niets' : `${k.dag} die dag · ${k.totaal} totaal`}</span>
          {k.b.redenen.length > 0 && <span className="srp-reden">{k.b.redenen.join(' · ')}</span>}
          {nota && <span className="srp-nota">“{nota}”</span>}
          {k.p.profiel.notitie && <span className="srp-nota">{k.p.profiel.notitie}</span>}
        </button>
      </li>
    )
  }
  const [kan, onbekend, nee] = [groep('kan'), groep('onbekend'), groep('nee')]

  return (
    <>
      {personen.length > 8 && <input className="srp-zoek" type="search" placeholder="Zoek op naam" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />}
      {huidig && (
        <>
          <h3 className="srp-groep">Aangeduid</h3>
          <ul className="srp-kandidaten">{rij(huidig, true)}</ul>
        </>
      )}
      <h3 className="srp-groep kan">Kan ({kan.length})</h3>
      {kan.length ? <ul className="srp-kandidaten">{kan.map((k) => rij(k))}</ul> : <p className="srp-niemand">Niemand gaf door dat het past.</p>}
      {onbekend.length > 0 && (
        <>
          <h3 className="srp-groep">Nog niets ingevuld ({onbekend.length})</h3>
          <ul className="srp-kandidaten">{onbekend.map((k) => rij(k))}</ul>
        </>
      )}
      {nee.length > 0 && (
        <details className="srp-nee" open={q !== '' || undefined}>
          <summary>Kan niet of past niet ({nee.length})</summary>
          <p className="srp-niemand">Toch kiezen mag. De wedstrijd blijft dan rood staan met de reden erbij.</p>
          <ul className="srp-kandidaten">{nee.map((k) => rij(k))}</ul>
        </details>
      )}
    </>
  )
}
