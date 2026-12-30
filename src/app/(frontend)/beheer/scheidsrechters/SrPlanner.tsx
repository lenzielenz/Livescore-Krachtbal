'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import { toast } from '@/components/Toaster'
import { zaterdagVan } from '@/lib/datetime'
import { laatsteWint } from '@/lib/laatste-wint'
import { conflicten, type SrProfiel } from '@/lib/scheidsrechter-planning'
import { dagSleutel, weekendLabel, type Antwoord, type Blok } from '@/lib/sr-beschikbaarheid'
import { BeschikbaarTab } from './BeschikbaarTab'
import { ProfielenTab } from './ProfielenTab'
import type { SrData } from './typen'
import { VerdeelTab } from './VerdeelTab'

type Tab = 'verdelen' | 'beschikbaar' | 'scheidsrechters'
const TABS: [Tab, string][] = [
  ['verdelen', 'Verdelen'],
  ['beschikbaar', 'Wie kan'],
  ['scheidsrechters', 'Personen'],
]

export function SrPlanner({ data }: { data: SrData }) {
  const router = useRouter()
  const gevraagd = useSearchParams().get('tab')
  const [tab, setTab] = useState<Tab>(TABS.find(([t]) => t === gevraagd)?.[0] ?? 'verdelen')
  const [zaterdag, setZaterdag] = useState(data.weekends[0]?.zaterdag ?? '')
  // Wat hier gewijzigd werd, bovenop wat de server gaf: na bewaren en verversen valt het vanzelf samen.
  const [keuze, setKeuze] = useState<Map<number, number | null>>(new Map())
  const [eigenAntwoord, setEigenAntwoord] = useState<Record<string, Partial<Record<Blok, Antwoord | null>>>>({})
  const [eigenProfiel, setEigenProfiel] = useState<Record<number, SrProfiel>>({})
  const [bezig, setBezig] = useState(false)

  // Verse gegevens van de server: wat daar nu ook zo staat, is geen eigen wijziging meer.
  const [vorigeLijst, setVorigeLijst] = useState(data.wedstrijden)
  if (vorigeLijst !== data.wedstrijden) {
    setVorigeLijst(data.wedstrijden)
    const server = new Map(data.wedstrijden.map((w) => [w.matchId, w.scheidsrechter]))
    setKeuze((m) => new Map([...m].filter(([id, r]) => server.has(id) && server.get(id) !== r)))
  }

  const personen = useMemo(() => data.personen.map((p) => (eigenProfiel[p.id] ? { ...p, profiel: eigenProfiel[p.id] } : p)), [data.personen, eigenProfiel])
  const antwoorden = useMemo(() => {
    const uit = { ...data.antwoorden }
    for (const [k, v] of Object.entries(eigenAntwoord)) uit[k] = { ...uit[k], ...v }
    return uit
  }, [data.antwoorden, eigenAntwoord])
  const wedstrijden = useMemo(
    () => data.wedstrijden.map((w) => (keuze.has(w.matchId) ? { ...w, scheidsrechter: keuze.get(w.matchId) ?? null } : w)),
    [data.wedstrijden, keuze],
  )
  const gewijzigd = useMemo(
    () => new Set(data.wedstrijden.filter((w) => keuze.has(w.matchId) && (keuze.get(w.matchId) ?? null) !== w.scheidsrechter).map((w) => w.matchId)),
    [data.wedstrijden, keuze],
  )
  const fouten = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const c of conflicten(wedstrijden, personen, antwoorden)) m.set(c.matchId, [...(m.get(c.matchId) ?? []), c.reden])
    return m
  }, [wedstrijden, personen, antwoorden])
  const perWeekend = useMemo(() => {
    const m = new Map<string, { totaal: number; vol: number; fout: number }>()
    for (const w of wedstrijden) {
      const za = zaterdagVan(w.dag)
      const t = m.get(za) ?? { totaal: 0, vol: 0, fout: 0 }
      t.totaal += 1
      if (w.scheidsrechter != null) t.vol += 1
      if (fouten.has(w.matchId)) t.fout += 1
      m.set(za, t)
    }
    return m
  }, [wedstrijden, fouten])

  useEffect(() => {
    if (!gewijzigd.size) return
    const waarschuw = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', waarschuw)
    return () => window.removeEventListener('beforeunload', waarschuw)
  }, [gewijzigd.size])

  const bewaar = async () => {
    setBezig(true)
    try {
      const res = await fetch('/api/federatie/toewijzingen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ toewijzingen: [...gewijzigd].map((matchId) => ({ matchId, officialId: keuze.get(matchId) ?? null })) }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string; gewijzigd?: number }
      if (!res.ok) return toast('error', d.error ?? 'Bewaren mislukt.')
      toast('success', `${d.gewijzigd ?? 0} bewaard en verwittigd.`)
      router.refresh()
    } catch {
      toast('error', 'Geen verbinding. Nog niet bewaard.')
    } finally {
      setBezig(false)
    }
  }

  // De verantwoordelijke vult in voor wie belt of geen login heeft: meteen bewaard.
  const toon = (sleutel: string, a: Antwoord | null) => {
    const [officialId, dag, blok] = sleutel.split('|') as [string, string, Blok]
    const k = dagSleutel(Number(officialId), dag)
    setEigenAntwoord((s) => ({ ...s, [k]: { ...s[k], [blok]: a } }))
  }
  const [bewaarAntwoord] = useState(() =>
    laatsteWint<Antwoord | null>(
      async (sleutel, a) => {
        const [officialId, dag, blok] = sleutel.split('|')
        const res = await fetch('/api/scheidsrechter/beschikbaarheid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ officialId: Number(officialId), dagen: [{ dag, [blok]: a }] }),
        })
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error)
      },
      (sleutel, bewaard, fout) => {
        toon(sleutel, bewaard)
        toast('error', fout.message || 'Bewaren mislukt.')
      },
    ),
  )
  const zetAntwoord = (officialId: number, dag: string, blok: Blok, a: Antwoord | null) => {
    const sleutel = `${dagSleutel(officialId, dag)}|${blok}`
    void bewaarAntwoord(sleutel, a, antwoorden[dagSleutel(officialId, dag)]?.[blok] ?? null)
    toon(sleutel, a)
  }

  const weekend = data.weekends.find((w) => w.zaterdag === zaterdag) ?? data.weekends[0]

  return (
    <div className="srp">
      <nav className="srp-tabs" role="tablist" aria-label="Onderdelen">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'aan' : ''} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </nav>

      {tab !== 'scheidsrechters' && weekend && (
        <div className="srp-weekends" role="group" aria-label="Kies een speelweekend">
          {data.weekends.map((w) => {
            const t = perWeekend.get(w.zaterdag) ?? { totaal: 0, vol: 0, fout: 0 }
            const klaar = t.totaal > 0 && t.vol === t.totaal && !t.fout
            return (
              <button
                key={w.zaterdag}
                type="button"
                className={`srp-weekend${w === weekend ? ' aan' : ''}${klaar ? ' klaar' : ''}${t.fout ? ' fout' : ''}`}
                aria-pressed={w === weekend}
                onClick={(e) => {
                  setZaterdag(w.zaterdag)
                  e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
                }}
              >
                <strong>{weekendLabel(w.zaterdag, 'short')}</strong>
                <span>{t.totaal ? `${t.vol}/${t.totaal}` : '–'}</span>
                <progress max={Math.max(1, t.totaal)} value={t.vol} aria-hidden />
              </button>
            )
          })}
        </div>
      )}

      {tab === 'verdelen' && weekend && (
        <VerdeelTab
          key={weekend.zaterdag}
          weekend={weekend}
          wedstrijden={wedstrijden}
          personen={personen}
          clubs={data.clubs}
          antwoorden={antwoorden}
          opmerkingen={data.opmerkingen}
          fouten={fouten}
          gewijzigd={gewijzigd}
          onKies={(wijziging) => setKeuze((m) => new Map([...m, ...wijziging]))}
        />
      )}
      {tab === 'beschikbaar' && weekend && (
        <BeschikbaarTab
          key={weekend.zaterdag}
          weekend={weekend}
          wedstrijden={wedstrijden}
          personen={personen}
          antwoorden={antwoorden}
          opmerkingen={data.opmerkingen}
          onZet={zetAntwoord}
        />
      )}
      {tab === 'scheidsrechters' && (
        <ProfielenTab personen={personen} clubs={data.clubs} wedstrijden={wedstrijden} onBewaard={(id, p) => setEigenProfiel((s) => ({ ...s, [id]: p }))} />
      )}

      {gewijzigd.size > 0 && (
        <div className="srp-bewaar" role="region" aria-label="Niet bewaarde wijzigingen">
          <span>
            <strong>{gewijzigd.size}</strong> <span className="woord">{gewijzigd.size === 1 ? 'wijziging' : 'wijzigingen'}</span>
          </span>
          <button type="button" className="srp-knop" disabled={bezig} onClick={() => setKeuze(new Map())}>
            Wissen
          </button>
          <button type="button" className="srp-knop primair" disabled={bezig} onClick={bewaar}>
            {bezig ? 'Bewaren…' : 'Bewaren'}
          </button>
        </div>
      )}
    </div>
  )
}
