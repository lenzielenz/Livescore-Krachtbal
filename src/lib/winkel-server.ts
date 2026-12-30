import type { Payload } from 'payload'

import { factuurInstellingen, lijnenUit } from './facturatie-server'
import { factuurTotaal } from './facturatie'
import { mailKlaar, stuurMail } from './mail'
import { federatieAccounts, meld, relId } from './meldingen'
import { leesMail } from './nieuwsbrief'
import { redactieVan } from './redactie'
import { epcQrTekst } from './submit/pdf-factuur'
import { huidigSeizoen } from './uitlening'
import type { Uitkomst } from './wie-komt'
import { ARTIKELEN, BESTEL_STATUS, type BestelLijn, type BestelStatus, euroNl, leesLijnen, type Levering, maakLijnen, metPrijzen, statusNaam, totaalVan, VERZENDING } from './winkel'

// Ballen bestellen, de serverkant. Een club krijgt een factuur (als concept bij de andere facturen); een particulier
// betaalt met de QR-code op het scherm. Het totaal wordt altijd berekend uit de lijnen, nooit bewaard.

export const laadWinkel = async (payload: Payload) => metPrijzen((await payload.find({ collection: 'artikelen', limit: 50, pagination: false, depth: 0, overrideAccess: true })).docs)

export type BestelRij = { id: number; op: string; naam: string; club: string | null; clubId: number | null; email: string; telefoon: string; levering: Levering; adres: string; opmerking: string; lijnen: BestelLijn[]; verzendPrijs: number; totaal: number; status: BestelStatus; betaald: boolean; factuur: boolean }

const rijVan = (d: Record<string, unknown>): BestelRij => {
  const lijnen = leesLijnen(d.lijnen)
  const verzendPrijs = Number(d.verzendPrijs ?? 0)
  return {
    id: Number(d.id),
    op: String(d.createdAt),
    naam: String(d.naam),
    club: d.club && typeof d.club === 'object' ? String((d.club as { name?: unknown }).name ?? '') : null,
    clubId: relId(d.club),
    email: String(d.email),
    telefoon: String(d.telefoon ?? ''),
    levering: d.levering as Levering,
    adres: String(d.adres ?? ''),
    opmerking: String(d.opmerking ?? ''),
    lijnen,
    verzendPrijs,
    totaal: totaalVan(lijnen, verzendPrijs),
    status: d.status as BestelStatus,
    betaald: Boolean(d.betaald),
    factuur: false,
  }
}
const factuurSleutel = (id: number) => `bestelling:${id}`

/** Alle bestellingen, of enkel die ene. Zonder bovengrens: hierop steunt ook de controle op een dubbele factuur. */
export async function alleBestellingen(payload: Payload, enkel?: number): Promise<BestelRij[]> {
  const res = await payload.find({ collection: 'bestellingen', ...(enkel != null ? { where: { id: { equals: enkel } } } : {}), sort: '-createdAt', depth: 1, limit: 0, pagination: false, overrideAccess: true })
  const rijen = res.docs.map((d) => rijVan(d as unknown as Record<string, unknown>))
  const clubs = [...new Set(rijen.map((r) => r.clubId).filter((c): c is number => c != null))]
  const fact = clubs.length ? await payload.find({ collection: 'facturen', where: { and: [{ club: { in: clubs } }, { status: { not_equals: 'geannuleerd' } }] }, depth: 0, limit: 0, pagination: false, select: { lijnen: true }, overrideAccess: true }) : { docs: [] }
  const al = new Set(fact.docs.flatMap((f) => (Array.isArray(f.lijnen) ? (f.lijnen as { sleutels?: string[] }[]).flatMap((l) => l.sleutels ?? []) : [])))
  return rijen.map((r) => ({ ...r, factuur: al.has(factuurSleutel(r.id)) }))
}

/** Mijn bestellingen: van mijn account, en voor de clubstaf ook die van de club. */
export async function mijnBestellingen(payload: Payload, user: { id?: unknown } | null): Promise<BestelRij[]> {
  const mij = relId(user?.id)
  if (mij == null) return []
  const club = redactieVan(user, 'geld')?.club ?? null
  const res = await payload.find({ collection: 'bestellingen', where: { or: [{ user: { equals: mij } }, ...(club != null ? [{ club: { equals: club } }] : [])] }, sort: '-createdAt', depth: 1, limit: 30, overrideAccess: true })
  return res.docs.map((d) => rijVan(d as unknown as Record<string, unknown>))
}

const tekst = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
export type Betaalinfo = { iban: string; naam: string; bedrag: number; mededeling: string; qr: string | null }
export type BestelUitkomst = { ok: true; nummer: number; betaal: Betaalinfo | null } | { ok: false; status: number; error: string }

export async function bestel(payload: Payload, user: { id?: unknown } | null, b: Record<string, unknown>): Promise<BestelUitkomst> {
  const nee = (error: string, status = 400): BestelUitkomst => ({ ok: false, status, error })
  // Een veld dat geen mens ziet: is het ingevuld, dan is dit een robot. Doe alsof het lukte.
  if (tekst(b.website, 50)) return { ok: true, nummer: 0, betaal: null }
  const { artikelen, verzending } = await laadWinkel(payload)
  const lijnen = maakLijnen(b.aantallen, artikelen)
  if (!lijnen) return nee('Kies minstens één bal die in voorraad is.')
  const naam = tekst(b.naam, 100)
  const email = leesMail(b.email)
  if (!naam) return nee('Vul je naam in.')
  if (!email) return nee('Dit e-mailadres klopt niet.')
  const levering: Levering = b.levering === 'verzenden' ? 'verzenden' : 'afhalen'
  const adres = tekst(b.adres, 200)
  if (levering === 'verzenden' && adres.length < 8) return nee('Vul het adres in.')
  const club = b.voorClub === true ? (redactieVan(user, 'geld')?.club ?? null) : null
  const d = await payload.create({
    collection: 'bestellingen',
    data: { user: relId(user?.id), club, naam, email, telefoon: tekst(b.telefoon, 30), levering, adres: levering === 'verzenden' ? adres : '', opmerking: tekst(b.opmerking, 300), lijnen, verzendPrijs: levering === 'verzenden' ? verzending : 0, status: 'nieuw' },
    depth: 1,
    overrideAccess: true,
  })
  const r = rijVan(d as unknown as Record<string, unknown>)
  const wat = lijnen.map((l) => `${l.aantal} x ${l.naam.replace('Krachtbal ', '')}`).join(', ')
  await meld(payload, await federatieAccounts(payload), { titel: `🏐 Bestelling: ${r.club ?? naam}`, tekst: `${wat} · ${euroNl(r.totaal)}`, url: '/beheer/bestellingen' }).catch(() => 0)
  const betaal = club == null ? await betaalinfo(payload, r) : null
  if (mailKlaar()) await stuurMail({ aan: email, onderwerp: `Je bestelling ${r.id}`, html: bevestiging(r, betaal) })
  return { ok: true, nummer: r.id, betaal }
}

async function betaalinfo(payload: Payload, r: BestelRij): Promise<Betaalinfo | null> {
  const s = await factuurInstellingen(payload)
  if (!s.iban) return null
  const mededeling = `Bestelling ${r.id}`
  return { iban: s.iban, naam: s.naam, bedrag: r.totaal, mededeling, qr: epcQrTekst({ naam: s.naam, iban: s.iban, bic: s.bic, bedrag: r.totaal, ogm: mededeling }) }
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function bevestiging(r: BestelRij, b: Betaalinfo | null): string {
  return `<p>Dag ${esc(r.naam)},</p>
<p>We kregen je bestelling ${r.id} goed binnen.</p>
<ul>${r.lijnen.map((l) => `<li>${l.aantal} x ${esc(l.naam)}: ${euroNl(l.aantal * l.prijs)}</li>`).join('')}${r.verzendPrijs ? `<li>Verzending: ${euroNl(r.totaal - totaalVan(r.lijnen, 0))}</li>` : ''}</ul>
<p><b>Totaal: ${euroNl(r.totaal)}</b></p>
<p>${r.club ? 'Je club krijgt een factuur.' : b ? `Betaal op ${esc(b.iban)} (${esc(b.naam)}) met de mededeling "${esc(b.mededeling)}".` : 'Je krijgt nog bericht over de betaling.'}</p>
<p>${r.levering === 'verzenden' ? `We verzenden naar ${esc(r.adres)}.` : 'Je krijgt bericht zodra je ze kan afhalen.'}</p>`
}

/** De federatie werkt een bestelling af, of past een prijs aan. `null` = ongeldige aanvraag. */
export async function winkelBeheer(payload: Payload, user: { id: unknown }, b: Record<string, unknown>): Promise<Uitkomst | null> {
  if (b.actie === 'prijzen') {
    const v = b.prijzen
    if (!v || typeof v !== 'object') return null
    for (const [code, x] of Object.entries(v as Record<string, { prijs?: unknown; voorraad?: unknown }>)) {
      const prijs = Number(x?.prijs)
      if (![...ARTIKELEN.map((a) => a.code), VERZENDING.code].includes(code)) return null
      if (!Number.isFinite(prijs) || prijs < 0 || prijs > 10_000) return { ok: false, status: 400, error: 'Een prijs klopt niet.' }
      const data = { code, prijs: Math.round(prijs * 100) / 100, voorraad: x?.voorraad !== false }
      const was = (await payload.find({ collection: 'artikelen', where: { code: { equals: code } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
      if (was) await payload.update({ collection: 'artikelen', id: was.id, data, overrideAccess: true })
      else await payload.create({ collection: 'artikelen', data, overrideAccess: true })
    }
    return { ok: true }
  }
  const id = relId(b.id)
  const d = id == null ? null : await payload.findByID({ collection: 'bestellingen', id, depth: 1, disableErrors: true, overrideAccess: true })
  if (!d) return { ok: false, status: 404, error: 'Deze bestelling bestaat niet meer.' }
  const r = rijVan(d as unknown as Record<string, unknown>)

  if (b.actie === 'betaald') {
    await payload.update({ collection: 'bestellingen', id: d.id, data: { betaald: b.betaald !== false }, overrideAccess: true })
    return { ok: true }
  }
  if (b.actie === 'status') {
    const status = BESTEL_STATUS.find((s) => s === b.status)
    if (!status) return null
    if (status === r.status) return { ok: true }
    await payload.update({ collection: 'bestellingen', id: d.id, data: { status }, overrideAccess: true })
    if (status === 'klaar' || status === 'geannuleerd') {
      const titel = `🏐 Bestelling ${r.id}: ${statusNaam(status, r.levering).toLowerCase()}`
      const account = relId(d.user)
      if (account != null) await meld(payload, [account], { titel, url: '/bestellen' }).catch(() => 0)
      if (mailKlaar()) await stuurMail({ aan: r.email, onderwerp: titel.replace('🏐 ', ''), html: `<p>Dag ${esc(r.naam)},</p><p>Je bestelling ${r.id}: <b>${statusNaam(status, r.levering).toLowerCase()}</b>.</p>` })
    }
    return { ok: true }
  }
  if (b.actie === 'factuur') {
    if (r.clubId == null) return { ok: false, status: 409, error: 'Enkel een club krijgt een factuur.' }
    if (r.status === 'geannuleerd') return { ok: false, status: 409, error: 'Deze bestelling is geannuleerd.' }
    if ((await alleBestellingen(payload, r.id))[0]?.factuur) return { ok: false, status: 409, error: 'Er is al een factuur voor deze bestelling.' }
    const sleutels = [factuurSleutel(r.id)]
    const lijnen = lijnenUit([
      ...r.lijnen.map((l) => ({ soort: 'ander', omschrijving: `${l.naam} (bestelling ${r.id})`, aantal: l.aantal, eenheidsprijs: l.prijs, sleutels })),
      ...(r.verzendPrijs ? [{ soort: 'ander', omschrijving: 'Verzending per bal', aantal: r.lijnen.reduce((s, l) => s + l.aantal, 0), eenheidsprijs: r.verzendPrijs, sleutels }] : []),
    ])!
    await payload.create({ collection: 'facturen', data: { club: r.clubId, status: 'concept', seizoen: (await huidigSeizoen(payload)).label, lijnen: lijnen as never, totaal: factuurTotaal(lijnen), gemaaktDoor: relId(user.id) } as never, overrideAccess: true })
    return { ok: true }
  }
  return null
}
