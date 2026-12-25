'use client'

import { ArrowLeft, ArrowRight, Check, LayoutDashboard, Plus, RotateCcw, Scaling, SquareKanban, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useMemo, useState, useTransition } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { FedIcon } from '@/components/fed-shell/FedIcon'
import { toast } from '@/components/Toaster'
import { SOORT_NAAM, type Bord, type BordSoort } from '@/lib/bord'
import type { Tegel, TegelKeuze } from '@/lib/dashboard'
import { post } from '@/lib/post'

/** De inhoud van de levende tegels, klaargemaakt door de server. Ontbreekt er een, dan is er niets te tonen. */
export type Inhoud = Record<string, ReactNode>

const MAATNAAM = { s: 'klein', m: 'breed', l: 'vol' } as const

export function Dashboard({ begin, eigen, keuzes, inhoud, soorten, magKiezen }: { begin: Tegel[]; eigen: boolean; keuzes: TegelKeuze[]; inhoud: Inhoud; soorten: BordSoort[]; magKiezen: boolean }) {
  const router = useRouter()
  const [ververst, start] = useTransition()
  const [bewerk, setBewerk] = useState(false)
  const [kiezer, setKiezer] = useState(false)
  // Tijdens het aanpassen telt wat hier staat; daarbuiten wat de server geeft.
  const [werk, setWerk] = useState<Tegel[] | null>(null)
  const [bezig, setBezig] = useState(false)
  const [sleept, setSleept] = useState<string | null>(null)
  const ken = useMemo(() => new Map(keuzes.map((t) => [t.k, t])), [keuzes])
  const tegels = werk ?? begin

  const zet = (n: Tegel[]) => setWerk(n)
  const schuif = (i: number, d: -1 | 1) => {
    const n = [...tegels]
    const [t] = n.splice(i, 1)
    n.splice(i + d, 0, t)
    zet(n)
  }
  const naar = (k: string, voor: string) => {
    if (k === voor) return
    const t = tegels.find((x) => x.k === k)
    if (!t) return
    const van = tegels.findIndex((x) => x.k === k)
    const plek = tegels.findIndex((x) => x.k === voor)
    const rest = tegels.filter((x) => x.k !== k)
    const i = rest.findIndex((x) => x.k === voor) + (van < plek ? 1 : 0)
    zet([...rest.slice(0, i), t, ...rest.slice(i)])
  }

  const bewaar = async (n: Tegel[] | null) => {
    setBezig(true)
    try {
      await post('/api/dashboard', { tegels: n })
      start(() => {
        router.refresh()
        setWerk(null)
        setBewerk(false)
        setKiezer(false)
      })
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  const klaar = () => {
    if (werk) void bewaar(werk)
    else setBewerk(false)
  }

  return (
    <>
      <header className="db-kop">
        <h1 className="page-title">Start</h1>
        {magKiezen &&
          (bewerk ? (
            <div>
              {eigen && (
                <button type="button" className="db-knop" disabled={bezig || ververst} aria-label="Terug naar standaard" title="Terug naar standaard" onClick={() => void bewaar(null)}>
                  <RotateCcw size={18} aria-hidden />
                </button>
              )}
              <button type="button" className="db-knop" onClick={() => setKiezer(true)}>
                <Plus size={18} aria-hidden /> Tegel
              </button>
              <button type="button" className="db-knop aan" disabled={bezig || ververst} onClick={klaar}>
                <Check size={18} aria-hidden /> Klaar
              </button>
            </div>
          ) : (
            <button type="button" className="db-knop" onClick={() => setBewerk(true)}>
              <LayoutDashboard size={18} aria-hidden /> Aanpassen
            </button>
          ))}
      </header>

      <div className={`db${bewerk ? ' bewerk' : ''}`}>
        {tegels.map((t, i) => {
          const d = ken.get(t.k)
          if (!d) return null
          const leeg = !d.href && inhoud[t.k] == null
          if (leeg && !bewerk) return null
          return (
            <div
              key={t.k}
              className={`db-tegel ${t.g}${d.href ? ' knop' : ''}${sleept === t.k ? ' sleept' : ''}`}
              draggable={bewerk}
              onDragStart={(e) => {
                // Sleept er iets in de tegel zelf (een kaart op een bord), dan blijft de tegel eraf.
                if (!bewerk) return
                e.dataTransfer.setData('text/plain', t.k)
                e.dataTransfer.effectAllowed = 'move'
                setSleept(t.k)
              }}
              onDragEnd={() => setSleept(null)}
              onDragOver={bewerk ? (e) => e.preventDefault() : undefined}
              onDrop={
                bewerk
                  ? (e) => {
                      e.preventDefault()
                      naar(e.dataTransfer.getData('text/plain'), t.k)
                    }
                  : undefined
              }
            >
              {bewerk ? (
                <>
                  <span className="db-naam">
                    <FedIcon naam={d.icoon} /> {d.titel}
                    {leeg && <small>nu leeg</small>}
                  </span>
                  <span className="db-acties">
                    <button type="button" aria-label={`${d.titel} naar voren`} disabled={i === 0} onClick={() => schuif(i, -1)}>
                      <ArrowLeft size={17} aria-hidden />
                    </button>
                    <button type="button" aria-label={`${d.titel} naar achteren`} disabled={i === tegels.length - 1} onClick={() => schuif(i, 1)}>
                      <ArrowRight size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`${d.titel} is ${MAATNAAM[t.g]}: andere maat`}
                      title="Andere maat"
                      onClick={() => zet(tegels.map((x) => (x.k === t.k ? { ...x, g: d.maten[(d.maten.indexOf(x.g) + 1) % d.maten.length] } : x)))}
                    >
                      <Scaling size={17} aria-hidden />
                    </button>
                    <button type="button" className="weg" aria-label={`${d.titel} weghalen`} onClick={() => zet(tegels.filter((x) => x.k !== t.k))}>
                      <X size={17} aria-hidden />
                    </button>
                  </span>
                </>
              ) : d.href ? (
                <Link href={d.href}>
                  <FedIcon naam={d.icoon} />
                  <span>{d.titel}</span>
                </Link>
              ) : (
                inhoud[t.k]
              )}
            </div>
          )
        })}
        {bewerk && (
          <button type="button" className="db-tegel s db-plus" onClick={() => setKiezer(true)}>
            <Plus size={24} aria-hidden />
            <span>Tegel</span>
          </button>
        )}
      </div>

      {kiezer && (
        <Kiezer
          keuzes={keuzes}
          op={new Set(tegels.map((t) => t.k))}
          soorten={soorten}
          onSluit={() => setKiezer(false)}
          onWissel={(d) => zet(tegels.some((t) => t.k === d.k) ? tegels.filter((t) => t.k !== d.k) : [...tegels, { k: d.k, g: d.g }])}
          // Een nieuw bord komt bovenaan en is meteen te gebruiken.
          onBord={(id) => void bewaar([{ k: `bord-${id}`, g: 'l' }, ...tegels])}
        />
      )}
    </>
  )
}

function Kiezer({ keuzes, op, soorten, onSluit, onWissel, onBord }: { keuzes: TegelKeuze[]; op: Set<string>; soorten: BordSoort[]; onSluit: () => void; onWissel: (d: TegelKeuze) => void; onBord: (id: number) => void }) {
  const [zoek, setZoek] = useState('')
  const q = zoek.trim().toLowerCase()
  const groepen = new Map<string, TegelKeuze[]>()
  for (const t of keuzes) if (!q || t.titel.toLowerCase().includes(q)) groepen.set(t.groep, [...(groepen.get(t.groep) ?? []), t])
  return (
    <FedDialoog titel="Tegels" onClose={onSluit} breed>
      <NieuwBord soorten={soorten} onBord={onBord} />
      <input className="db-zoek" type="search" placeholder="Zoek een tegel" aria-label="Zoek een tegel" value={zoek} onChange={(e) => setZoek(e.target.value)} />
      {[...groepen.entries()].map(([g, l]) => (
        <section key={g} className="db-groep">
          <h3>{g}</h3>
          <div>
            {l.map((d) => (
              <button key={d.k} type="button" aria-pressed={op.has(d.k)} onClick={() => onWissel(d)}>
                <FedIcon naam={d.icoon} />
                <span>{d.titel}</span>
                {op.has(d.k) ? <Check size={17} aria-hidden /> : <Plus size={17} aria-hidden />}
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groepen.size && <p className="hub-empty">Niets gevonden.</p>}
    </FedDialoog>
  )
}

/** Een kanbanbord maken: een naam, voor wie, klaar. */
export function NieuwBord({ soorten, onBord }: { soorten: BordSoort[]; onBord: (id: number) => void }) {
  const [naam, setNaam] = useState('')
  const [soort, setSoort] = useState<BordSoort>('eigen')
  const [bezig, setBezig] = useState(false)
  return (
    <form
      className="db-bord"
      onSubmit={async (e) => {
        e.preventDefault()
        setBezig(true)
        try {
          const d = await post<{ bord: Bord }>('/api/borden', { actie: 'maak', naam, soort })
          setNaam('')
          onBord(d.bord.id)
        } catch (err) {
          toast('error', (err as Error).message)
        } finally {
          setBezig(false)
        }
      }}
    >
      <SquareKanban size={20} aria-hidden />
      <input value={naam} maxLength={60} placeholder="Nieuw kanbanbord" aria-label="Naam van het nieuwe bord" onChange={(e) => setNaam(e.target.value)} />
      {soorten.length > 1 && (
        <select aria-label="Voor wie" value={soort} onChange={(e) => setSoort(e.target.value as BordSoort)}>
          {soorten.map((s) => (
            <option key={s} value={s}>{SOORT_NAAM[s]}</option>
          ))}
        </select>
      )}
      <button type="submit" disabled={bezig || !naam.trim()}>Maak</button>
    </form>
  )
}
