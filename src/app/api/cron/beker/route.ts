import { NextResponse } from 'next/server'

import { BEKER_URL_DEFAULT, parseBekerHtml } from '@/lib/beker-import'
import { pasBekerToe } from '@/lib/beker-toepassen'
import { haalFederatiePagina } from '@/lib/federatie-fetch'
import { getPayloadClient } from '@/lib/payload-client'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// De bekerloting van krachtbal.be automatisch bijhouden: nieuwe rondes, verplaatste wedstrijden
// en forfaits/uitslagen (lib/beker-toepassen.ts). Zelfde beveiliging als /api/cron/uitslagen:
// enkel met CRON_SECRET. ?preview=1 schrijft niets weg.
function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = req.headers.get('authorization') ?? ''
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const key = new URL(req.url).searchParams.get('key') ?? ''
  return bearer === secret || key === secret
}

async function run(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: process.env.CRON_SECRET ? 'Ongeldige sleutel.' : 'Geen CRON_SECRET ingesteld.' }, { status: 401 })
  }
  const preview = new URL(req.url).searchParams.get('preview') === '1'
  const url = (process.env.FEDERATIE_BEKER_URL ?? BEKER_URL_DEFAULT).trim()
  try {
    const opgehaald = await haalFederatiePagina(url)
    if (opgehaald.status >= 400) {
      return NextResponse.json({ error: `Federatiesite antwoordde ${opgehaald.status}.`, url }, { status: 502 })
    }
    const payload = await getPayloadClient()
    const rijen = parseBekerHtml(opgehaald.html)
    const rapport = await pasBekerToe(payload, rijen, { commit: !preview })
    console.warn(
      `[beker] ${preview ? 'preview' : 'toegepast'} — gelezen ${rapport.gelezen}, nieuw ${rapport.aangemaakt}, verplaatst ${rapport.verplaatst}, uitslagen ${rapport.uitslagen}, onbekend ${rapport.onbekend.length}`,
    )
    return NextResponse.json({ ok: true, preview, url: opgehaald.url, ...rapport })
  } catch (err) {
    console.error('[beker] ophalen mislukt:', err)
    return NextResponse.json({ error: (err as Error).message, url }, { status: 502 })
  }
}

export const GET = run
export const POST = run
