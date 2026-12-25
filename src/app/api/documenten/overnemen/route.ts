import { documentenOvernemen } from '@/lib/documenten-server'
import { federatieToegang, leesJson } from '@/lib/federatie-api'
import { leesbareFout } from '@/lib/route-uitkomst'

// Documenten van krachtbal.be overnemen, deel per deel: POST { deel: 'algemeen' | '2025-2026' } → { nieuw, samen }
export async function POST(req: Request) {
  const t = await federatieToegang(req)
  if (t.fout) return t.fout
  try {
    return Response.json({ ok: true, ...(await documentenOvernemen(t.payload, String((await leesJson(req))?.deel ?? ''))) })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 502 })
  }
}
