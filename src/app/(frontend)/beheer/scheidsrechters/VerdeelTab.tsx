'use client'

import { CheckCheck, Clock, Hand, ListOrdered, MapPin, Sparkles, TriangleAlert, Users } from 'lucide-react'
import { useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { VeldenKiezer } from '@/components/VeldenKiezer'
import { formatDateBE } from '@/lib/datetime'
import { beoordeel, vulAutomatisch, type Beoordeling, type Beschikbaarheid, type PlanWedstrijd } from '@/lib/scheidsrechter-planning'
import { afstandKm, blokVan, dagSleutel, type SpeelWeekend } from '@/lib/sr-beschikbaarheid'
import { langsteReeks } from '@/lib/velden'
import { Paneel } from './Paneel'
import type { SrClub, SrPersoon, SrWedstrijd } from './typen'
import { VervoerIcoon } from '@/components/Vervoer'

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
  // Een heel veld openen: iemand meteen voor een reeks na elkaar aanduiden.
  const [baan, setBaan] = useState<string | null>(null)
  const [perVeld, setPerVeld] = useState(true)
  const [naElkaar, setNaElkaar] = useState(3)
  const [enkelAandacht, setEnkelAandacht] = useState(false)
  // Eerst wie 'kan' doorgaf; blijven er gaten, dan neemt de volgende tik ook wie nog niets invulde.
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
      naElkaar,
      enkel: new Set(lijst.map((w) => w.matchId)),
    })
    const nieuw = new Map<number, number | null>()
    plan.forEach((w, i) => {
      if (w.scheidsrechter !== wedstrijden[i].scheidsrechter) nieuw.set(w.matchId, w.scheidsrechter)
    })
    onKies(nieuw)
    const rest = leeg - nieuw.size
    if (rest > 0) setOokOnbekend(true)
    if (!nieuw.size) toast('info', 'Niemand meer vrij.')
    else toast('success', `${nieuw.size} ingevuld${rest ? `, ${rest} leeg` : ''}`)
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

  const kaart = (w: SrWedstrijd, inVeld = false) => {
    const fout = [...(fouten.get(w.matchId) ?? []), ...(inVeld && w.dubbel ? ['geen veld vrij'] : [])]
    const n = kunnen.get(w.matchId) ?? 0
    return (
      <button
        key={w.matchId}
        type="button"
        className={`srp-wedstrijd${w.scheidsrechter == null ? ' leeg' : ''}${fout.length ? ' fout' : ''}${gewijzigd.has(w.matchId) ? ' nieuw' : ''}${open === w.matchId ? ' aan' : ''}`}
        aria-expanded={open === w.matchId}
        onClick={() => { setBaan(null); setOpen((o) => (o === w.matchId ? null : w.matchId)) }}
      >
        <span className="srp-uur">{w.uur}</span>
        <span className="srp-wie">
          <strong>{w.thuis} <i>–</i> {w.uit}</strong>
          <small>{w.reeksNaam}</small>
        </span>
        <span className="srp-ref">
          {w.scheidsrechter != null ? (
            <>
              <b>{naam.get(w.scheidsrechter) ?? 'Onbekend'}</b>
              {/* Net hier gekozen: dan is er nog niets gevraagd. */}
              {!gewijzigd.has(w.matchId) && (
                <small className={w.akkoord ? 'ok' : 'wacht'}>
                  {w.akkoord ? <CheckCheck size={13} aria-hidden /> : <Clock size={13} aria-hidden />} {w.akkoord ? 'bevestigd' : 'wacht'}
                </small>
              )}
            </>
          ) : (
            <>
              <b>Kies</b>
              <small className={n === 0 ? 'geen' : ''}>{n === 0 ? 'niemand' : `${n} vrij`}</small>
            </>
          )}
        </span>
        {fout.length > 0 && <span className="srp-fout"><TriangleAlert size={14} aria-hidden /> {fout.join(' · ')}</span>}
      </button>
    )
  }

  /** De terreinen van één dag, elk met zijn velden naast elkaar. */
  const terreinen = (vandaag: SrWedstrijd[]) => {
    const per = new Map<number | null, SrWedstrijd[]>()
    for (const w of vandaag) per.set(w.clubs[0], [...(per.get(w.clubs[0]) ?? []), w])
    return [...per.entries()].map(([id, ws]) => {
      const c = id != null ? clubVan.get(id) : undefined
      const velden = [...new Set(ws.map((w) => w.veld))].sort((a, b) => a - b)
      return (
        <article key={String(id)} className="srp-terrein">
          <header>
            <h3>{c?.naam ?? 'Terrein onbekend'}{c?.plaats && !c.naam.includes(c.plaats) && <small>{c.plaats}</small>}</h3>
            {c && <VeldenKiezer clubId={c.id} velden={c.velden} naam={c.naam} />}
          </header>
          <div className="srp-velden">
            {velden.map((v) => {
              const hier = ws.filter((w) => w.veld === v).sort((a, b) => a.aftrap - b.aftrap)
              const vol = hier.filter((w) => w.scheidsrechter != null).length
              return (
                <section key={v}>
                  <button type="button" className={`srp-veldkop${baan === hier[0].baan ? ' aan' : ''}`} aria-expanded={baan === hier[0].baan} onClick={() => { setOpen(null); setBaan((b) => (b === hier[0].baan ? null : hier[0].baan)) }}>
                    <b>Veld {v}</b>
                    <span className={vol === hier.length ? 'vol' : ''}>{vol}/{hier.length}</span>
                    <Users size={17} aria-hidden />
                  </button>
                  {hier.map((w) => kaart(w, true))}
                </section>
              )
            })}
          </div>
        </article>
      )
    })
  }
  const veldLijst = baan ? lijst.filter((w) => w.baan === baan).sort((a, b) => a.aftrap - b.aftrap) : []

  if (!lijst.length) return <p className="empty">Geen wedstrijden in dit weekend.</p>

  return (
    <>
      <div className="srp-balk">
        <button type="button" className="srp-knop primair" disabled={leeg === 0} onClick={vul} title={ookOnbekend ? 'Ook wie nog niets invulde' : 'Met wie doorgaf dat het past'}>
          <Sparkles size={16} aria-hidden /> {ookOnbekend && leeg ? 'Vul de rest' : 'Vul in'}
        </button>
        <label className="srp-na" title="Hoeveel wedstrijden na elkaar op hetzelfde veld">
          <Users size={16} aria-hidden /> <span className="srp-verborgen">Na elkaar</span>
          <select aria-label="Wedstrijden na elkaar op hetzelfde veld" value={naElkaar} onChange={(e) => setNaElkaar(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>max. {n} na elkaar</option>)}
          </select>
        </label>
        <button type="button" className="srp-knop" aria-label={perVeld ? 'Toon per uur' : 'Toon per veld'} title={perVeld ? 'Toon per uur' : 'Toon per veld'} onClick={() => setPerVeld((v) => !v)}>
          {perVeld ? <ListOrdered size={18} aria-hidden /> : <MapPin size={18} aria-hidden />}
        </button>
        <button type="button" className={`srp-knop filter${enkelAandacht ? ' aan' : ''}`} aria-pressed={enkelAandacht} onClick={() => setEnkelAandacht((v) => !v)}>
          <TriangleAlert size={16} aria-hidden /> {nAandacht}<span className="srp-verborgen"> vragen aandacht</span>
        </button>
      </div>

      <div className={`srp-werkvlak${gekozen || veldLijst.length ? ' open' : ''}`}>
        <div className="srp-dagen">
          {enkelAandacht && nAandacht === 0 && <p className="empty"><Ic>✓</Ic> Alles in orde</p>}
          {weekend.dagen.map((d) => {
            const vandaag = lijst.filter((w) => w.dag === d.dag && (!enkelAandacht || aandacht(w)))
            if (!vandaag.length) return null
            return (
              <section key={d.dag} className="srp-dag">
                <h2>{formatDateBE(`${d.dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
                {perVeld ? terreinen(vandaag) : d.blokken.map((b) => {
                  const w2 = vandaag.filter((w) => blokVan(w.aftrap) === b)
                  if (!w2.length) return null
                  return (
                    <div key={b} className="srp-blok">
                      <h3>{b}</h3>
                      <div className="srp-kaarten">
                        {w2.map((w) => kaart(w))}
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
              nieuw={gewijzigd.has(gekozen.matchId)}
              onKies={(id) => kies(gekozen, id)}
            />
          </Paneel>
        )}
        {!gekozen && veldLijst.length > 0 && (
          <Paneel
            key={baan}
            titel={`${clubVan.get(veldLijst[0].clubs[0] ?? -1)?.naam ?? 'Terrein'} · veld ${veldLijst[0].veld}`}
            sub={`${formatDateBE(`${veldLijst[0].dag}T12:00:00Z`, { weekday: 'long' })} ${veldLijst[0].uur}–${veldLijst.at(-1)!.uur}`}
            onSluit={() => setBaan(null)}
          >
            <VeldKandidaten
              veld={veldLijst}
              personen={personen}
              van={van}
              antwoorden={antwoorden}
              max={naElkaar}
              terrein={clubVan.get(veldLijst[0].clubs[0] ?? -1) ?? null}
              onKies={onKies}
            />
          </Paneel>
        )}
      </div>
    </>
  )
}

/** Wie kan dit veld nemen, en hoeveel wedstrijden na elkaar? Eén tik duidt hem voor die reeks aan. */
function VeldKandidaten({
  veld,
  personen,
  van,
  antwoorden,
  max,
  terrein,
  onKies,
}: {
  veld: SrWedstrijd[]
  personen: SrPersoon[]
  van: Map<number, PlanWedstrijd[]>
  antwoorden: Beschikbaarheid
  max: number
  terrein: SrClub | null
  onKies: (wijziging: Map<number, number | null>) => void
}) {
  const leeg = veld.some((w) => w.scheidsrechter == null)
  const rijen = personen
    .map((p) => ({ p, r: langsteReeks(veld, p, van.get(p.id) ?? [], antwoorden, max), km: afstandKm(p.profiel, terrein) }))
    // Enkel wie er iets bij krijgt: een reeks die hij al helemaal heeft, helpt niet.
    .filter((x) => x.r.matchIds.some((id) => veld.find((w) => w.matchId === id)?.scheidsrechter == null))
    .sort((a, b) => b.r.kan - a.r.kan || b.r.matchIds.length - a.r.matchIds.length || (a.km ?? 999) - (b.km ?? 999) || a.p.naam.localeCompare(b.p.naam))
  return (
    <>
      <ol className="srp-reeks-uren">
        {veld.map((w) => (
          <li key={w.matchId} className={w.scheidsrechter == null ? 'leeg' : ''}>
            <b>{w.uur}</b> {w.scheidsrechter != null ? (personen.find((p) => p.id === w.scheidsrechter)?.naam ?? 'Onbekend') : 'open'}
          </li>
        ))}
      </ol>
      {!leeg ? (
        <p className="srp-niemand"><Ic>✓</Ic> Vol</p>
      ) : !rijen.length ? (
        <p className="srp-niemand">Niemand</p>
      ) : (
        <ul className="srp-kandidaten">
          {rijen.map(({ p, r, km }) => {
            const n = r.matchIds.length
            return (
              <li key={p.id}>
                <button type="button" className={`srp-kandidaat ${r.kan === n ? 'kan' : 'onbekend'}`} aria-label={`${p.naam}: ${n} na elkaar${r.kan < n ? `, ${n - r.kan} niet bevestigd` : ''}`} onClick={() => onKies(new Map(r.matchIds.map((id) => [id, p.id])))}>
                  <span className="srp-kandidaat-naam">
                    <strong>{p.naam}</strong>
                    <VervoerIcoon vervoer={p.profiel.vervoer} />
                    {km != null && <small>{Math.round(km)} km</small>}
                  </span>
                  <span className="srp-aantal">{n}×</span>
                  <span className="srp-strook" aria-hidden>
                    {veld.map((w) => {
                      const mee = r.matchIds.includes(w.matchId)
                      const a = mee ? beoordeel(w, p, [], antwoorden).stand : null
                      return <i key={w.matchId} className={a ?? ''}>{w.uur}</i>
                    })}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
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
  nieuw,
  onKies,
}: {
  w: SrWedstrijd
  personen: SrPersoon[]
  van: Map<number, PlanWedstrijd[]>
  antwoorden: Beschikbaarheid
  opmerkingen: Record<string, string | undefined>
  weekend: SpeelWeekend
  terrein: SrClub | null
  /** Hier nog niet bewaard: dan kan er ook nog niets gevraagd worden. */
  nieuw: boolean
  onKies: (id: number | null) => void
}) {
  const [zoek, setZoek] = useState('')
  const [bezig, vraag] = useActie('/api/federatie/sr-rondvraag')
  const [nu] = useState(() => Date.now())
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
            {k.km != null && <small>{Math.round(k.km)} km</small>}
          </span>
          <span className="srp-last">{nu ? 'Weghalen' : k.totaal ? `${k.totaal}×` : ''}</span>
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
      {personen.length > 8 && <input className="srp-zoek" type="search" placeholder="Zoek" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />}
      {w.scheidsrechter == null && !nieuw && w.aftrap > nu && kan.length + onbekend.length > 0 && (
        <button type="button" className="srp-knop srp-rondvraag" disabled={bezig} onClick={() => void vraag({ matchId: w.matchId }, 'Vraag verstuurd. Wie eerst is, heeft ze.')}>
          <Hand size={16} aria-hidden /> Vraag het rond
        </button>
      )}
      {huidig && (
        <>
          <h3 className="srp-groep">Aangeduid</h3>
          <ul className="srp-kandidaten">{rij(huidig, true)}</ul>
        </>
      )}
      <h3 className="srp-groep kan">Kan ({kan.length})</h3>
      {kan.length ? <ul className="srp-kandidaten">{kan.map((k) => rij(k))}</ul> : <p className="srp-niemand">Niemand</p>}
      {onbekend.length > 0 && (
        <>
          <h3 className="srp-groep">Niet ingevuld ({onbekend.length})</h3>
          <ul className="srp-kandidaten">{onbekend.map((k) => rij(k))}</ul>
        </>
      )}
      {nee.length > 0 && (
        <details className="srp-nee" open={q !== '' || undefined}>
          <summary>Past niet ({nee.length})</summary>
          <ul className="srp-kandidaten">{nee.map((k) => rij(k))}</ul>
        </details>
      )}
    </>
  )
}
