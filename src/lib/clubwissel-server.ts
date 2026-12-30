import type { Payload } from 'payload'

import { isFederationLevel, userClubId } from './access'
import { magInClub } from './club-rechten'
import type { AuthedUser } from './api-auth'
import { briefBezwaar, HERINNER_NA_DAGEN, ingangVan, WISSEL_LOPEND, WISSEL_SOORT_LABEL, type WisselSoort, type WisselStatus } from './clubwissel'
import { dateStrBE, formatDateBE } from './datetime'
import { withDbLock } from './db-lock'
import { zoekLid } from './lid-zoeken'
import { lidmaatschappenBijwerken } from './lidmaatschap'
import { accountsVanSpeler, clubStaf, federatieAccounts, meld, meldEenmalig, relId } from './meldingen'
import { vrijNummer } from './ploegen-verdelen'

// De clubwissel op de databank (regels: lib/clubwissel.ts). De speler houdt zijn dossier: wedstrijden,
// knipjes, schorsingen, attesten en account verhuizen mee. Enkel zijn ploeg — en dus zijn club — verandert.

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const DAG = 86_400_000
const CLUBROLLEN = new Set(['club-beheerder', 'club-medewerker'])
const naam = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '')
const isStaf = (u: unknown, club: number | null) => club != null && Number(userClubId(u)) === club && magInClub(u, 'leden')

export type Gevonden = { id: number; naam: string; club: string; clubId: number | null; eigen: boolean; lopend: boolean }

const lopendeWissel = async (payload: Payload, speler: number) =>
  (await payload.count({ collection: 'clubwissels', where: { and: [{ speler: { equals: speler } }, { status: { in: [...WISSEL_LOPEND] } }] }, overrideAccess: true })).totalDocs > 0

export async function wisselZoeken(payload: Payload, user: AuthedUser, v: Record<string, unknown>): Promise<{ ok: true; lid: Gevonden | null } | Fout> {
  const club = Number(userClubId(user)) || null
  if (!isStaf(user, club) && !isFederationLevel(user)) return fout(403, 'Enkel de staf van een club.')
  const p = await zoekLid(payload, String(v.voornaam ?? ''), String(v.achternaam ?? ''), String(v.geboren ?? ''))
  return { ok: true, lid: p ? { ...p, eigen: p.clubId != null && p.clubId === club, lopend: await lopendeWissel(payload, p.id) } : null }
}

/** De nieuwe club (of de federatie, voor een club) vraagt de wissel aan. */
export async function wisselAanvragen(payload: Payload, user: AuthedUser, v: Record<string, unknown>, nu: Date = new Date()): Promise<{ ok: true; id: number } | Fout> {
  const fed = isFederationLevel(user)
  const ploegId = Number(v.naarPloeg)
  const ploeg = Number.isInteger(ploegId) && ploegId > 0 ? await payload.findByID({ collection: 'teams', id: ploegId, depth: 1, disableErrors: true, overrideAccess: true }) : null
  if (!ploeg) return fout(400, 'Kies een ploeg.')
  const naarClub = relId(ploeg.club)
  if (naarClub == null || (!fed && !isStaf(user, naarClub))) return fout(403, 'Enkel de staf van de nieuwe club vraagt dit aan.')
  const p = await zoekLid(payload, String(v.voornaam ?? ''), String(v.achternaam ?? ''), String(v.geboren ?? ''))
  if (!p) return fout(404, 'Geen lid gevonden met deze naam en geboortedatum.')
  if (p.clubId === naarClub) return fout(409, `${p.naam} is al lid van deze club.`)
  const soort = String(v.soort) as WisselSoort
  if (!(soort in WISSEL_SOORT_LABEL) || (soort === 'inactief' && !fed)) return fout(400, 'Kies hoe de speler vertrekt.')
  if (v.akkoord !== true) return fout(400, 'De speler (of een ouder) moet akkoord zijn.')
  const brief = soort === 'juni' ? String(v.brief ?? '') : null
  if (brief != null) {
    const b = briefBezwaar(brief, dateStrBE(nu))
    if (b) return fout(400, b)
  }
  return withDbLock(payload, 'clubwissel', p.id, async () => {
    if (await lopendeWissel(payload, p.id)) return fout(409, `Voor ${p.naam} loopt al een wissel.`)
    const uitgeleend = await payload.count({ collection: 'uitleningen', where: { and: [{ speler: { equals: p.id } }, { status: { in: ['wacht_ontvanger', 'wacht_federatie'] } }] }, overrideAccess: true })
    if (uitgeleend.totalDocs) return fout(409, 'Er ligt nog een uitlening te tekenen. Trek die eerst in.')
    // Zonder vorige club, of als die niets te zeggen heeft, gaat het meteen naar de federatie.
    const status: WisselStatus = soort === 'vrij' && p.clubId != null ? 'wacht_club' : 'wacht_federatie'
    const d = await payload.create({
      collection: 'clubwissels',
      data: { speler: p.id, spelerNaam: p.naam, vanClub: p.clubId, naarClub, naarPloeg: ploegId, soort, status, brief, door: Number(user.id) },
      overrideAccess: true,
    })
    const naar = naam(ploeg.club)
    if (p.clubId != null) {
      await meld(payload, await clubStaf(payload, p.clubId, 'leden'), {
        titel: status === 'wacht_club' ? `🔀 ${p.naam} wil naar ${naar}` : `🔀 ${p.naam} zegt op`,
        tekst: status === 'wacht_club' ? 'Laat weten of jullie de speler vrijgeven.' : `Opgezegd met een aangetekende brief van ${formatDateBE(brief ?? nu)}. De federatie bevestigt.`,
        url: '/club/wissels',
      })
    }
    if (status === 'wacht_federatie') await naarFederatie(payload, Number(d.id), p.naam, p.club, naar)
    // Het lid zelf hoort het ook: klopt het niet, dan kan het de wissel stoppen.
    await meld(payload, await accountsVanSpeler(payload, p.id), { titel: `🔀 Wissel naar ${naar}`, tekst: `${naar} vroeg een clubwissel aan voor ${p.naam}. Klopt dat niet? Stop het op je profiel.`, url: '/club/wissels' })
    return { ok: true as const, id: Number(d.id) }
  })
}

const naarFederatie = async (payload: Payload, id: number, speler: string, van: string, naar: string) =>
  meld(payload, await federatieAccounts(payload), { titel: `🔀 Clubwissel: ${speler}`, tekst: `${van || 'Zonder club'} → ${naar}`, url: `/federatie/aanvragen?dossier=clubwissel:${id}` })

const laad = (payload: Payload, id: number) => payload.findByID({ collection: 'clubwissels', id, depth: 1, disableErrors: true, overrideAccess: true })
type Doc = NonNullable<Awaited<ReturnType<typeof laad>>>
const betrokken = async (payload: Payload, w: Doc) => [...new Set([...(await clubStaf(payload, relId(w.vanClub), 'leden')), ...(await clubStaf(payload, relId(w.naarClub), 'leden')), ...(await accountsVanSpeler(payload, relId(w.speler)!))])]

export type WisselActie = 'vrijgeven' | 'weigeren' | 'goedkeuren' | 'afwijzen' | 'intrekken'

export async function wisselBehandelen(payload: Payload, user: AuthedUser, id: number, actie: WisselActie, toelichting = '', nu: Date = new Date()): Promise<{ ok: true } | Fout> {
  const eerst = await laad(payload, id)
  if (!eerst) return fout(404, 'Wissel niet gevonden.')
  return withDbLock(payload, 'clubwissel', relId(eerst.speler)!, async () => {
    const w = (await laad(payload, id))!
    const st = w.status as WisselStatus
    const fed = isFederationLevel(user)
    const t = toelichting.trim().slice(0, 1000)
    const van = relId(w.vanClub)
    const zet = (data: Record<string, unknown>) => payload.update({ collection: 'clubwissels', id, data, overrideAccess: true })
    const kop = `${w.spelerNaam}: ${naam(w.vanClub) || 'zonder club'} → ${naam(w.naarClub)}`

    if (actie === 'vrijgeven' || actie === 'weigeren') {
      if (!isStaf(user, van)) return fout(403, 'Enkel de vorige club beslist hierover.')
      if (st !== 'wacht_club') return fout(409, 'Dit wacht niet (meer) op jullie.')
      if (actie === 'weigeren' && t.length < 3) return fout(400, 'Zeg waarom niet.')
      await zet({ status: actie === 'vrijgeven' ? 'wacht_federatie' : 'geweigerd', clubDoor: Number(user.id), clubOp: nu.toISOString(), toelichting: t || null })
      if (actie === 'vrijgeven') await naarFederatie(payload, id, w.spelerNaam, naam(w.vanClub), naam(w.naarClub))
      await meld(payload, [...(await clubStaf(payload, relId(w.naarClub), 'leden')), ...(await accountsVanSpeler(payload, relId(w.speler)!))], {
        titel: actie === 'vrijgeven' ? `✅ ${w.spelerNaam} is vrijgegeven` : `✗ ${w.spelerNaam} is niet vrijgegeven`,
        tekst: actie === 'vrijgeven' ? 'Nu bevestigt de federatie.' : t,
        url: '/club/wissels',
      })
      return { ok: true as const }
    }

    if (actie === 'goedkeuren' || actie === 'afwijzen') {
      if (!fed) return fout(403, 'Enkel de federatie.')
      if (st !== 'wacht_federatie') return fout(409, st === 'wacht_club' ? 'De vorige club moet eerst antwoorden.' : 'Deze wissel is al behandeld.')
      if (actie === 'afwijzen') {
        if (t.length < 3) return fout(400, 'Geef de reden.')
        await zet({ status: 'geweigerd', behandeldDoor: Number(user.id), behandeldOp: nu.toISOString(), toelichting: t })
        await meld(payload, await betrokken(payload, w), { titel: `✗ Clubwissel geweigerd: ${w.spelerNaam}`, tekst: t, url: '/club/wissels' })
        return { ok: true as const }
      }
      const ingang = ingangVan(w.soort as WisselSoort, w.brief ?? null, dateStrBE(nu))
      await zet({ status: 'goedgekeurd', ingang, behandeldDoor: Number(user.id), behandeldOp: nu.toISOString(), toelichting: t || w.toelichting || null })
      if (ingang <= dateStrBE(nu)) await uitvoeren(payload, id, nu)
      else await meld(payload, await betrokken(payload, w), { titel: `✅ Clubwissel goedgekeurd: ${w.spelerNaam}`, tekst: `${kop}. Vanaf ${formatDateBE(ingang)}.`, url: '/club/wissels' })
      return { ok: true as const }
    }

    // Intrekken: de nieuwe club, de federatie, of het lid zelf (of zijn ouder).
    const zelf = (await accountsVanSpeler(payload, relId(w.speler)!)).includes(Number(user.id))
    if (!fed && !zelf && !isStaf(user, relId(w.naarClub))) return fout(403, 'Dat kan je niet intrekken.')
    if (!WISSEL_LOPEND.includes(st)) return fout(409, 'Deze wissel loopt niet meer.')
    if (st === 'goedgekeurd' && !fed) return fout(409, 'Al goedgekeurd: vraag het aan de federatie.')
    await zet({ status: 'ingetrokken', toelichting: t || w.toelichting || null })
    await meld(payload, (await betrokken(payload, w)).filter((x) => x !== Number(user.id)), { titel: `↩️ Clubwissel ingetrokken: ${w.spelerNaam}`, tekst: t || kop, url: '/club/wissels' })
    return { ok: true as const }
  })
}

/** De speler verhuist echt: ploeg, rugnummer, account en lidmaatschap. */
async function uitvoeren(payload: Payload, id: number, nu: Date): Promise<void> {
  const w = (await laad(payload, id))!
  const speler = relId(w.speler)!
  const naarClub = relId(w.naarClub)!
  let ploeg = relId(w.naarPloeg)
  // De gekozen ploeg kan intussen weg zijn: dan verdeelt die club hem zelf (de poule, lib/indeling.ts).
  const weg = ploeg == null || !(await payload.findByID({ collection: 'teams', id: ploeg, depth: 0, disableErrors: true, overrideAccess: true }))
  if (weg) {
    ploeg = relId((await payload.find({ collection: 'teams', where: { club: { equals: naarClub } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]) ?? null
  }
  if (ploeg == null) throw new Error('De nieuwe club heeft geen ploeg meer.')
  const p = await payload.findByID({ collection: 'players', id: speler, depth: 0, overrideAccess: true })
  const ploegleden = await payload.find({ collection: 'players', where: { team: { equals: ploeg } }, select: { shirtNumber: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  await payload.update({ collection: 'players', id: speler, data: { club: naarClub, team: ploeg, indeling: weg ? 'poule' : 'ploeg', actief: true, shirtNumber: vrijNummer(Number(p.shirtNumber ?? 0), new Set(ploegleden.docs.map((x) => Number(x.shirtNumber ?? 0)))) }, overrideAccess: true })
  // Zijn account volgt, behalve als hij bij de vorige club een rol of functie heeft: die blijft hij daar doen.
  const users = await payload.find({ collection: 'users', where: { player: { equals: speler } }, depth: 0, limit: 5, overrideAccess: true })
  for (const u of users.docs) {
    const rol = ((u.roles ?? []) as string[]).some((r) => CLUBROLLEN.has(r)) || ((u.clubFuncties ?? []) as string[]).length > 0
    if (!rol) await payload.update({ collection: 'users', id: u.id, data: { club: naarClub, team: ploeg }, overrideAccess: true })
  }
  // Een lopende uitlening was een afspraak van de vorige club.
  const uitl = await payload.find({ collection: 'uitleningen', where: { and: [{ speler: { equals: speler } }, { status: { equals: 'bevestigd' } }] }, depth: 0, limit: 5, overrideAccess: true })
  for (const u of uitl.docs) await payload.update({ collection: 'uitleningen', id: u.id, data: { status: 'ingetrokken', toelichting: 'Clubwissel' }, overrideAccess: true })
  await payload.update({ collection: 'clubwissels', id, data: { status: 'uitgevoerd' }, overrideAccess: true })
  await lidmaatschappenBijwerken(payload, nu).catch(() => null)
  await meld(payload, await betrokken(payload, w), { titel: `🔀 ${w.spelerNaam} speelt nu bij ${naam(w.naarClub)}`, tekst: `${naam(w.vanClub) || 'Zonder club'} → ${naam(w.naarClub)}`, url: '/club/wissels' })
}

/** Elke ochtend: goedgekeurde wissels die vandaag ingaan, en een herinnering aan een club die niet antwoordt. */
export async function wisselRonde(payload: Payload, nu: Date = new Date()): Promise<number> {
  let n = 0
  const klaar = await payload.find({ collection: 'clubwissels', where: { and: [{ status: { equals: 'goedgekeurd' } }, { ingang: { less_than_equal: dateStrBE(nu) } }] }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  for (const w of klaar.docs) {
    await withDbLock(payload, 'clubwissel', relId(w.speler)!, () => uitvoeren(payload, Number(w.id), nu)).then(() => n++).catch(() => null)
  }
  const wacht = await payload.find({ collection: 'clubwissels', where: { and: [{ status: { equals: 'wacht_club' } }, { createdAt: { less_than: new Date(nu.getTime() - HERINNER_NA_DAGEN * DAG).toISOString() } }] }, depth: 1, limit: 200, overrideAccess: true })
  for (const w of wacht.docs) {
    if (await meldEenmalig(payload, await clubStaf(payload, relId(w.vanClub), 'leden'), { sleutel: `clubwissel:${w.id}`, titel: `⏰ ${w.spelerNaam} wacht op jullie antwoord`, tekst: `Clubwissel naar ${naam(w.naarClub)}.`, url: '/club/wissels' })) n++
  }
  return n
}

export type WisselRij = {
  id: number
  speler: string
  spelerId: number
  van: string
  naar: string
  ploeg: string
  soort: WisselSoort
  status: WisselStatus
  brief: string | null
  ingang: string | null
  toelichting: string | null
  op: string
  /** Wat deze gebruiker nog kan doen. */
  mag: { beslissen: boolean; intrekken: boolean }
}

/** De wissels die deze gebruiker mag zien: van zijn club, of over hemzelf of zijn kind. */
export async function wisselsVan(payload: Payload, user: AuthedUser): Promise<WisselRij[]> {
  const club = Number(userClubId(user)) || null
  const u = user as { player?: unknown; kinderen?: unknown[] }
  const eigen = [relId(u.player), ...(u.kinderen ?? []).map(relId)].filter((x): x is number => x != null)
  const staf = isStaf(user, club)
  if (!staf && !eigen.length) return []
  const res = await payload.find({
    collection: 'clubwissels',
    where: { or: [...(staf ? [{ vanClub: { equals: club } }, { naarClub: { equals: club } }] : []), ...(eigen.length ? [{ speler: { in: eigen } }] : [])] },
    depth: 1,
    sort: '-createdAt',
    limit: 200,
    overrideAccess: true,
  })
  return res.docs.map((w) => {
    const st = w.status as WisselStatus
    return {
      id: Number(w.id),
      speler: w.spelerNaam,
      spelerId: relId(w.speler)!,
      van: naam(w.vanClub),
      naar: naam(w.naarClub),
      ploeg: naam(w.naarPloeg),
      soort: w.soort as WisselSoort,
      status: st,
      brief: w.brief ?? null,
      ingang: w.ingang ?? null,
      toelichting: w.toelichting ?? null,
      op: String(w.createdAt),
      mag: {
        beslissen: st === 'wacht_club' && staf && relId(w.vanClub) === club,
        intrekken: (st === 'wacht_club' || st === 'wacht_federatie') && ((staf && relId(w.naarClub) === club) || eigen.includes(relId(w.speler)!)),
      },
    }
  })
}
