// Wat klopt er niet in de planning, en waar? Eén botsing is één probleem met alle wedstrijden die erbij horen: speelt
// een ploeg twee keer in een weekend, dan is dat één botsing en niet twee.

export type BotsWedstrijd = { id: number; datum: string; weekend: string; afgelast: boolean; thuis: { id: number; naam: string; club: number; clubNaam: string }; uit: { id: number; naam: string; club: number; clubNaam: string } }
export type Botsing = { sleutel: string; weekend: string; titel: string; /** Zacht = liever niet, maar het kan. */ hard: boolean; wedstrijden: number[] }

/**
 * `terrein`: per `club|weekend` waarom het terrein niet vrij is. `vrij`: weekends zonder competitie.
 * Een afgelaste wedstrijd wordt dan niet gespeeld en botst dus met niets.
 */
export function botsingen(
  wedstrijden: BotsWedstrijd[],
  terrein: Map<string, { hard: boolean; reden: string | null }>,
  vrij: Map<string, { reden: string | null }>,
): Botsing[] {
  const uit = new Map<string, Botsing>()
  const perPloeg = new Map<string, { naam: string; weekend: string; ids: number[] }>()
  const van = new Map(wedstrijden.map((w) => [w.id, w]))
  const bij = (sleutel: string, b: Omit<Botsing, 'sleutel' | 'wedstrijden'>, id: number) => {
    const al = uit.get(sleutel)
    if (al) al.wedstrijden.push(id)
    else uit.set(sleutel, { sleutel, ...b, wedstrijden: [id] })
  }
  const op = [...wedstrijden].filter((w) => !w.afgelast).sort((a, b) => a.datum.localeCompare(b.datum) || a.id - b.id)
  for (const w of op) {
    for (const p of [w.thuis, w.uit]) {
      const k = `ploeg|${p.id}|${w.weekend}`
      const al = perPloeg.get(k)
      if (al) al.ids.push(w.id)
      else perPloeg.set(k, { naam: p.naam, weekend: w.weekend, ids: [w.id] })
    }
    const t = terrein.get(`${w.thuis.club}|${w.weekend}`)
    if (t) bij(`terrein|${w.thuis.club}|${w.weekend}`, { weekend: w.weekend, titel: `Terrein ${w.thuis.clubNaam} niet vrij${t.reden ? `: ${t.reden}` : ''}`, hard: t.hard }, w.id)
    const v = vrij.get(w.weekend)
    if (v) bij(`vrij|${w.weekend}`, { weekend: w.weekend, titel: `Geen competitie${v.reden ? `: ${v.reden}` : ''}`, hard: true }, w.id)
  }
  for (const [k, p] of perPloeg) {
    if (p.ids.length < 2) continue
    const [een, twee] = p.ids.map((id) => van.get(id)!)
    // Zelfde clubs op hetzelfde uur: dat is geen drukke dag, dat is een dubbel. Speelden beide ploegen dubbel, dan is het toch één botsing.
    const dubbel = p.ids.length === 2 && een!.datum === twee!.datum && een!.thuis.club === twee!.thuis.club && een!.uit.club === twee!.uit.club
    const sleutel = dubbel ? `dubbel|${p.ids.join('|')}` : k
    uit.set(sleutel, { sleutel, weekend: p.weekend, titel: dubbel ? `${een!.thuis.naam} – ${een!.uit.naam} staat er twee keer` : `${p.naam} speelt ${p.ids.length}×`, hard: true, wedstrijden: p.ids })
  }
  return [...uit.values()].sort((a, b) => Number(b.hard) - Number(a.hard) || a.weekend.localeCompare(b.weekend) || a.titel.localeCompare(b.titel))
}
