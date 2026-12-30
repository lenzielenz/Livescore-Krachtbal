import { authUser } from '@/lib/api-auth'
import { clubMet } from '@/lib/club-rechten'
import { leesJson, relId } from '@/lib/federatie-api'
import { bankInlezen, betalingBoeken, betalingSchrappen, herinnerLaat, instellingenBewaren, kwijtschelden, lidgeldMaken, type Fout } from '@/lib/lidgeld-server'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { huidigSeizoen } from '@/lib/uitlening'

// Het lidgeld van de eigen club (enkel clubstaf). POST { actie, … }:
//   instellingen {open, rekeninghouder, iban, tarieven, schijven, binnenDagen} · klaarzetten
//   betaald {id, bedrag, bron: 'cash'|'overschrijving'} · schrap {betalingId} · kwijt {id, kwijt}
//   bank {csv} · herinner
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  const club = clubMet(user, 'geld')
  if (!user || club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  const b = await leesJson(req)
  const id = relId(b?.id)
  const klaar = (r: object | Fout) => ('error' in r ? Response.json({ error: r.error }, { status: 'status' in r ? Number(r.status) : 400 }) : Response.json({ ok: true, ...r }))
  try {
    switch (b?.actie) {
      case 'instellingen':
        return klaar(await instellingenBewaren(payload, club, b))
      case 'klaarzetten':
        return klaar(await lidgeldMaken(payload, club))
      case 'betaald':
        if (id != null && (b.bron === 'cash' || b.bron === 'overschrijving')) return klaar(await betalingBoeken(payload, club, Number(user.id), { id, bedrag: Number(b.bedrag), bron: b.bron }))
        break
      case 'schrap': {
        const betalingId = relId(b.betalingId)
        if (betalingId != null) return klaar(await betalingSchrappen(payload, club, betalingId))
        break
      }
      case 'kwijt':
        if (id != null) return klaar(await kwijtschelden(payload, club, id, b.kwijt === true))
        break
      case 'bank':
        if (typeof b.csv === 'string' && b.csv.length < 5_000_000) return klaar(await bankInlezen(payload, club, Number(user.id), b.csv))
        break
      case 'herinner':
        return klaar({ verwittigd: await herinnerLaat(payload, club, (await huidigSeizoen(payload)).label) })
    }
    return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
