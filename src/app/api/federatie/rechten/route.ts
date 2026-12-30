import { zetBeheerder, zetClubRecht } from '@/lib/club-rechten-beheer'
import { federatieToegang, leesJson, relId } from '@/lib/federatie-api'
import { leesbareFout } from '@/lib/route-uitkomst'

// De federatie geeft rechten aan clubs (lib/club-rechten.ts):
//   POST { actie: 'recht', club: 3 | 'alle', recht: 'geld', aan: false }   → { ok }
//   POST { actie: 'beheerder', club: 3, user: 12, aan: true }              → { ok }
export async function POST(req: Request) {
  const t = await federatieToegang(req)
  if (t.fout) return t.fout
  const b = (await leesJson(req)) ?? {}
  const club = relId(b.club)
  const user = relId(b.user)
  try {
    const r =
      typeof b.aan !== 'boolean'
        ? null
        : b.actie === 'recht' && (b.club === 'alle' || club != null)
          ? await zetClubRecht(t.payload, b.club === 'alle' ? 'alle' : [club!], b.recht, b.aan)
          : b.actie === 'beheerder' && club != null && user != null
            ? await zetBeheerder(t.payload, t.user, user, club, b.aan)
            : null
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
