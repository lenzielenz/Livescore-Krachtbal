// De supporters bij een wedstrijd: berichten en foto's samen in één stroom, het nieuwste bovenaan. Puur, geen React.

export type Bericht = {
  id: number
  userId?: number
  name: string
  text: string
  at: number
  photoUrl?: string | null
  editedAt?: number
  replyTo?: number | null
  likes?: number
  likedBy?: number[]
}
export type Beeld = { id: number; url: string; authorName: string; at: number; kind?: 'photo' | 'video'; mijn?: boolean }

export type Draad = { soort: 'bericht'; sleutel: string; laatst: number; bericht: Bericht; antwoorden: Bericht[] }
export type Moment = { soort: 'beeld'; sleutel: string; laatst: number; beeld: Beeld }

/** Eén tik en het staat er: wie langs het veld staat, heeft geen twee handen om te typen. */
export const AANMOEDIGING = {
  tijdens: ['Komaan!', 'Goed zo!', 'Wat een worp!', 'Verdedigen!'],
  na: ['Proficiat!', 'Knap gespeeld!', 'Bedankt voor de match!'],
} as const

/** Antwoorden hangen onder hun bericht; een draad met een vers antwoord komt weer bovenaan. */
export function draden(berichten: Bericht[]): Draad[] {
  const boven = new Map<number, Draad>()
  const ids = new Set(berichten.map((b) => b.id))
  for (const b of berichten) if (b.replyTo == null || !ids.has(b.replyTo)) boven.set(b.id, { soort: 'bericht', sleutel: `b${b.id}`, laatst: b.at, bericht: b, antwoorden: [] })
  for (const b of berichten) {
    const d = b.replyTo != null ? boven.get(b.replyTo) : undefined
    if (!d || d.bericht.id === b.id) continue
    d.antwoorden.push(b)
    d.laatst = Math.max(d.laatst, b.at)
  }
  for (const d of boven.values()) d.antwoorden.sort((a, b) => a.at - b.at || a.id - b.id)
  return [...boven.values()].sort((a, b) => b.laatst - a.laatst || b.bericht.id - a.bericht.id)
}

export function stroom(berichten: Bericht[], beelden: Beeld[]): (Draad | Moment)[] {
  const m: Moment[] = beelden.map((b) => ({ soort: 'beeld', sleutel: `f${b.id}`, laatst: b.at, beeld: b }))
  return [...draden(berichten), ...m].sort((a, b) => b.laatst - a.laatst)
}

/** "nu", "4 min", en na een uur het uur zelf (dat geeft `uur` terug, in Belgische tijd). */
export function hoeLang(at: number, nu: number | null, uur: (at: number) => string): string {
  if (nu == null) return uur(at)
  const min = Math.floor((nu - at) / 60_000)
  return min < 1 ? 'nu' : min < 60 ? `${min} min` : uur(at)
}

export const meervoud = (n: number, een: string, meer: string): string => `${n} ${n === 1 ? een : meer}`

/** Wat staat er al? Voor de titel van het blok en voor wie nog niet ingelogd is; nullen vallen weg. */
export function telling(reacties: number, berichten: number, beelden: number): string {
  return [reacties && meervoud(reacties, 'reactie', 'reacties'), berichten && meervoud(berichten, 'bericht', 'berichten'), beelden && meervoud(beelden, 'foto', "foto's")].filter(Boolean).join(' · ')
}
