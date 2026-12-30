import { blokVan, dagSleutel, type Antwoord, type DagAntwoord } from './sr-beschikbaarheid'

// Scheidsrechters toewijzen over een reeks speeldagen. Pure logica: wie kan welke wedstrijd fluiten en
// waarom (niet), conflicten opsporen, en de lege plaatsen eerlijk vullen. De verantwoordelijke ziet het
// voorstel eerst; niets wordt bewaard zonder klik, en een waarschuwing houdt nooit iets tegen.

export type PlanWedstrijd = {
  matchId: number
  /** Brusselse datum (YYYY-MM-DD) van de wedstrijd. */
  dag: string
  /** Aftrap in ms sinds epoch. */
  aftrap: number
  /** Clubs die spelen, thuisclub eerst (daar wordt gespeeld): een scheidsrechter fluit niet bij zijn eigen club. */
  clubs: (number | null)[]
  reeks?: string
  scheidsrechter: number | null
  /** Zelfde sleutel = zelfde dag, terrein en veld (lib/velden.ts). */
  baan?: string
}

export const VERVOER = ['auto', 'fiets', 'tevoet', 'openbaar', 'meerijden'] as const
export type Vervoer = (typeof VERVOER)[number]

/** De afspraken met één scheidsrechter: door hemzelf ingevuld, of door de verantwoordelijke (collection sr-profielen). */
export type SrProfiel = {
  vervoer: Vervoer | null
  plaats: string
  lat: number | null
  lng: number | null
  /** Fluit enkel op de terreinen in `terreinen` (bv. omdat hij met de fiets komt). */
  beperkt: boolean
  terreinen: number[]
  /** Of: alles tot zoveel km van zijn vertrekplaats. `terreinen` zijn dan de clubs daarbinnen (laadProfielen). */
  maxKm: number | null
  /** Fluit geen wedstrijden waarin deze clubs spelen, thuis of uit. */
  nietClubs: number[]
  /** Fluit enkel deze reeksen; leeg = alle. */
  reeksen: string[]
  maxPerDag: number | null
  notitie: string
  /** Wanneer hij het zelf laatst invulde; null = enkel door de verantwoordelijke. */
  zelfOp: string | null
}

export const LEEG_PROFIEL: SrProfiel = {
  vervoer: null,
  plaats: '',
  lat: null,
  lng: null,
  beperkt: false,
  terreinen: [],
  maxKm: null,
  nietClubs: [],
  reeksen: [],
  maxPerDag: null,
  notitie: '',
  zelfOp: null,
}

export type PlanScheidsrechter = {
  id: number
  naam: string
  club?: number | null
  profiel?: SrProfiel | null
  /** Mag nu niet fluiten: nog geen examen, inactief of geen vergunning (lib/sr-loopbaan.ts). */
  beletsel?: string | null
  /** Stagiair: mag fluiten, zijn begeleider beoordeelt mee. */
  stage?: boolean
}

/** Wat iedereen doorgaf, per `dagSleutel(official, dag)`. */
export type Beschikbaarheid = Record<string, DagAntwoord | undefined>

/** Twee wedstrijden overlappen als ze minder dan dit na elkaar beginnen (wedstrijd + verplaatsing). */
export const MIN_TUSSENTIJD_MS = 3 * 60 * 60 * 1000
/** Op hetzelfde terrein valt de verplaatsing weg: twee wedstrijden na elkaar fluiten kan daar wel. */
export const MIN_ZELFDE_TERREIN_MS = 75 * 60 * 1000

export function teKort(a: PlanWedstrijd, b: PlanWedstrijd): boolean {
  const zelfdeTerrein = a.clubs[0] != null && a.clubs[0] === b.clubs[0]
  return Math.abs(a.aftrap - b.aftrap) < (zelfdeTerrein ? MIN_ZELFDE_TERREIN_MS : MIN_TUSSENTIJD_MS)
}

export function antwoordVoor(b: Beschikbaarheid | undefined, officialId: number, w: PlanWedstrijd): Antwoord | null {
  return b?.[dagSleutel(officialId, w.dag)]?.[blokVan(w.aftrap)] ?? null
}

export type Beoordeling = {
  /** kan = gaf door dat het past; onbekend = nog niets ingevuld; nee = er is een reden om het niet te doen. */
  stand: 'kan' | 'onbekend' | 'nee'
  redenen: string[]
}

/** Redenen die enkel van de persoon en de wedstrijd afhangen (dus niet van wat hij die dag nog fluit). */
function vasteRedenen(w: PlanWedstrijd, r: PlanScheidsrechter, b?: Beschikbaarheid): string[] {
  const uit: string[] = []
  const p = r.profiel
  if (r.beletsel) uit.push(r.beletsel)
  if (antwoordVoor(b, r.id, w) === 'nee') uit.push('kan niet')
  if (r.club != null && w.clubs.includes(r.club)) uit.push('eigen club')
  if (p) {
    if (p.nietClubs.some((c) => w.clubs.includes(c))) uit.push('niet bij deze club')
    if (p.beperkt && (w.clubs[0] == null || !p.terreinen.includes(w.clubs[0]))) {
      uit.push(p.maxKm != null ? `verder dan ${p.maxKm} km` : p.vervoer === 'fiets' ? 'te ver met de fiets' : 'niet op dit terrein')
    }
    if (p.reeksen.length > 0 && w.reeks && !p.reeksen.includes(w.reeks)) uit.push('niet deze reeks')
  }
  return uit
}

/** `andere`: de wedstrijden die deze scheidsrechter al heeft (deze wedstrijd zelf telt niet mee). */
export function beoordeel(w: PlanWedstrijd, r: PlanScheidsrechter, andere: PlanWedstrijd[], b?: Beschikbaarheid): Beoordeling {
  const redenen = vasteRedenen(w, r, b)
  const rest = andere.filter((x) => x.matchId !== w.matchId)
  if (rest.some((x) => teKort(x, w))) redenen.push('te kort op elkaar')
  const max = r.profiel?.maxPerDag
  if (max != null && rest.filter((x) => x.dag === w.dag).length >= max) redenen.push(`max. ${max} per dag`)
  if (redenen.length) return { stand: 'nee', redenen }
  return { stand: antwoordVoor(b, r.id, w) === 'ja' ? 'kan' : 'onbekend', redenen }
}

export type Conflict = { matchId: number; reden: string }

const perScheidsrechter = (wedstrijden: PlanWedstrijd[]) => {
  const m = new Map<number, PlanWedstrijd[]>()
  for (const w of wedstrijden) {
    if (w.scheidsrechter == null) continue
    const l = m.get(w.scheidsrechter)
    if (l) l.push(w)
    else m.set(w.scheidsrechter, [w])
  }
  return m
}

/** Wat klopt er niet aan de huidige toewijzing? (kan niet, dubbel geboekt, eigen club, afspraak geschonden) */
export function conflicten(wedstrijden: PlanWedstrijd[], refs: PlanScheidsrechter[], b?: Beschikbaarheid): Conflict[] {
  const refVan = new Map(refs.map((r) => [r.id, r]))
  const uit: Conflict[] = []
  for (const [id, lijst] of perScheidsrechter(wedstrijden)) {
    const r = refVan.get(id)
    for (const w of lijst) {
      if (r) for (const reden of beoordeel(w, r, lijst, b).redenen) uit.push({ matchId: w.matchId, reden })
      else if (lijst.some((x) => x !== w && teKort(x, w))) uit.push({ matchId: w.matchId, reden: 'te kort op elkaar' })
    }
  }
  return uit
}

export type VulOpties = {
  beschikbaar?: Beschikbaarheid
  /** Enkel wie 'ja' antwoordde inplannen. Uit: ook wie nog niets invulde, maar pas als niemand 'ja' zei. */
  enkelWieKan?: boolean
  /** Enkel deze wedstrijden vullen; de andere tellen wel mee voor de belasting en de tussentijd. */
  enkel?: Set<number>
  /** Laat iemand bij voorkeur tot zoveel wedstrijden na elkaar op hetzelfde veld blijven. */
  naElkaar?: number
}

/**
 * Vul de wedstrijden zonder scheidsrechter. Telkens eerst de wedstrijd met de minste kandidaten — anders
 * is de enige die daar met de fiets raakt al elders ingepland. Bij gelijke keuze: wie zelf 'kan'
 * doorgaf, dan wie al op dat veld staat (tot `naElkaar`), dan wie het minst fluit, dan wie maar op een paar terreinen kan. Bestaande toewijzingen
 * blijven staan. Wie niet te vullen is, blijft leeg (de verantwoordelijke ziet dat).
 */
export function vulAutomatisch(wedstrijden: PlanWedstrijd[], refs: PlanScheidsrechter[], opties: VulOpties = {}): PlanWedstrijd[] {
  const { beschikbaar, enkelWieKan = false, enkel, naElkaar } = opties
  const bezig = perScheidsrechter(wedstrijden)
  const gekozen = new Map<number, number>()
  const banen = new Map<string, PlanWedstrijd[]>()
  for (const w of wedstrijden) if (w.baan) banen.set(w.baan, [...(banen.get(w.baan) ?? []), w])
  for (const l of banen.values()) l.sort((a, b) => a.aftrap - b.aftrap || a.matchId - b.matchId)
  /** 1 = sluit aan op zijn vorige of volgende op dit veld, −1 = dan worden het er te veel na elkaar. */
  const sluitAan = (w: PlanWedstrijd, r: PlanScheidsrechter): number => {
    const l = naElkaar && w.baan ? banen.get(w.baan)! : null
    if (!l) return 0
    const heeft = (x: PlanWedstrijd | undefined) => x != null && (gekozen.get(x.matchId) ?? x.scheidsrechter) === r.id
    const i = l.findIndex((x) => x.matchId === w.matchId)
    let n = 0
    for (let j = i - 1; heeft(l[j]); j--) n += 1
    for (let j = i + 1; heeft(l[j]); j++) n += 1
    return n === 0 ? 0 : n < naElkaar! ? 1 : -1
  }
  const open = wedstrijden
    .filter((w) => w.scheidsrechter == null && (!enkel || enkel.has(w.matchId)))
    .sort((a, b) => a.aftrap - b.aftrap || a.matchId - b.matchId)
    .map((w) => ({ w, refs: refs.filter((r) => vasteRedenen(w, r, beschikbaar).length === 0) }))

  while (open.length) {
    let beste = -1
    let kandidaten: { r: PlanScheidsrechter; kan: boolean }[] = []
    for (let i = 0; i < open.length; i++) {
      const lijst = open[i].refs
        .map((r) => ({ r, stand: beoordeel(open[i].w, r, bezig.get(r.id) ?? [], beschikbaar).stand }))
        .filter((k) => k.stand === 'kan' || (!enkelWieKan && k.stand === 'onbekend'))
        .map((k) => ({ r: k.r, kan: k.stand === 'kan' }))
      if (beste < 0 || lijst.length < kandidaten.length) {
        beste = i
        kandidaten = lijst
      }
    }
    const [{ w }] = open.splice(beste, 1)
    const last = (r: PlanScheidsrechter) => bezig.get(r.id)?.length ?? 0
    const keuze = kandidaten.sort(
      (a, b) =>
        Number(b.kan) - Number(a.kan) ||
        sluitAan(w, b.r) - sluitAan(w, a.r) ||
        last(a.r) - last(b.r) ||
        Number(b.r.profiel?.beperkt ?? false) - Number(a.r.profiel?.beperkt ?? false) ||
        a.r.naam.localeCompare(b.r.naam),
    )[0]
    if (!keuze) continue
    gekozen.set(w.matchId, keuze.r.id)
    bezig.set(keuze.r.id, [...(bezig.get(keuze.r.id) ?? []), { ...w, scheidsrechter: keuze.r.id }])
  }
  return wedstrijden.map((w) => (gekozen.has(w.matchId) ? { ...w, scheidsrechter: gekozen.get(w.matchId)! } : w))
}
