// Open taken van club of federatie, als teller naast de menu-items: in de zijbalk van Mijn Krachtbal
// (components/fed-shell) en in het Meer-menu (components/IngelogdMenu.tsx). Hoogstens om de 30 s opvragen,
// samen voor allebei: de tellers zijn een wegwijzer, geen live bord.

export type Taak = { sleutel: string; href: string; aantal: number; dringend: 'rood' | 'oranje' | 'groen' }
export type TakenStand = { taken: Taak[]; totaal: number; aanvragen?: { nieuw: number; bezig: number; wacht: number; open: number } | null }

const KEY = 'kb-platform-taken'
const VERS_MS = 30_000

/** Wat we al weten, en of dat nog vers is. */
export function bewaardeTaken(urls: string[]): { stand: TakenStand; vers: boolean } | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { s: TakenStand; t: number; van: string } | null
    return c && c.van === urls.join('|') ? { stand: c.s, vers: Date.now() - c.t < VERS_MS } : null
  } catch {
    return null
  }
}

/** Opvragen en bewaren. Null als geen enkele bron antwoordt. */
export async function haalTaken(urls: string[]): Promise<TakenStand | null> {
  const alle = await Promise.all(
    urls.map((u) =>
      fetch(u, { credentials: 'include' })
        .then((r) => (r.ok ? (r.json() as Promise<TakenStand>) : null))
        .catch(() => null),
    ),
  )
  const goed = alle.filter((x): x is TakenStand => x != null)
  if (!goed.length) return null
  const s: TakenStand = {
    taken: goed.flatMap((x) => x.taken),
    totaal: goed.reduce((n, x) => n + x.totaal, 0),
    aanvragen: goed.find((x) => x.aanvragen)?.aanvragen ?? null,
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ s, t: Date.now(), van: urls.join('|') }))
  } catch {
    // geen opslag: volgende keer gewoon opnieuw vragen
  }
  return s
}
