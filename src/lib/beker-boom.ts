// De bekerboom AFLEIDEN: wie staat waar, wie is door, wie speelt tegen wie in de volgende ronde.
//
// Niets hiervan wordt opgeslagen (zelfde principe als de worp-events, zie CLAUDE.md). De bronnen:
//   1. de vaste loting: welke ploeg in welk 1/16-vak staat (data/beker-boom/*.json, gelezen uit de
//      boom-PDF's van de federatie — lib/beker-boom-pdf.ts);
//   2. de echte bekerwedstrijden in livescore (reeks 'beker'): hun uitslag bepaalt de winnaar.
// Een winnaar schuift zo vanzelf door: vak k van ronde r+1 = winnaars van vakken 2k-1 en 2k.
//
// Weten we een winnaar (nog) niet, dan kan een LATERE ronde het verraden: staat er in de 1/8e
// finale al een wedstrijd met KBC Heist, dan won Heist zijn 1/16e — ook als die uitslag bij ons
// ontbreekt. Daarom koppelen we een vak aan een echte wedstrijd zodra die past bij één van de
// mogelijke ploegen aan elke kant, en zetten we die ploegen dan terug door de boom vast.

import { rondeNaam } from './beker'
import type { BoomDef, BoomPloeg } from './beker-boom-pdf'
import { dedupeKey } from './dedupe'

export interface Deelnemer {
  /** Stabiele sleutel: "t<teamId>" als we de ploeg kennen, anders de genormaliseerde naam. */
  key: string
  naam: string
  /** Reekscode van de federatie ("2NH", "REGD", "U12") — bepaalt de voorgift. */
  code: string | null
  teamId: number | null
}

export interface EchteBekerMatch {
  id: number
  ronde: string
  thuisId: number
  uitId: number
  status: string
  score: { thuis: number; uit: number } | null
  /** ISO-tijdstip van de aftrap. */
  datum: string | null
  /**
   * De uitslag is in livescore zelf aangetekend (worp per worp): daar zit de voorgift NIET in, dus
   * tellen we ze erbij. Een uitslag die de federatie publiceerde, nemen we zoals ze is.
   */
  zonderVoorgift: boolean
}

export type VakStatus = 'leeg' | 'vrij' | 'wacht' | 'te_spelen' | 'live' | 'gespeeld'

export interface VakUit {
  ronde: string
  plaats: number
  thuis: Deelnemer | null
  uit: Deelnemer | null
  /** Mogelijke ploegen zolang een kant nog niet vaststaat ("winnaar van … of …"). */
  kandidaten: { thuis: string[]; uit: string[] }
  /** Zelfde, als sleutels (Deelnemer.key) — om de mogelijke weg van een ploeg te tonen. */
  kandidaatKeys: { thuis: string[]; uit: string[] }
  voorgift: { thuis: number; uit: number }
  status: VakStatus
  /** Score zoals op het bord, zonder voorgift. */
  score: { thuis: number; uit: number } | null
  winnaar: 'thuis' | 'uit' | null
  /** ISO-tijdstip (echte wedstrijd) of YYYY-MM-DD (enkel datum uit de boom). */
  datum: string | null
  uur: string | null
  terrein: string | null
  matchId: number | null
}

export interface BoomUit {
  rondes: { ronde: string; label: string; vakken: VakUit[] }[]
  kampioen: Deelnemer | null
}

// Rang voor de voorgift (lager = hogere reeks): 3 punten per reeksverschil, max 6 — zelfde regel
// als voorgiftPunten() in reeksen.ts, maar op de codes zoals de federatie ze schrijft.
const RANG: Record<string, number> = { '1NH': 1, '1NHB': 1, '1ND': 1, '2NH': 2, '2NHB': 2, LH: 3, LD: 3, REGH: 4, REGD: 4, RRL: 4 }

export function voorgiftUitCodes(thuis: string | null, uit: string | null): { thuis: number; uit: number } {
  const a = thuis ? RANG[thuis] : undefined
  const b = uit ? RANG[uit] : undefined
  if (a == null || b == null || a === b) return { thuis: 0, uit: 0 }
  const punten = Math.min(6, Math.abs(a - b) * 3)
  // De lagere reeks (hoger rangnummer) krijgt de voorgift.
  return a > b ? { thuis: punten, uit: 0 } : { thuis: 0, uit: punten }
}

type Kant = { d: Deelnemer | null; kand: Deelnemer[]; leeg: boolean }
type Vak = {
  ronde: string
  plaats: number
  kanten: [Kant, Kant]
  winnaar: 0 | 1 | null
  echte: EchteBekerMatch | null
  /** De echte wedstrijd heeft thuis/uit omgekeerd t.o.v. de boom. */
  omgekeerd: boolean
  datum: string | null
  uur: string | null
  terrein: string | null
}

export function leidBoomAf(def: BoomDef, echte: EchteBekerMatch[], zoekPloeg: (p: BoomPloeg) => number | null): BoomUit {
  const deelnemer = (p: BoomPloeg): Deelnemer => {
    const teamId = zoekPloeg(p)
    return { key: teamId != null ? `t${teamId}` : `n:${dedupeKey(p.naam)}|${p.code ?? ''}`, naam: p.naam, code: p.code, teamId }
  }
  const gebruikt = new Set<number>()
  const rondes: Vak[][] = []

  const kantVan = (vak: Vak, key: string): 0 | 1 | null =>
    vak.kanten[0].kand.some((d) => d.key === key) ? 0 : vak.kanten[1].kand.some((d) => d.key === key) ? 1 : null

  // Zet een ploeg vast op een kant, en daarmee ook als winnaar van het vak eronder — recursief.
  const vastzetten = (r: number, i: number, kant: 0 | 1, key: string) => {
    const vak = rondes[r][i]
    const k = vak.kanten[kant]
    const d = k.kand.find((x) => x.key === key)
    if (!d) return
    k.d = d
    k.kand = [d]
    if (r === 0) return
    const kind = rondes[r - 1][i * 2 + kant]
    const kk = kantVan(kind, key)
    if (kk == null) return
    kind.winnaar = kk
    vastzetten(r - 1, i * 2 + kant, kk, key)
  }

  def.rondes.forEach((rondeDef, r) => {
    const vakken: Vak[] = rondeDef.vakken.map((vd, i) => {
      let kanten: [Kant, Kant]
      if (r === 0) {
        const kant = (p: BoomPloeg | null): Kant => {
          const d = p ? deelnemer(p) : null
          return { d, kand: d ? [d] : [], leeg: !d }
        }
        kanten = [kant(vd.thuis), kant(vd.uit)]
      } else {
        const uitKind = (kind: Vak | undefined): Kant => {
          if (!kind) return { d: null, kand: [], leeg: true }
          if (kind.kanten[0].leeg && kind.kanten[1].leeg) return { d: null, kand: [], leeg: true }
          if (kind.winnaar != null && kind.kanten[kind.winnaar].d) {
            const w = kind.kanten[kind.winnaar].d!
            return { d: w, kand: [w], leeg: false }
          }
          return { d: null, kand: [...kind.kanten[0].kand, ...kind.kanten[1].kand], leeg: false }
        }
        kanten = [uitKind(rondes[r - 1][i * 2]), uitKind(rondes[r - 1][i * 2 + 1])]
      }
      return { ronde: rondeDef.ronde, plaats: vd.plaats, kanten, winnaar: null, echte: null, omgekeerd: false, datum: vd.datum, uur: vd.uur, terrein: vd.terrein }
    })
    rondes.push(vakken)

    vakken.forEach((vak, i) => {
      // De boom van de federatie kan in een latere ronde al een ploeg invullen (de PDF wordt na
      // elke speeldag bijgewerkt): dat verraadt wie doorging.
      if (r > 0) {
        const vd = rondeDef.vakken[i]
        ;([vd.thuis, vd.uit] as const).forEach((p, kant) => {
          if (!p || vak.kanten[kant].d) return
          const d = deelnemer(p)
          if (vak.kanten[kant].kand.some((x) => x.key === d.key)) vastzetten(r, i, kant as 0 | 1, d.key)
        })
      }

      // Koppelen aan een echte wedstrijd in dezelfde ronde, met aan elke kant een mogelijke ploeg.
      const ids = (k: Kant) => new Set(k.kand.map((d) => d.teamId).filter((x): x is number => x != null))
      const links = ids(vak.kanten[0])
      const rechts = ids(vak.kanten[1])
      const m = echte.find(
        (e) =>
          !gebruikt.has(e.id) &&
          e.ronde === vak.ronde &&
          ((links.has(e.thuisId) && rechts.has(e.uitId)) || (links.has(e.uitId) && rechts.has(e.thuisId))),
      )
      if (m) {
        gebruikt.add(m.id)
        vak.echte = m
        vak.omgekeerd = links.has(m.uitId) && rechts.has(m.thuisId) && !(links.has(m.thuisId) && rechts.has(m.uitId))
        const [l, rr] = vak.omgekeerd ? [m.uitId, m.thuisId] : [m.thuisId, m.uitId]
        vastzetten(r, i, 0, `t${l}`)
        vastzetten(r, i, 1, `t${rr}`)
      }

      // Winnaar van dit vak.
      const [a, b] = vak.kanten
      if (a.leeg && b.leeg) return
      if (a.leeg || b.leeg) {
        const vol = a.leeg ? 1 : 0
        if (vak.kanten[vol].d) vak.winnaar = vol
        return
      }
      if (vak.echte?.status === 'finished' && vak.echte.score && a.d && b.d) {
        const s = vak.omgekeerd ? { thuis: vak.echte.score.uit, uit: vak.echte.score.thuis } : vak.echte.score
        const vg = vak.echte.zonderVoorgift ? voorgiftUitCodes(a.d.code, b.d.code) : { thuis: 0, uit: 0 }
        const t = s.thuis + vg.thuis
        const u = s.uit + vg.uit
        if (t !== u) vak.winnaar = t > u ? 0 : 1
      }
    })
  })

  const uit: BoomUit['rondes'] = rondes.map((vakken) => ({
    ronde: vakken[0]?.ronde ?? '',
    label: rondeNaam(vakken[0]?.ronde),
    vakken: vakken.map((v): VakUit => {
      const [a, b] = v.kanten
      const e = v.echte
      const score = e?.score ? (v.omgekeerd ? { thuis: e.score.uit, uit: e.score.thuis } : e.score) : null
      let status: VakStatus
      if (a.leeg && b.leeg) status = 'leeg'
      else if (a.leeg || b.leeg) status = 'vrij'
      else if (e?.status === 'live') status = 'live'
      else if (e?.status === 'finished' || v.winnaar != null) status = 'gespeeld'
      else if (a.d && b.d) status = 'te_spelen'
      else status = 'wacht'
      return {
        ronde: v.ronde,
        plaats: v.plaats,
        thuis: a.d,
        uit: b.d,
        kandidaten: { thuis: a.d ? [] : a.kand.map((d) => d.naam), uit: b.d ? [] : b.kand.map((d) => d.naam) },
        kandidaatKeys: { thuis: a.d ? [] : a.kand.map((d) => d.key), uit: b.d ? [] : b.kand.map((d) => d.key) },
        voorgift: a.d && b.d ? voorgiftUitCodes(a.d.code, b.d.code) : { thuis: 0, uit: 0 },
        status,
        score: e?.status === 'live' || e?.status === 'finished' ? score : null,
        winnaar: v.winnaar === 0 ? 'thuis' : v.winnaar === 1 ? 'uit' : null,
        datum: e?.datum ?? v.datum,
        uur: e ? null : v.uur,
        terrein: v.terrein,
        matchId: e?.id ?? null,
      }
    }),
  }))

  const finale = rondes[rondes.length - 1]?.[0]
  const kampioen = finale && finale.winnaar != null ? finale.kanten[finale.winnaar].d : null
  return { rondes: uit, kampioen }
}
