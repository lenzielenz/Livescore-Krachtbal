import type { Komt } from './wie-komt'

/** Eén antwoord versturen; `sleutel` = "wedstrijd|speler" (komtSleutel). */
export async function stuurKomt(sleutel: string, antwoord: Komt | null): Promise<void> {
  const [matchId, playerId] = sleutel.split('|').map(Number)
  const res = await fetch('/api/wie-komt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ matchId, playerId, antwoord }),
  })
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Niet bewaard')
}
