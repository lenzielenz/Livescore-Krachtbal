/**
 * Op een tegel past enkel de voornaam. Heten er twee in de ploeg hetzelfde, dan komt er zoveel van de familienaam bij als
 * nodig is om ze uit elkaar te houden: "Noor D." en "Noor V.", of "Noor De." en "Noor Du.".
 */
export function korteNamen(namen: string[]): string[] {
  const delen = namen.map((n) => {
    const [voor = '', ...rest] = n.trim().split(/\s+/)
    return { voor, achter: rest.join(' ') }
  })
  return delen.map((d, i) => {
    const zelfde = delen.filter((x, j) => j !== i && x.voor.toLowerCase() === d.voor.toLowerCase())
    if (!zelfde.length || !d.achter) return d.voor
    const letters = (x: string, n: number) => x.slice(0, n).toLowerCase()
    let n = 1
    while (n < Math.min(d.achter.length, 4) && zelfde.some((x) => letters(x.achter, n) === letters(d.achter, n))) n++
    return `${d.voor} ${d.achter.slice(0, n).trim()}${n < d.achter.length ? '.' : ''}`
  })
}
