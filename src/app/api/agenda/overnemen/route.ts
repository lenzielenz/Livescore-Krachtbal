import { instapOvernemen } from '@/lib/agenda-server'
import { federatieToegang } from '@/lib/federatie-api'
import { leesbareFout } from '@/lib/route-uitkomst'

// De instaptornooien van krachtbal.be in de agenda zetten: POST → { nieuw, samen }
export async function POST(req: Request) {
  const t = await federatieToegang(req)
  if (t.fout) return t.fout
  try {
    return Response.json({ ok: true, ...(await instapOvernemen(t.payload)) })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 502 })
  }
}
