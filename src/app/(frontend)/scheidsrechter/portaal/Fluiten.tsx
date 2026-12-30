'use client'

import { ArrowRightLeft, Check, CheckCheck, ClipboardCheck, Hand, MapPin, Navigation, X } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { useActie } from '@/components/use-actie'
import { dateStrBE, formatDateBE } from '@/lib/datetime'
import type { FluitWedstrijd } from '@/lib/sr-aanduiding'
import type { Verdienste } from '@/lib/sr-verdienste'
import { formatEuro } from '@/lib/vergoeding'

const perDag = (l: FluitWedstrijd[]) => {
  const m = new Map<string, FluitWedstrijd[]>()
  for (const w of l) {
    const d = dateStrBE(new Date(w.datum))
    m.set(d, [...(m.get(d) ?? []), w])
  }
  return [...m.entries()]
}
const euro = (n: number) => formatEuro(n).replace(',00', '')
/** Wat je krijgt voor deze wedstrijd: het bedrag, en hoe het samengesteld is. */
function Geld({ v }: { v: Verdienste }) {
  return (
    <span className="fl-geldje">
      <b>
        {v.geschat && v.km > 0 && '± '}
        {euro(v.bedrag)}
      </b>
      {v.km > 0 ? <small>waarvan {v.km} km</small> : v.kmOnbekend ? <small>+ km</small> : null}
    </span>
  )
}
const dagNaam = (dag: string) => {
  const t = formatDateBE(`${dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })
  return t[0]!.toUpperCase() + t.slice(1)
}

/** Mijn wedstrijden: eerst wat nog moet, dan per dag. Een nieuwe aanduiding vraagt één tik. */
export function MijnFluiten({ lijst }: { lijst: FluitWedstrijd[] }) {
  const afwerken = lijst.filter((w) => w.status === 'finished')
  const live = lijst.filter((w) => w.status === 'live')
  const komend = lijst.filter((w) => w.status === 'scheduled')
  const vraag = komend.filter((w) => !w.akkoord && w.kanNog).length
  if (!lijst.length) {
    return (
      <p className="fl-leeg">
        Nog geen wedstrijden. <Link href="/scheidsrechter/portaal?tab=vrij">Bekijk de vrije</Link>
      </p>
    )
  }
  return (
    <section className="fl" aria-label="Mijn wedstrijden">
      {[...live, ...afwerken].map((w) => (
        <Link key={w.id} href={`/scheidsrechter/${w.id}`} className={`fl-nu ${w.status}`}>
          <ClipboardCheck size={22} aria-hidden />
          <span>
            <b>{w.status === 'live' ? 'Nu bezig' : 'Blad afwerken'}</b>
            <small>{w.wat}</small>
          </span>
        </Link>
      ))}
      {vraag > 0 && (
        <p className="fl-vraag" role="status">
          <b>{vraag}</b> te bevestigen
        </p>
      )}
      {perDag(komend).map(([dag, ws]) => (
        <section key={dag} className="fl-dag">
          <h2>
            {dagNaam(dag)}
            {ws.length > 1 && (
              <span>
                {ws.length} wedstrijden · {ws.some((w) => w.verdienste.geschat && w.verdienste.km) && '± '}
                {euro(ws.reduce((n, w) => n + w.verdienste.bedrag, 0))}
              </span>
            )}
          </h2>
          {ws.map((w) => (
            <Mijn key={w.id} w={w} />
          ))}
        </section>
      ))}
    </section>
  )
}

function Mijn({ w }: { w: FluitWedstrijd }) {
  const [bezig, doe] = useActie(`/api/scheidsrechter/wedstrijd/${w.id}`)
  const [venster, setVenster] = useState<'kanniet' | 'doorgeven' | null>(null)
  const sluit = () => setVenster(null)
  const [zoek, setZoek] = useState('')
  const naar = w.naar.filter((n) => n.naam.toLowerCase().includes(zoek.trim().toLowerCase()))
  return (
    <article className={`fl-kaart${w.akkoord ? ' ok' : ' open'}`}>
      <time className="fl-uur">{w.uur}</time>
      <div className="fl-wat">
        <strong>{w.wat}</strong>
        <small>
          {w.reeks}
          {w.akkoord && (
            <em>
              <CheckCheck size={14} aria-hidden /> Bevestigd
            </em>
          )}
        </small>
        {w.terrein &&
          (w.route ? (
            <a href={w.route} target="_blank" rel="noreferrer" className="fl-plek">
              <Navigation size={14} aria-hidden /> {w.terrein}
            </a>
          ) : (
            <span className="fl-plek">
              <MapPin size={14} aria-hidden /> {w.terrein}
            </span>
          ))}
        <Geld v={w.verdienste} />
      </div>
      <div className="fl-knoppen">
        {w.kanNog && !w.akkoord ? (
          <button type="button" className="fl-ja" disabled={bezig} onClick={() => void doe({ action: 'akkoord' }, 'Bevestigd')}>
            <Check size={18} aria-hidden /> Ik fluit
          </button>
        ) : (
          <Link href={`/scheidsrechter/${w.id}`} className="fl-blad">
            <ClipboardCheck size={17} aria-hidden /> Blad
          </Link>
        )}
        {w.kanNog && (
          <>
            <button type="button" disabled={bezig} onClick={() => setVenster('kanniet')}>
              <X size={17} aria-hidden /> Kan niet
            </button>
            <button type="button" disabled={bezig} aria-label="Doorgeven" title="Doorgeven" onClick={() => setVenster('doorgeven')}>
              <ArrowRightLeft size={17} aria-hidden />
            </button>
          </>
        )}
      </div>
      {venster === 'kanniet' && (
        <FedDialoog titel="Kan je niet?" onClose={sluit}>
          <p className="fl-uitleg">
            <b>{w.wat}</b>
            <br />
            De wedstrijd komt vrij en de verantwoordelijke zoekt iemand anders.
          </p>
          <div className="fl-keuze">
            <button type="button" className="fl-nee" disabled={bezig} onClick={() => void doe({ action: 'release' }, 'Doorgegeven').then((ok) => ok && sluit())}>
              <X size={18} aria-hidden /> Ik kan niet
            </button>
            {w.naar.length > 0 && (
              <button type="button" onClick={() => setVenster('doorgeven')}>
                <ArrowRightLeft size={18} aria-hidden /> Zelf doorgeven
              </button>
            )}
          </div>
        </FedDialoog>
      )}
      {venster === 'doorgeven' && (
        <FedDialoog titel="Aan wie?" onClose={sluit}>
          {w.naar.length > 8 && <input className="fl-zoek" type="search" placeholder="Zoek" aria-label="Zoek een scheidsrechter" value={zoek} onChange={(e) => setZoek(e.target.value)} />}
          <ul className="fl-namen">
            {naar.map((n) => (
              <li key={n.id}>
                <button type="button" disabled={bezig} onClick={() => void doe({ action: 'handoff', targetOfficialId: n.id }, `Doorgegeven aan ${n.naam}`).then((ok) => ok && sluit())}>
                  {n.naam}
                </button>
              </li>
            ))}
            {!naar.length && <li className="fl-uitleg">Niemand anders is vrij.</li>}
          </ul>
        </FedDialoog>
      )}
    </article>
  )
}

/** Vrije wedstrijden: enkel wat bij je past, de rest op vraag. */
export function VrijFluiten({ lijst }: { lijst: FluitWedstrijd[] }) {
  const [alles, setAlles] = useState(false)
  const past = useMemo(() => lijst.filter((w) => !w.redenen.length), [lijst])
  const toon = alles ? lijst : past
  return (
    <section className="fl" aria-label="Vrije wedstrijden">
      <div className="fl-balk" role="group" aria-label="Welke wedstrijden">
        <button type="button" aria-pressed={!alles} onClick={() => setAlles(false)}>
          Past voor mij ({past.length})
        </button>
        <button type="button" aria-pressed={alles} onClick={() => setAlles(true)}>
          Alle ({lijst.length})
        </button>
      </div>
      {!toon.length && <p className="fl-leeg"><Ic>✓</Ic> Geen vrije wedstrijden</p>}
      {perDag(toon).map(([dag, ws]) => (
        <section key={dag} className="fl-dag">
          <h2>{dagNaam(dag)}</h2>
          {ws.map((w) => (
            <Vrij key={w.id} w={w} />
          ))}
        </section>
      ))}
    </section>
  )
}

function Vrij({ w }: { w: FluitWedstrijd }) {
  const [bezig, doe] = useActie(`/api/scheidsrechter/wedstrijd/${w.id}`)
  // Zei je "kan niet", dan mag je je altijd bedenken; iets anders houdt wel tegen.
  const kan = w.redenen.every((r) => r === 'kan niet')
  return (
    <article className="fl-kaart">
      <time className="fl-uur">{w.uur}</time>
      <div className="fl-wat">
        <strong>{w.wat}</strong>
        <small>{w.reeks}</small>
        {w.terrein && (
          <span className="fl-plek">
            <MapPin size={14} aria-hidden /> {w.terrein}
          </span>
        )}
        <Geld v={w.verdienste} />
        {w.redenen.length > 0 && <span className="fl-reden">{w.redenen.join(' · ')}</span>}
      </div>
      {kan && (
        <div className="fl-knoppen">
          <button type="button" className="fl-ja" disabled={bezig} onClick={() => void doe({ action: 'claim' }, 'Jij fluit deze wedstrijd')}>
            <Hand size={17} aria-hidden /> Ik neem ze
          </button>
        </div>
      )}
    </article>
  )
}
