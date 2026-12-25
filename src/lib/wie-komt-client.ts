import type { Komt } from './wie-komt'

/** Eén antwoord versturen; `sleutel` = "wedstrijd|speler" (komtSleutel), of "uren|datum|speler" voor een training. */
export async function stuurKomt(sleutel: string, antwoord: Komt | null): Promise<void> {
  const d = sleutel.split('|')
  const wat = d.length === 3 ? { urenId: Number(d[0]), datum: d[1], playerId: Number(d[2]) } : { matchId: Number(d[0]), playerId: Number(d[1]) }
  const res = await fetch('/api/wie-komt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ...wat, antwoord }),
  })
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Niet bewaard')
}
