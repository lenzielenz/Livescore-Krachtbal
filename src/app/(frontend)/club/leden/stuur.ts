export async function stuur(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const vorm = body instanceof FormData
    const res = await fetch(url, { method: 'POST', credentials: 'include', ...(vorm ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> }
  } catch {
    return { ok: false, data: { error: 'Geen verbinding. Probeer opnieuw.' } }
  }
}
