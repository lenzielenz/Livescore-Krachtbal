'use client'

import { ArrowRightLeft, Check, ChevronDown, ClipboardCheck, Navigation, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { useActie } from '@/components/use-actie'
import { dateStrBE, formatDateBE } from '@/lib/datetime'
import { post } from '@/lib/post'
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
/** Wat je krijgt voor deze wedstrijd. De kilometers staan erbij als we ze kennen. */
function Geld({ v }: { v: Verdienste }) {
  return (
    <span className="fl-geldje" title={v.km > 0 ? `Waarvan ${v.km} km` : undefined}>
      {v.geschat && v.km > 0 && '± '}
      {euro(v.bedrag)}
      {v.kmOnbekend && <small>+ km</small>}
    </span>
  )
}
const dagNaam = (dag: string) => {
  const t = formatDateBE(`${dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })
  return t[0]!.toUpperCase() + t.slice(1)
}

/** Mijn wedstrijden: één blok per dag, met onderaan de enige knop die telt. Tik een wedstrijd aan voor de rest. */
export function MijnFluiten({ lijst }: { lijst: FluitWedstrijd[] }) {
  const afwerken = lijst.filter((w) => w.status === 'finished')
  const live = lijst.filter((w) => w.status === 'live')
  const komend = lijst.filter((w) => w.status === 'scheduled')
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
      {perDag(komend).map(([dag, ws]) => (
        <Dag key={dag} dag={dag} ws={ws} />
      ))}
    </section>
  )
}

function Dag({ dag, ws }: { dag: string; ws: FluitWedstrijd[] }) {
  const router = useRouter()
  const [stuurt, setStuurt] = useState(false)
  const [ververst, start] = useTransition()
  const [venster, setVenster] = useState(false)
  const bezig = stuurt || ververst
  const open = ws.filter((w) => w.kanNog && !w.akkoord)
  const som = ws.reduce((n, w) => n + w.verdienste.bedrag, 0)

  /** Eén antwoord voor meer wedstrijden van die dag. Loopt er één mis, dan zegt het scherm daarna wat nog open staat. */
  const antwoord = async (wie: FluitWedstrijd[], action: 'akkoord' | 'release', klaar: string) => {
    setStuurt(true)
    try {
      for (const w of wie) await post(`/api/scheidsrechter/wedstrijd/${w.id}`, { action })
      toast('success', klaar)
      return true
    } catch (err) {
      toast('error', (err as Error).message)
      return false
    } finally {
      setStuurt(false)
      start(() => router.refresh())
    }
  }
  const bevestig = (wie: FluitWedstrijd[]) => void antwoord(wie, 'akkoord', wie.length > 1 ? `${wie.length} wedstrijden bevestigd` : 'Bevestigd')
  const knop = open.length > 1 ? (open.length === ws.length ? `Bevestig alle ${open.length}` : `Bevestig ${open.length} wedstrijden`) : ws.length > 1 ? `Bevestig ${open[0]?.uur}` : 'Bevestig'
  return (
    <section className="fl-dag" aria-label={dagNaam(dag)} aria-busy={bezig}>
      <h2>
        {dagNaam(dag)}
        {!open.length && (
          <em>
            <Check size={15} strokeWidth={3} aria-hidden /> Bevestigd
          </em>
        )}
        {ws.length > 1 && (
          <span>
            {ws.some((w) => w.verdienste.geschat && w.verdienste.km) && '± '}
            {euro(som)}
          </span>
        )}
      </h2>
      <ul>
        {ws.map((w) => (
          <Mijn key={w.id} w={w} bezig={bezig} gemengd={open.length > 0 && open.length < ws.length} vandaag={dag === dateStrBE()} onBevestig={open.length > 1 && open.includes(w) ? () => bevestig([w]) : undefined} onKanNiet={() => antwoord([w], 'release', 'Doorgegeven')} />
        ))}
      </ul>
      {open.length > 0 && (
        <div className="fl-voet">
          <button type="button" className="fl-ja" disabled={bezig} onClick={() => bevestig(open)}>
            <Check size={18} strokeWidth={2.5} aria-hidden /> {knop}
          </button>
          <button type="button" disabled={bezig} onClick={() => setVenster(true)}>
            Kan niet
          </button>
        </div>
      )}
      {venster && <KanNiet ws={open} bezig={bezig} onSluit={() => setVenster(false)} onKanNiet={(wie) => antwoord(wie, 'release', 'Doorgegeven')} />}
    </section>
  )
}

/** Welke kan je niet? Bij één wedstrijd is dat duidelijk; bij meer tik je ze aan. */
function KanNiet({ ws, bezig, onSluit, onKanNiet, onDoorgeven }: { ws: FluitWedstrijd[]; bezig: boolean; onSluit: () => void; onKanNiet: (wie: FluitWedstrijd[]) => Promise<boolean>; onDoorgeven?: () => void }) {
  const [gekozen, setGekozen] = useState<number[]>(ws.length === 1 ? [ws[0]!.id] : [])
  const wie = ws.filter((w) => gekozen.includes(w.id))
  return (
    <FedDialoog titel={ws.length > 1 ? 'Welke kan je niet?' : 'Kan je niet?'} onClose={onSluit}>
      {ws.length > 1 ? (
        <ul className="fl-kies">
          {ws.map((w) => (
            <li key={w.id}>
              <button type="button" aria-pressed={gekozen.includes(w.id)} disabled={bezig} onClick={() => setGekozen(gekozen.includes(w.id) ? gekozen.filter((x) => x !== w.id) : [...gekozen, w.id])}>
                <time>{w.uur}</time>
                <span>{w.wat}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="fl-uitleg">
          <b>
            {ws[0]!.uur} · {ws[0]!.wat}
          </b>
        </p>
      )}
      <p className="fl-uitleg">De verantwoordelijke zoekt dan iemand anders.</p>
      <div className="fl-keuze">
        <button type="button" className="fl-nee" disabled={bezig || !wie.length} onClick={() => void onKanNiet(wie).then((ok) => ok && onSluit())}>
          {wie.length > 1 ? `Ik kan deze ${wie.length} niet` : 'Ik kan niet'}
        </button>
        {onDoorgeven && (
          <button type="button" onClick={onDoorgeven}>
            <ArrowRightLeft size={18} aria-hidden /> Zelf doorgeven
          </button>
        )}
      </div>
    </FedDialoog>
  )
}

function Mijn({ w, bezig: dagBezig, gemengd, vandaag, onBevestig, onKanNiet }: { w: FluitWedstrijd; bezig: boolean; /** Die dag is niet alles bevestigd of open: dan zegt elke regel het zelf. */ gemengd: boolean; vandaag: boolean; onBevestig?: () => void; onKanNiet: () => Promise<boolean> }) {
  const [stuurt, doe] = useActie(`/api/scheidsrechter/wedstrijd/${w.id}`)
  const bezig = stuurt || dagBezig
  // Op de dag zelf heb je het blad en de route nodig.
  const [uit, setUit] = useState(vandaag)
  const [venster, setVenster] = useState<'kanniet' | 'doorgeven' | null>(null)
  const sluit = () => setVenster(null)
  const [zoek, setZoek] = useState('')
  const naar = w.naar.filter((n) => n.naam.toLowerCase().includes(zoek.trim().toLowerCase()))
  return (
    <li>
      <button type="button" className="fl-rij" aria-expanded={uit} onClick={() => setUit(!uit)}>
        <time>{w.uur}</time>
        <span className="fl-wat">
          <strong>{w.wat}</strong>
          <small>{[w.terrein, w.reeks].filter(Boolean).join(' · ')}</small>
          {gemengd && <em className={w.akkoord ? 'ok' : undefined}>{w.akkoord ? 'Bevestigd' : 'Te bevestigen'}</em>}
        </span>
        <Geld v={w.verdienste} />
        <ChevronDown size={18} aria-hidden />
      </button>
      {uit && (
        <div className="fl-meer">
          {onBevestig && (
            <button type="button" className="fl-ja" disabled={bezig} onClick={onBevestig}>
              <Check size={17} aria-hidden /> Bevestig enkel deze
            </button>
          )}
          {w.route && (
            <a href={w.route} target="_blank" rel="noreferrer">
              <Navigation size={17} aria-hidden /> Route
            </a>
          )}
          <Link href={`/scheidsrechter/${w.id}`}>
            <ClipboardCheck size={17} aria-hidden /> Blad
          </Link>
          {w.kanNog && (
            <>
              {w.naar.length > 0 && (
                <button type="button" disabled={bezig} onClick={() => setVenster('doorgeven')}>
                  <ArrowRightLeft size={17} aria-hidden /> Doorgeven
                </button>
              )}
              <button type="button" disabled={bezig} onClick={() => setVenster('kanniet')}>
                <X size={17} aria-hidden /> Kan niet
              </button>
            </>
          )}
        </div>
      )}
      {venster === 'kanniet' && <KanNiet ws={[w]} bezig={bezig} onSluit={sluit} onKanNiet={onKanNiet} onDoorgeven={w.naar.length > 0 ? () => setVenster('doorgeven') : undefined} />}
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
            {!naar.length && <li className="fl-uitleg">Niemand gevonden.</li>}
          </ul>
        </FedDialoog>
      )}
    </li>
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
          <ul>
            {ws.map((w) => (
              <Vrij key={w.id} w={w} />
            ))}
          </ul>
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
    <li className="fl-vrij">
      <time>{w.uur}</time>
      <span className="fl-wat">
        <strong>{w.wat}</strong>
        <small>{[w.terrein, w.reeks].filter(Boolean).join(' · ')}</small>
        {w.redenen.length > 0 && <em>{w.redenen.join(' · ')}</em>}
      </span>
      <Geld v={w.verdienste} />
      {kan && (
        <button type="button" className="fl-ja" disabled={bezig} onClick={() => void doe({ action: 'claim' }, 'Jij fluit deze wedstrijd')}>
          Ik neem ze
        </button>
      )}
    </li>
  )
}
