/** Eén POST naar een eigen route; gooit een fout met een leesbare boodschap. */
export async function post<T = { ok: true }>(url: string, body: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) })
  } catch {
    throw new Error('Geen verbinding')
  }
  const d = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(d.error ?? 'Niet gelukt')
  return d
}
