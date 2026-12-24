import type { Payload, Where } from 'payload'

import { hasRole, userClubId } from './access'
import { withLock } from './async-mutex'
import { dateStrBE, formatDateBE, shiftDateStr } from './datetime'
import { withDbLock } from './db-lock'
import { bankSleutel, centen, leesBankCsv } from './facturatie'
import { geldigIban, leesTarieven, LIDGELD_SOORTEN, lidgeldBeeld, lidgeldIdUitOgm, lidgeldOgm, maakSchijven, MAX_SCHIJVEN, soortVoor, type LidgeldBeeld, type Schijf, type Tarieven, leesToeslagen, type Toeslag } from './lidgeld'
import { accountsVanSpeler, meld, meldEenmalig, relId } from './meldingen'
import { huidigSeizoen } from './uitlening'
import { formatEuro } from './vergoeding'

// Lidgeld van een club, met databank. Elke functie krijgt de club mee en raakt enkel gegevens van die club;
// de routes halen de club uit de login, nooit uit de aanvraag.

export type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })

/** Alles wat aan het geld van één club raakt, gebeurt na elkaar: nooit twee keer geboekt of klaargezet. */
const opBeurt = <T>(payload: Payload, club: number, fn: () => Promise<T>): Promise<T> => withLock(`lidgeld:${club}`, () => withDbLock(payload, 'clubLidgeld', club, fn))

/** De club waarvan deze gebruiker de staf is, of null. */
export function stafClub(user: unknown): number | null {
  return hasRole(user, 'club-beheerder', 'club-medewerker') ? relId(userClubId(user)) : null
}

export type Instellingen = { open: boolean; rekeninghouder: string; iban: string; tarieven: Tarieven; schijven: number; binnenDagen: number; toeslagen: Toeslag[] }

export async function instellingen(payload: Payload, club: number): Promise<Instellingen> {
  const d = (await payload.find({ collection: 'club-lidgeld', where: { club: { equals: club } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  return {
    open: d?.open === true,
    rekeninghouder: d?.rekeninghouder ?? '',
    iban: d?.iban ?? '',
    tarieven: leesTarieven(d?.tarieven),
    schijven: d?.schijven ?? 1,
    binnenDagen: d?.binnenDagen ?? 14,
    toeslagen: leesToeslagen(d?.toeslagen),
  }
}

export async function instellingenBewaren(payload: Payload, club: number, v: Record<string, unknown>): Promise<{ ok: true } | Fout> {
  const iban = String(v.iban ?? '').trim() ? geldigIban(v.iban) : ''
  if (iban === null) return fout(400, 'Dat rekeningnummer klopt niet.')
  const schijven = Number(v.schijven)
  const binnenDagen = Number(v.binnenDagen)
  if (!Number.isInteger(schijven) || schijven < 1 || schijven > MAX_SCHIJVEN) return fout(400, `Kies 1 tot ${MAX_SCHIJVEN} schijven.`)
  if (!Number.isInteger(binnenDagen) || binnenDagen < 1 || binnenDagen > 120) return fout(400, 'Betalen binnen 1 tot 120 dagen.')
  const data = { club, open: v.open === true, rekeninghouder: String(v.rekeninghouder ?? '').trim().slice(0, 70), iban, tarieven: leesTarieven(v.tarieven), schijven, binnenDagen, toeslagen: leesToeslagen(v.toeslagen) }
  await opBeurt(payload, club, async () => {
    const al = (await payload.find({ collection: 'club-lidgeld', where: { club: { equals: club } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    if (al) await payload.update({ collection: 'club-lidgeld', id: al.id, data, overrideAccess: true })
    else await payload.create({ collection: 'club-lidgeld', data, overrideAccess: true })
  })
  return { ok: true }
}

export type LidgeldRij = { id: number; playerId: number | null; naam: string; soort: string; seizoen: string; ogm: string; beeld: LidgeldBeeld; betalingen: { id: number; bedrag: number; datum: string; bron: string }[] }

async function rijen(payload: Payload, where: Where): Promise<(LidgeldRij & { club: number | null })[]> {
  const res = await payload.find({ collection: 'lidgelden', where, sort: 'naam', depth: 0, limit: 5000, pagination: false, overrideAccess: true })
  if (!res.docs.length) return []
  const bet = await payload.find({ collection: 'lidgeld-betalingen', where: { lidgeld: { in: res.docs.map((d) => d.id) } }, sort: 'datum', depth: 0, limit: 20000, pagination: false, overrideAccess: true })
  const per = new Map<number, LidgeldRij['betalingen']>()
  for (const b of bet.docs) {
    const id = relId(b.lidgeld)!
    per.set(id, [...(per.get(id) ?? []), { id: Number(b.id), bedrag: b.bedrag, datum: b.datum, bron: b.bron }])
  }
  const vandaag = dateStrBE()
  return res.docs.map((d) => {
    const betalingen = per.get(Number(d.id)) ?? []
    return {
      id: Number(d.id),
      club: relId(d.club),
      playerId: relId(d.player),
      naam: d.naam,
      soort: d.soort ?? '',
      seizoen: d.seizoen,
      ogm: lidgeldOgm(Number(d.id)),
      beeld: lidgeldBeeld(d.schijven as Schijf[], betalingen, d.kwijt === true, vandaag, leesToeslagen(d.toeslagen)),
      betalingen,
    }
  })
}

export const clubLidgelden = async (payload: Payload, club: number, seizoen: string): Promise<LidgeldRij[]> => rijen(payload, { and: [{ club: { equals: club } }, { seizoen: { equals: seizoen } }] })

/** Lidgeld klaarzetten voor wie er dit seizoen nog geen heeft. Zonder `spelers`: alle actieve leden van de club. */
export async function lidgeldMaken(payload: Payload, club: number, spelers?: number[]): Promise<{ gemaakt: number; zonderTarief: string[] } | Fout> {
  const inst = await instellingen(payload, club)
  if (!inst.iban || !Object.keys(inst.tarieven).length) return fout(409, 'Vul eerst de rekening en de tarieven in.')
  const { label: seizoen, startJaar } = await huidigSeizoen(payload)
  const teams = await payload.find({ collection: 'teams', where: { and: [{ club: { equals: club } }, { analyseOnly: { not_equals: true } }] }, depth: 0, limit: 500, pagination: false, overrideAccess: true })
  const teamIds = teams.docs.map((t) => t.id)
  const categorie = new Map(teams.docs.map((t) => [Number(t.id), t.category]))
  if (!teamIds.length) return { gemaakt: 0, zonderTarief: [] }
  const leden = await payload.find({
    collection: 'players',
    where: { and: [{ team: { in: teamIds } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }, ...(spelers ? [{ id: { in: spelers } }] : [])] },
    select: { name: true, birthDate: true, soortLid: true, team: true },
    depth: 0,
    limit: 5000,
    pagination: false,
    overrideAccess: true,
  })
  // Wie liet weten dat hij stopt, krijgt geen lidgeld meer.
  const stopt = new Set((await payload.find({ collection: 'lid-verlengingen', where: { and: [{ seizoen: { equals: seizoen } }, { antwoord: { equals: 'nee' } }] }, select: { player: true }, depth: 0, limit: 20000, pagination: false, overrideAccess: true })).docs.map((d) => relId(d.player)))
  // Jeugdspelers die hier op uitleenbasis spelen, blijven lid van hun eigen club: enkel als de club er een tarief voor heeft.
  const geleend = spelers || !inst.tarieven.uitleen ? [] : (await payload.find({ collection: 'uitleningen', where: { and: [{ naarClub: { equals: club } }, { seizoen: { equals: seizoen } }, { status: { equals: 'bevestigd' } }] }, depth: 0, limit: 500, pagination: false, overrideAccess: true })).docs
  const nieuw: number[] = []
  const zonderTarief: string[] = []
  await opBeurt(payload, club, async () => {
    const al = new Set((await payload.find({ collection: 'lidgelden', where: { and: [{ club: { equals: club } }, { seizoen: { equals: seizoen } }] }, select: { sleutel: true }, depth: 0, limit: 5000, pagination: false, overrideAccess: true })).docs.map((d) => d.sleutel))
    const basis = { club, seizoen, kwijt: false, toeslagen: inst.toeslagen.filter((t) => t.na > dateStrBE()) }
    for (const u of geleend) {
      const sleutel = `${seizoen}|${relId(u.speler)}|uitleen`
      if (al.has(sleutel)) continue
      await payload.create({ collection: 'lidgelden', data: { ...basis, player: relId(u.speler), naam: u.spelerNaam, soort: 'uitleen', schijven: maakSchijven(inst.tarieven.uitleen!, inst.schijven, inst.binnenDagen, dateStrBE()), sleutel }, overrideAccess: true })
      nieuw.push(relId(u.speler)!)
    }
    for (const p of leden.docs) {
      const sleutel = `${seizoen}|${p.id}`
      if (al.has(sleutel) || stopt.has(Number(p.id))) continue
      // Zonder geboortedatum telt de categorie van zijn ploeg.
      const soort = soortVoor(p.birthDate, p.soortLid, startJaar) ?? LIDGELD_SOORTEN.find((s) => s === categorie.get(relId(p.team) ?? -1)) ?? null
      const bedrag = soort ? inst.tarieven[soort] : undefined
      if (!soort || !bedrag) {
        zonderTarief.push(String(p.name ?? ''))
        continue
      }
      await payload.create({
        collection: 'lidgelden',
        data: { ...basis, player: p.id, naam: String(p.name ?? ''), soort, schijven: maakSchijven(bedrag, inst.schijven, inst.binnenDagen, dateStrBE()), sleutel },
        overrideAccess: true,
      })
      nieuw.push(Number(p.id))
    }
  })
  for (const id of nieuw) {
    await meld(payload, await accountsVanSpeler(payload, id), { titel: '💶 Lidgeld', tekst: `Het lidgeld voor ${seizoen} staat klaar.`, url: '/hub' }).catch(() => 0)
  }
  return { gemaakt: nieuw.length, zonderTarief }
}

const vanClub = async (payload: Payload, club: number, id: number) => {
  const r = (await rijen(payload, { and: [{ id: { equals: id } }, { club: { equals: club } }] }))[0]
  return r ?? null
}

export async function betalingBoeken(payload: Payload, club: number, userId: number, v: { id: number; bedrag: number; bron: 'cash' | 'overschrijving' }): Promise<{ ok: true } | Fout> {
  if (!(centen(v.bedrag) > 0)) return fout(400, 'Geef een bedrag.')
  return opBeurt(payload, club, async () => {
    const r = await vanClub(payload, club, v.id)
    if (!r) return fout(404, 'Lidgeld niet gevonden.')
    if (centen(v.bedrag) > centen(r.beeld.open)) return fout(409, `Er staat nog maar ${formatEuro(r.beeld.open)} open.`)
    await payload.create({ collection: 'lidgeld-betalingen', data: { lidgeld: v.id, bedrag: centen(v.bedrag) / 100, datum: dateStrBE(), bron: v.bron, door: userId }, overrideAccess: true })
    return { ok: true as const }
  })
}

/** Een vergissing rechtzetten: enkel wat met de hand geboekt werd. */
export async function betalingSchrappen(payload: Payload, club: number, betalingId: number): Promise<{ ok: true } | Fout> {
  const b = await payload.findByID({ collection: 'lidgeld-betalingen', id: betalingId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!b || !(await vanClub(payload, club, relId(b.lidgeld) ?? -1))) return fout(404, 'Betaling niet gevonden.')
  if (b.bron === 'bank') return fout(409, 'Een betaling uit het bankafschrift kan je niet schrappen.')
  await payload.delete({ collection: 'lidgeld-betalingen', id: betalingId, overrideAccess: true })
  return { ok: true }
}

export async function kwijtschelden(payload: Payload, club: number, id: number, kwijt: boolean): Promise<{ ok: true } | Fout> {
  if (!(await vanClub(payload, club, id))) return fout(404, 'Lidgeld niet gevonden.')
  await payload.update({ collection: 'lidgelden', id, data: { kwijt }, overrideAccess: true })
  return { ok: true }
}

/** Bankafschrift (CSV): elke verrichting met de mededeling van een lidgeld van deze club wordt geboekt. */
export async function bankInlezen(payload: Payload, club: number, userId: number, csv: string): Promise<{ geboekt: number; al: number } | Fout> {
  let regels
  try {
    regels = leesBankCsv(csv)
  } catch (err) {
    return fout(400, (err as Error).message)
  }
  let geboekt = 0
  let al = 0
  await opBeurt(payload, club, async () => {
    for (const r of regels) {
      const ids = [...new Set(r.ogms.map(lidgeldIdUitOgm).filter((x): x is number => x != null))]
      if (ids.length !== 1 || !(await vanClub(payload, club, ids[0]))) continue
      const sleutel = `${club}|${bankSleutel(r)}`
      const bestaat = await payload.count({ collection: 'lidgeld-betalingen', where: { sleutel: { equals: sleutel } }, overrideAccess: true })
      if (bestaat.totalDocs) {
        al += 1
        continue
      }
      // Al met de hand als overschrijving geboekt? Dan is dit dezelfde betaling: koppelen, niet bijtellen. De
      // staf boekt nadat het geld er is: een overschrijving van ná die boeking is een nieuwe (bv. de volgende schijf).
      const hand = (await payload.find({ collection: 'lidgeld-betalingen', where: { and: [{ lidgeld: { equals: ids[0] } }, { bron: { equals: 'overschrijving' } }, { bedrag: { equals: r.bedrag } }, { datum: { greater_than_equal: r.datum } }, { datum: { less_than_equal: shiftDateStr(r.datum, 30) } }] }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
      if (hand) {
        await payload.update({ collection: 'lidgeld-betalingen', id: hand.id, data: { bron: 'bank', sleutel }, overrideAccess: true })
        al += 1
        continue
      }
      await payload.create({ collection: 'lidgeld-betalingen', data: { lidgeld: ids[0], bedrag: r.bedrag, datum: r.datum, bron: 'bank', sleutel, door: userId }, overrideAccess: true })
      geboekt += 1
    }
  })
  return { geboekt, al }
}

export type MijnLidgeld = { id: number; naam: string; club: string; rekeninghouder: string; iban: string; ogm: string; beeld: LidgeldBeeld }

/** Wat ik (of mijn kind) nog moet betalen, met alles om het te doen. */
export async function mijnLidgeld(payload: Payload, spelers: number[]): Promise<MijnLidgeld[]> {
  if (!spelers.length) return []
  const open = (await rijen(payload, { player: { in: spelers } })).filter((r) => r.beeld.open > 0 && r.club != null)
  const uit: MijnLidgeld[] = []
  for (const r of open) {
    const [inst, club] = await Promise.all([instellingen(payload, r.club!), payload.findByID({ collection: 'clubs', id: r.club!, depth: 0, disableErrors: true, overrideAccess: true })])
    if (!inst.iban) continue
    uit.push({ id: r.id, naam: r.naam, club: String(club?.name ?? ''), rekeninghouder: inst.rekeninghouder || String(club?.name ?? ''), iban: inst.iban, ogm: r.ogm, beeld: r.beeld })
  }
  return uit
}

const herinnerTekst = (r: LidgeldRij) => ({
  titel: `💶 Lidgeld ${r.naam}`,
  tekst: `${formatEuro(r.beeld.volgende!.open)} te betalen vóór ${formatDateBE(`${r.beeld.volgende!.vervaldag}T12:00:00Z`)}.`,
  url: '/hub',
})

/** De club herinnert iedereen die te laat is. Geeft hoeveel leden iets kregen. */
export async function herinnerLaat(payload: Payload, club: number, seizoen: string): Promise<number> {
  let n = 0
  for (const r of await clubLidgelden(payload, club, seizoen)) {
    if (r.beeld.stand === 'laat' && r.playerId != null && (await meld(payload, await accountsVanSpeler(payload, r.playerId), herinnerTekst(r)))) n += 1
  }
  return n
}

/** Dagelijks: één keer per schijf, op de dag na de vervaldag. */
export async function lidgeldHerinneringen(payload: Payload, nu: Date = new Date()): Promise<number> {
  const { label } = await huidigSeizoen(payload, nu)
  let n = 0
  for (const r of await rijen(payload, { seizoen: { equals: label } })) {
    if (r.beeld.stand !== 'laat' || r.playerId == null) continue
    const accounts = await accountsVanSpeler(payload, r.playerId)
    if (accounts.length && (await meldEenmalig(payload, accounts, { ...herinnerTekst(r), sleutel: `lidgeld|${r.id}|${r.beeld.volgende!.nr}` }))) n += 1
  }
  return n
}
