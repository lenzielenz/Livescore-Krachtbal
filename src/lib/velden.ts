import { beoordeel, MIN_ZELFDE_TERREIN_MS, type Beschikbaarheid, type PlanScheidsrechter, type PlanWedstrijd } from './scheidsrechter-planning'

// De velden van een club, en welke wedstrijd op welk veld valt. Het aantal velden staat bij de club; de
// verdeling over de velden wordt berekend uit de aftrapuren en nergens bewaard.

export const MAX_VELDEN = 6
/** Altijd een geheel getal van 1 tot MAX_VELDEN. */
export const aantalVelden = (v: unknown): number => Math.min(MAX_VELDEN, Math.max(1, Math.floor(Number(v)) || 1))

export type OpVeld = { veld: number; /** Er is geen veld vrij op dat uur: te weinig velden. */ dubbel: boolean }

/**
 * Verdeel de wedstrijden van één terrein op één dag over de velden. Telkens het laagste veld dat vrij is:
 * zo komen er zo veel mogelijk wedstrijden na elkaar op hetzelfde veld.
 */
export function verdeelVelden(wedstrijden: Pick<PlanWedstrijd, 'matchId' | 'aftrap'>[], velden: number): Map<number, OpVeld> {
  const laatste: number[] = Array(aantalVelden(velden)).fill(-Infinity)
  const uit = new Map<number, OpVeld>()
  for (const w of [...wedstrijden].sort((a, b) => a.aftrap - b.aftrap || a.matchId - b.matchId)) {
    const vrij = laatste.findIndex((t) => w.aftrap - t >= MIN_ZELFDE_TERREIN_MS)
    const veld = vrij >= 0 ? vrij : laatste.indexOf(Math.min(...laatste))
    laatste[veld] = w.aftrap
    uit.set(w.matchId, { veld: veld + 1, dubbel: vrij < 0 })
  }
  return uit
}

export type Reeks = {
  /** De wedstrijden die deze persoon na elkaar kan nemen, in volgorde. */
  matchIds: number[]
  /** Hoeveel daarvan hij zelf als "kan" doorgaf. */
  kan: number
}

/**
 * De langste reeks na elkaar die iemand op dit veld nog kan nemen (hoogstens `max`), met minstens één open wedstrijd. Een wedstrijd die al
 * iemand anders heeft, breekt de reeks; die van hemzelf telt mee. `heeft`: al zijn wedstrijden.
 */
export function langsteReeks(veld: PlanWedstrijd[], r: PlanScheidsrechter, heeft: PlanWedstrijd[], b?: Beschikbaarheid, max = Infinity): Reeks {
  const hier = new Set(veld.map((w) => w.matchId))
  const elders = heeft.filter((w) => !hier.has(w.matchId))
  let beste: Reeks = { matchIds: [], kan: 0 }
  const vanHem = (w: PlanWedstrijd | undefined) => w?.scheidsrechter === r.id
  for (let i = 0; i < veld.length; i++) {
    // Niet midden in wat hij al heeft beginnen: dan zou hij er samen meer dan `max` na elkaar hebben.
    if (vanHem(veld[i - 1])) continue
    const reeks: PlanWedstrijd[] = []
    let kan = 0
    let kort = false
    for (let j = i; j < veld.length && reeks.length < max; j++) {
      const w = veld[j]
      if (w.scheidsrechter != null && w.scheidsrechter !== r.id) break
      const { stand } = beoordeel(w, r, [...elders, ...reeks], b)
      if (stand === 'nee') break
      if (stand === 'kan') kan += 1
      reeks.push(w)
    }
    // Sluit de reeks aan op een volgende die hij al heeft, dan worden het er te veel: laat een gat.
    while (reeks.length && (reeks.length >= max || kort) && vanHem(veld[i + reeks.length])) {
      kort = true
      if (beoordeel(reeks.at(-1)!, r, elders, b).stand === 'kan') kan -= 1
      reeks.pop()
    }
    // Een reeks die hij al helemaal heeft, levert niets op.
    if (!reeks.some((w) => w.scheidsrechter == null)) continue
    if (reeks.length > beste.matchIds.length || (reeks.length === beste.matchIds.length && kan > beste.kan)) beste = { matchIds: reeks.map((w) => w.matchId), kan }
  }
  return beste
}
