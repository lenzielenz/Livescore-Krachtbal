import type { Payload } from 'payload'

import { mailKlaar, medischDocumentHtml, stuurMail } from './mail'
import { kaartCode } from './medische-kaart-code'
import { kaartGegevens } from './medische-kaart-server'
import { accountsVanSpeler, meld } from './meldingen'
import { generateMedischeKaartPdf } from './submit/pdf-medische-kaart'

export type MeegegevenDocument = { code: string; /** De adressen waar het naartoe gemaild is. */ gemaild: string | null }

/**
 * Een lid dat speler wordt, krijgt meteen zijn medisch document mee, met zijn eigen QR-code: gemaild naar de ouder (of naar
 * hemzelf) als mail ingesteld is, en een melding bij wie al een login heeft. De club ziet het op het scherm, om door te
 * sturen of af te drukken. Gaat het mailen mis, dan is hij gewoon ingeschreven. Null: wie niet speelt, heeft er geen nodig.
 */
export async function documentMeegeven(payload: Payload, playerId: number, basis: string): Promise<MeegegevenDocument | null> {
  const p = await payload.findByID({ collection: 'players', id: playerId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!p || p.soortLid === 'lid') return null
  const uit: MeegegevenDocument = { code: kaartCode(playerId), gemaild: null }
  try {
    const naam = String(p.voornaam || p.name || '')
    await meld(payload, await accountsVanSpeler(payload, playerId), { titel: `🩺 Medisch attest voor ${naam}`, tekst: 'Druk het af en laat het invullen door de dokter.', url: '/profiel' })
    const ouders = [p.ouderEmail, p.ouder2Email].filter((e): e is string => Boolean(e))
    const adressen = [...new Set(ouders.length ? ouders : p.email ? [p.email] : [])]
    if (!mailKlaar() || !adressen.length) return uit
    const [kaart] = await kaartGegevens(payload, [playerId], basis)
    if (!kaart) return uit
    const pdf = Buffer.from(await generateMedischeKaartPdf([kaart]))
    const gelukt: string[] = []
    for (const aan of adressen) {
      const r = await stuurMail({ aan, onderwerp: `Medisch attest voor ${naam}`, html: medischDocumentHtml(naam, kaart.club ?? 'De club'), bijlagen: [{ naam: `medisch-attest-${kaart.code}.pdf`, data: pdf }] })
      if (r.verstuurd) gelukt.push(aan)
    }
    uit.gemaild = gelukt.join(' en ') || null
  } catch (err) {
    console.error('[medisch-document] meegeven lukte niet:', (err as Error).message)
  }
  return uit
}
