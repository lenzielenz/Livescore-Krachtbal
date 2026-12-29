import { dateStrBE } from '@/lib/datetime'
import { federatieToegang } from '@/lib/federatie-api'
import { maakExport } from '@/lib/federatie-export'
import { federatieAccounts, meld } from '@/lib/meldingen'
import { rateLimit } from '@/lib/sse-hub'

/** Alles van de federatie als zip (lib/federatie-export.ts). De andere beheerders zien wie dat deed. */
export async function POST(req: Request) {
  const t = await federatieToegang(req)
  if (t.fout) return t.fout
  if (!rateLimit(`export:${t.user.id}`, 2, 60_000)) return Response.json({ error: 'Even wachten, je download loopt nog.' }, { status: 429 })
  const zip = await maakExport(t.payload)
  const wie = String((t.user as { name?: unknown }).name ?? '') || String((t.user as { email?: unknown }).email ?? '')
  await meld(t.payload, (await federatieAccounts(t.payload)).filter((x) => x !== Number(t.user.id)), { titel: `⬇️ ${wie} downloadde alle gegevens`, tekst: 'Was dat niet de bedoeling? Neem contact op.', url: '/beheer/export' }).catch(() => 0)
  return new Response(zip as unknown as BodyInit, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="krachtbal-${dateStrBE()}.zip"`, 'Cache-Control': 'no-store' } })
}
