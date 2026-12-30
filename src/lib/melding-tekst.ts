import { formatDateBE, formatTimeBE } from './datetime'

// Wedstrijden in een melding: per dag, met het uur vooraan. Zo lees je in één blik wanneer je waar moet zijn.
//   zaterdag 9 januari
//   17:00 KBC Male – D&W Koekelare
// Als platte tekst blijft dat leesbaar (push, mail); op het scherm maakt `leesMelding` er een lijstje van.

const DAG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }
const MAX = 10

export function wedstrijdRegels(lijst: { wat: string; datum: string | Date }[]): string {
  const op = [...lijst].sort((a, b) => new Date(a.datum).getTime() - new Date(b.datum).getTime())
  const uit: string[] = []
  let vorige = ''
  for (const w of op.slice(0, MAX)) {
    const dag = formatDateBE(w.datum, DAG)
    if (dag !== vorige) uit.push(dag)
    vorige = dag
    uit.push(`${formatTimeBE(w.datum)} ${w.wat}`)
  }
  if (op.length > MAX) uit.push(`en nog ${op.length - MAX}`)
  return uit.join('\n')
}

export type Regel = { soort: 'dag'; tekst: string } | { soort: 'wedstrijd'; uur: string; tekst: string } | { soort: 'zin'; tekst: string }

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
const DAGREGEL = /^(?:maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag) \d{1,2} \p{L}+$/u
const UURREGEL = /^(\d{1,2}:\d{2}) (.+)$/u
/** Zoals andere meldingen het schrijven: "Male – Koekelare, 9 januari 2027 om 17:00. Nog iets." */
const LOPEND = /^(.+ – .+?), (\d{1,2}) (\p{L}+) (\d{4})(?: om|,| at)? (\d{1,2}:\d{2})(?:\. ?(.*))?$/u

/** De tekst van een melding in stukken om te tonen. Wat we niet herkennen, blijft een gewone zin. */
export function leesMelding(tekst: string | null | undefined): Regel[] {
  const uit: Regel[] = []
  let dag = ''
  const zetDag = (d: string) => {
    if (d !== dag) uit.push({ soort: 'dag', tekst: d })
    dag = d
  }
  for (const ruw of String(tekst ?? '').split('\n')) {
    const r = ruw.trim()
    if (!r) continue
    if (DAGREGEL.test(r)) {
      zetDag(r)
      continue
    }
    const uur = dag ? UURREGEL.exec(r) : null
    if (uur) {
      uit.push({ soort: 'wedstrijd', uur: uur[1]!, tekst: uur[2]! })
      continue
    }
    const l = LOPEND.exec(r)
    const maand = l ? MAANDEN.indexOf(l[3]!.toLowerCase()) : -1
    if (l && maand >= 0) {
      zetDag(formatDateBE(new Date(Date.UTC(Number(l[4]), maand, Number(l[2]), 12)), DAG))
      uit.push({ soort: 'wedstrijd', uur: l[5]!, tekst: l[1]! })
      if (l[6]) uit.push({ soort: 'zin', tekst: l[6] })
      continue
    }
    uit.push({ soort: 'zin', tekst: r })
  }
  return uit
}
