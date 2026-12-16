import { lijstTesters, maakTester, TesterFout, verwijderTester } from '@/lib/demoruimte/testers'
import {
  beheerCodeKlopt,
  cookieRegel,
  cookieUitVerzoek,
  demoToegang,
  TOEGANG_COOKIE,
} from '@/lib/demoruimte/toegang'
import { getPayloadClient } from '@/lib/payload-client'

// Eigen testaccounts in de proefomgeving (lib/demoruimte/testers.ts). Enkel in de demo-omgeving en met de
// toegangscode: GET = wie test er mee, POST = eigen account maken (en meteen inloggen), DELETE = een account
// weghalen (enkel met de beheercode, als die gezet is).

const geenToegang = () =>
  Response.json({ error: 'Geen toegang tot de demoruimte.' }, { status: 404 })

export async function GET(req: Request) {
  if (!demoToegang(cookieUitVerzoek(req, TOEGANG_COOKIE))) return geenToegang()
  return Response.json({ testers: await lijstTesters(await getPayloadClient()) })
}

export async function POST(req: Request) {
  if (!demoToegang(cookieUitVerzoek(req, TOEGANG_COOKIE))) return geenToegang()
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return Response.json({ error: 'Onverwachte invoer.' }, { status: 400 })
  const payload = await getPayloadClient()
  try {
    const { email, start } = await maakTester(payload, {
      naam: body.naam,
      loginnaam: body.loginnaam,
      wachtwoord: body.wachtwoord,
      rol: body.rol,
      club: body.club,
      nieuweClub:
        body.nieuweClub && typeof body.nieuweClub === 'object'
          ? (body.nieuweClub as { naam?: unknown; plaats?: unknown })
          : null,
      ploeg: body.ploeg,
    })
    const r = await payload.login({
      collection: 'users',
      data: { email, password: String(body.wachtwoord) },
    })
    const res = Response.json({ ok: true, login: email, start })
    res.headers.append('Set-Cookie', cookieRegel('payload-token', String(r.token), 7 * 86_400))
    return res
  } catch (e) {
    if (e instanceof TesterFout) return Response.json({ error: e.message }, { status: 400 })
    console.error('[demoruimte] testaccount maken mislukt', e)
    return Response.json(
      { error: 'Het account maken lukte niet. Probeer opnieuw.' },
      { status: 500 },
    )
  }
}

export async function DELETE(req: Request) {
  if (!demoToegang(cookieUitVerzoek(req, TOEGANG_COOKIE))) return geenToegang()
  const body = (await req.json().catch(() => null)) as { id?: unknown; beheercode?: unknown } | null
  if (!beheerCodeKlopt(body?.beheercode))
    return Response.json(
      { error: 'Enkel de beheerder kan testaccounts weghalen (beheercode klopt niet).' },
      { status: 403 },
    )
  const id = Number(body?.id)
  if (!Number.isFinite(id)) return Response.json({ error: 'Welk account?' }, { status: 400 })
  const weg = await verwijderTester(await getPayloadClient(), id).catch((e: unknown) =>
    e instanceof TesterFout ? e : Promise.reject(e),
  )
  if (weg instanceof TesterFout) return Response.json({ error: weg.message }, { status: 409 })
  return weg
    ? Response.json({ ok: true })
    : Response.json({ error: 'Geen testaccount.' }, { status: 404 })
}
