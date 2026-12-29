import { NextResponse } from 'next/server'

import { FEDERATIE_URL_DEFAULT } from '@/lib/federatie-fetch'
import { haalSeizoenKalender } from '@/lib/federatie-seizoen'
import { getPayloadClient } from '@/lib/payload-client'
import { pasUitslagenToe } from '@/lib/uitslagen-toepassen'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Uitslagen van de federatie ophalen en toepassen — bedoeld voor een scheduler, bijvoorbeeld elk
// uur op een speeldag. Wedstrijden die wij zelf aantekenden blijven onaangeroerd; zie
// uitslagen-toepassen.ts voor die regels.
//
// Elke run leest de VOLLEDIGE seizoenskalender (alle speelweken tot vandaag), niet enkel de huidige
// week: zo komen ook latere correcties van de federatie binnen (een forfait achteraf, een verbeterde
// score, een uitgestelde wedstrijd) en loopt onze rangschikking gelijk met de hare.
//
// Beveiliging identiek aan /api/cron/recap: enkel met het gedeelde geheim uit CRON_SECRET. Zonder
// ingesteld geheim doet het endpoint niets.
//
// Met ?preview=1 schrijft het niets weg — handig om het één keer te testen.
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
    return NextResponse.json(
      { error: process.env.CRON_SECRET ? 'Ongeldige sleutel.' : 'Geen CRON_SECRET ingesteld.' },
      { status: 401 },
    )
  }

  const preview = new URL(req.url).searchParams.get('preview') === '1'
  const url = (process.env.FEDERATIE_UITSLAGEN_URL ?? FEDERATIE_URL_DEFAULT).trim()

  try {
    const seizoen = await haalSeizoenKalender({ url })
    const payload = await getPayloadClient()
    const rijen = seizoen.rijen
    const rapport = await pasUitslagenToe(payload, rijen, { commit: !preview, uitgesteld: seizoen.uitgesteld })
    // Kort in het log: zo zie je in Railway of een run iets deed zonder de respons te bewaren.
    console.warn(
      `[uitslagen] ${preview ? 'preview' : 'toegepast'} — gelezen ${rijen.length}, gekoppeld ${rapport.gekoppeld}, bijgewerkt ${rapport.bijgewerkt}, zelf aangetekend ${rapport.zelfAangetekend.length}, teruggezet ${rapport.teruggezet.length}, weken ${seizoen.weken}, onbekend ${rapport.onbekend.length}`,
    )
    return NextResponse.json({ ok: true, preview, url, weken: seizoen.weken, gelezen: rijen.length, ...rapport, fouten: [...seizoen.fouten, ...rapport.fouten] })
  } catch (err) {
    console.error('[uitslagen] ophalen mislukt:', err)
    return NextResponse.json({ error: (err as Error).message, url }, { status: 502 })
  }
}

export const GET = run
export const POST = run
