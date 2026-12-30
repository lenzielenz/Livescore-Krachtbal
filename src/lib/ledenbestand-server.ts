import type { Payload } from 'payload'

import { AGE_CATEGORIES, type AgeCategory, categorieVoorGeboortedatum } from './age-categories'
import { competitionWhere } from './analyse-access'
import { geslachtVanReeks } from './balgewicht'
import { clubSleutel, kernSleutel } from './beker-toepassen'
import { dateStrBE } from './datetime'
import { withDbLock } from './db-lock'
import { dedupeKey } from './dedupe'
import { indexeer, type LbBestaand, type LbKolommen, type LbRij, leesRijen, type LbSoort, persoonSleutel, zoekBestaand } from './ledenbestand'
import { INDELEN } from './indeling'
import { relId } from './meldingen'
import { past, vrijNummer } from './ploegen-verdelen'
import { parseDelimited } from './season-import'
import { huidigSeizoen } from './uitlening'
import { readXlsx } from './xlsx-read'

// Het ledenbestand inlezen, op de databank. Nieuwe leden komen erbij, bestaande worden enkel aangevuld waar
// iets ontbreekt — nooit overschreven, en nooit stil naar een andere club verhuisd (dat is een clubwissel).
// Niemand krijgt een mail. Elk nieuw lid draagt het kenmerk van zijn invoer, zodat die terug te draaien is.

export const LB_MAX_BYTES = 8_000_000
export const LB_MAX_RIJEN = 12_000
/** Rijen per aanvraag bij het inlezen: het scherm stuurt ze in stukken en toont hoever het staat. */
export const LB_STUK = 100

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })

export function bestandLezen(buf: Buffer, naam: string): { ok: true; rijen: string[][] } | Fout {
  const n = naam.toLowerCase()
  let rijen: string[][]
  if (n.endsWith('.xls')) return fout(400, 'Bewaar het bestand in Excel als .xlsx of .csv.')
  if (buf.subarray(0, 2).toString() === 'PK') {
    try {
      // Het blad met de meeste rijen: een uitvoer heeft soms een voorblad.
      rijen = readXlsx(buf).map((s) => s.rows).sort((a, b) => b.length - a.length)[0] ?? []
    } catch {
      return fout(400, 'Dit Excel-bestand kon niet gelezen worden.')
    }
  } else {
    const utf8 = buf.toString('utf8')
    // Excel bewaart een .csv vaak in de oude Windows-tekenset; dan staan er vraagtekens in plaats van é.
    rijen = parseDelimited((utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf8).replace(/^\uFEFF/, ''))
  }
  if (rijen.length < 2) return fout(400, 'Er staan geen leden in dit bestand.')
  if (rijen.length > LB_MAX_RIJEN) return fout(400, `Meer dan ${LB_MAX_RIJEN} rijen: splits het bestand.`)
  return { ok: true, rijen: rijen.map((r) => r.map((c) => String(c ?? '').slice(0, 200))) }
}

/** Per clubnaam uit het bestand: een club-id, een nieuwe club, of die rijen overslaan. */
export type ClubKeuzes = Record<string, number | 'nieuw' | 'overslaan'>
export type LbInvoer = { rijen: string[][]; titelrij: number; kolommen: LbKolommen; clubs?: ClubKeuzes; /** Rijen die al eerder gestuurd zijn. */ vanaf?: number; vasteClub?: string }

type Club = { id: number; naam: string }
async function clubsLaden(payload: Payload): Promise<Club[]> {
  const res = await payload.find({ collection: 'clubs', where: competitionWhere(), select: { name: true }, sort: 'name', depth: 0, limit: 0, pagination: false, overrideAccess: true })
  return res.docs.map((c) => ({ id: Number(c.id), naam: String(c.name) }))
}

/** Zonder clubafkorting, waar die ook staat: "Sint-Gillis KBC" en "KBC St. Gillis" zijn dezelfde. */
const kaleClub = (n: string) => dedupeKey(n.replace(/\b(krachtbalclub|krachtbal|kbc|kbk|krb|kb|kc)\b/gi, ' ').replace(/\s+/g, ' ').trim() || n)
/** De club bij een naam: exact, dan zonder ploegletter, dan zonder KBC/KB/… — enkel als dat er één geeft. */
export function vindClub(naam: string, clubs: Club[]): number | null {
  for (const s of [dedupeKey, clubSleutel, kernSleutel, kaleClub]) {
    const raak = clubs.filter((c) => s(c.naam) === s(naam))
    if (raak.length === 1) return raak[0]!.id
  }
  return null
}
/** Voorstel voor een onbekende club: de meeste woorden gemeen. */
function lijktOp(naam: string, clubs: Club[]): number | null {
  const w = new Set(persoonSleutel(naam).split(' ').filter((x) => x.length > 3))
  let beste: Club | null = null
  let meest = 0
  for (const c of clubs) {
    const n = persoonSleutel(c.naam).split(' ').filter((x) => w.has(x)).length
    if (n > meest) [beste, meest] = [c, n]
  }
  return beste?.id ?? null
}

async function bestaandeLeden(payload: Payload): Promise<LbBestaand[]> {
  const res = await payload.db.find<{ id: number; name?: string; birthDate?: string | null; vergunningsnummer?: string | null; club?: unknown }>({
    collection: 'players',
    where: competitionWhere(),
    limit: 0,
    pagination: false,
    select: { name: true, birthDate: true, vergunningsnummer: true, club: true },
  })
  return res.docs.map((p) => ({ id: Number(p.id), naam: String(p.name ?? ''), geboortedatum: p.birthDate ? dateStrBE(new Date(p.birthDate)) : null, nummer: String(p.vergunningsnummer ?? ''), clubId: relId(p.club) }))
}

type Oordeel = { rij: LbRij; soort: LbSoort; clubId: number | null; bestaand: LbBestaand | null; let: string | null }

function beoordeel(rijen: LbRij[], clubs: Club[], keuzes: ClubKeuzes, leden: LbBestaand[]): Oordeel[] {
  const ix = indexeer(leden)
  const gezien = new Map<string, number>()
  const perNaam = new Map<string, number | null>()
  return rijen.map((rij) => {
    if (rij.fout) return { rij, soort: 'fout', clubId: null, bestaand: null, let: rij.fout }
    const k = keuzes[rij.club]
    if (!perNaam.has(rij.club)) perNaam.set(rij.club, typeof k === 'number' ? k : k ? null : vindClub(rij.club, clubs))
    const clubId = perNaam.get(rij.club)!
    if (k === 'overslaan') return { rij, soort: 'fout', clubId: null, bestaand: null, let: 'Club overgeslagen' }
    if (clubId == null && k !== 'nieuw') return { rij, soort: 'club', clubId: null, bestaand: null, let: null }
    const wie = `${persoonSleutel(`${rij.voornaam} ${rij.achternaam}`)}|${rij.geboortedatum ?? rij.club}`
    if (gezien.has(wie)) return { rij, soort: 'dubbel', clubId, bestaand: null, let: `Zelfde als rij ${gezien.get(wie)}` }
    gezien.set(wie, rij.nr)
    const bestaand = zoekBestaand(rij, clubId, ix)
    if (!bestaand) return { rij, soort: 'nieuw', clubId, bestaand: null, let: rij.geboortedatum ? null : 'Zonder geboortedatum' }
    if (bestaand.clubId != null && bestaand.clubId !== clubId) return { rij, soort: 'andereClub', clubId, bestaand, let: `Nu bij ${clubs.find((c) => c.id === bestaand.clubId)?.naam ?? 'een andere club'}` }
    return { rij, soort: 'bestaat', clubId, bestaand, let: null }
  })
}

export type LbPlan = {
  telling: Record<LbSoort, number>
  /** Ten hoogste 60 per soort, om na te kijken. */
  voorbeelden: Record<LbSoort, { nr: number; naam: string; club: string; let: string | null }[]>
  onbekendeClubs: { naam: string; aantal: number; voorstel: number | null; keuze: ClubKeuzes[string] | null }[]
  clubs: Club[]
  /** Actieve leden van de clubs in dit bestand die er niet in staan. */
  ontbreekt: { aantal: number; namen: { id: number; naam: string; club: string }[] }
}

export async function ledenbestandPlan(payload: Payload, inv: LbInvoer): Promise<LbPlan> {
  const keuzes = inv.clubs ?? {}
  const [clubs, leden] = await Promise.all([clubsLaden(payload), bestaandeLeden(payload)])
  const o = beoordeel(leesRijen(inv.rijen, inv.titelrij, inv.kolommen, inv.vasteClub), clubs, keuzes, leden)
  const telling: LbPlan['telling'] = { nieuw: 0, bestaat: 0, andereClub: 0, club: 0, dubbel: 0, fout: 0 }
  const voorbeelden: LbPlan['voorbeelden'] = { nieuw: [], bestaat: [], andereClub: [], club: [], dubbel: [], fout: [] }
  const onbekend = new Map<string, number>()
  for (const x of o) {
    telling[x.soort]++
    if (voorbeelden[x.soort].length < 60) voorbeelden[x.soort].push({ nr: x.rij.nr, naam: `${x.rij.voornaam} ${x.rij.achternaam}`.trim() || '(leeg)', club: x.rij.club, let: x.let })
    if (x.rij.club && vindClub(x.rij.club, clubs) == null) onbekend.set(x.rij.club, (onbekend.get(x.rij.club) ?? 0) + 1)
  }
  const gevonden = new Set(o.map((x) => x.bestaand?.id).filter((x): x is number => x != null))
  const inBestand = new Set(o.map((x) => x.clubId).filter((x): x is number => x != null))
  const naam = new Map(clubs.map((c) => [c.id, c.naam]))
  const weg = leden.filter((l) => l.clubId != null && inBestand.has(l.clubId) && !gevonden.has(l.id))
  return {
    telling,
    voorbeelden,
    onbekendeClubs: [...onbekend].map(([n, aantal]) => ({ naam: n, aantal, voorstel: lijktOp(n, clubs), keuze: keuzes[n] ?? null })).sort((a, b) => b.aantal - a.aantal),
    clubs,
    ontbreekt: { aantal: weg.length, namen: weg.slice(0, 60).map((l) => ({ id: l.id, naam: l.naam, club: naam.get(l.clubId!) ?? '' })) },
  }
}

type Ploeg = { id: number; naam: string; reeks: string; cat: AgeCategory; voor: 'm' | 'v' | null }

/** De ploeg voor een nieuw lid: wat in het bestand staat, anders de ploeg van zijn leeftijd (of één hoger). */
export function kiesPloeg(r: Pick<LbRij, 'ploeg' | 'soort' | 'geslacht'>, cat: AgeCategory | null, ploegen: Ploeg[]): Ploeg | null {
  if (r.ploeg) {
    const k = dedupeKey(r.ploeg)
    const exact = ploegen.filter((p) => dedupeKey(p.naam) === k || dedupeKey(p.reeks) === k)
    if (exact.length === 1) return exact[0]!
    const deel = ploegen.filter((p) => k.length > 2 && (dedupeKey(p.naam).includes(k) || k.includes(dedupeKey(p.reeks))))
    if (deel.length === 1) return deel[0]!
  }
  if (r.soort === 'lid' || !cat) return null
  const s = { cat, geslacht: r.geslacht, hogerVerbod: false }
  for (const hoger of [0, 1]) {
    const c = AGE_CATEGORIES[AGE_CATEGORIES.indexOf(cat) + hoger]
    const l = ploegen.filter((p) => p.reeks !== 'andere' && p.cat === c && past(s, p).mag && (!s.geslacht || !p.voor || p.voor === s.geslacht))
    // Meer ploegen van dezelfde leeftijd: de club kiest zelf (/club/ploegen).
    if (l.length) return l.length === 1 ? l[0]! : null
  }
  return null
}

export type LbResultaat = { ok: true; nieuw: number; aangevuld: number; overgeslagen: number } | Fout

/** Een stuk van het bestand inlezen. Twee keer hetzelfde sturen maakt niemand dubbel. */
export async function ledenbestandInlezen(payload: Payload, inv: LbInvoer & { ref: string; inOrde: boolean }): Promise<LbResultaat> {
  if (!/^[a-z0-9-]{6,40}$/i.test(inv.ref)) return fout(400, 'Onbekende invoer.')
  if (inv.rijen.length > LB_STUK * 2) return fout(400, 'Te veel rijen in één keer.')
  return withDbLock(payload, 'lidAanvraag', 0, async () => {
    const keuzes: ClubKeuzes = { ...(inv.clubs ?? {}) }
    let clubs = await clubsLaden(payload)
    // Nieuwe clubs één keer aanmaken; een volgend stuk vindt ze terug op naam.
    const rijen = leesRijen(inv.rijen, inv.titelrij, inv.kolommen, inv.vasteClub)
    for (const n of new Set(rijen.filter((r) => keuzes[r.club] === 'nieuw').map((r) => r.club))) {
      const al = clubs.find((c) => dedupeKey(c.naam) === dedupeKey(n))
      const id = al?.id ?? Number((await payload.create({ collection: 'clubs', data: { name: n } as never, overrideAccess: true })).id)
      if (!al) clubs = [...clubs, { id, naam: n }]
      keuzes[n] = id
    }
    const leden = await bestaandeLeden(payload)
    const o = beoordeel(rijen, clubs, keuzes, leden)
    const clubIds = [...new Set(o.filter((x) => x.soort === 'nieuw').map((x) => x.clubId!))]
    const [teams, { startJaar }] = await Promise.all([
      clubIds.length ? payload.find({ collection: 'teams', where: { and: [{ club: { in: clubIds } }, competitionWhere()] }, depth: 0, limit: 0, pagination: false, overrideAccess: true }) : { docs: [] },
      huidigSeizoen(payload),
    ])
    const perClub = new Map<number, Ploeg[]>()
    for (const t of teams.docs) {
      const g = geslachtVanReeks(t.reeks)
      const p: Ploeg = { id: Number(t.id), naam: String(t.name), reeks: String(t.reeks ?? ''), cat: AGE_CATEGORIES.includes(t.category as AgeCategory) ? (t.category as AgeCategory) : 'senioren', voor: g === 'heren' ? 'm' : g === 'dames' ? 'v' : null }
      const c = relId(t.club)!
      perClub.set(c, [...(perClub.get(c) ?? []), p])
    }
    const nummers = new Map<number, Set<number>>()
    const bezet = async (ploeg: number) => {
      if (!nummers.has(ploeg)) {
        const res = await payload.db.find<{ shirtNumber?: number | null }>({ collection: 'players', where: { team: { equals: ploeg } }, limit: 0, pagination: false, select: { shirtNumber: true } })
        nummers.set(ploeg, new Set(res.docs.map((p) => Number(p.shirtNumber ?? 0))))
      }
      return nummers.get(ploeg)!
    }

    let nieuw = 0
    let aangevuld = 0
    let overgeslagen = 0
    for (const x of o) {
      const r = x.rij
      if (x.soort === 'nieuw') {
        const club = x.clubId!
        let ploeg = kiesPloeg(r, categorieVoorGeboortedatum(r.geboortedatum, startJaar), perClub.get(club) ?? [])
        // Meer dan één ploeg mogelijk: de club verdeelt zelf (/club/ploegen).
        const teVerdelen = !ploeg && r.soort === 'speler'
        if (!ploeg) {
          const naam = `${INDELEN} ${clubs.find((c) => c.id === club)?.naam ?? ''}`.trim()
          ploeg = (perClub.get(club) ?? []).find((p) => p.naam === naam) ?? null
          if (!ploeg) {
            const t = await payload.create({ collection: 'teams', data: { name: naam, club, reeks: 'andere', category: 'senioren' } as never, overrideAccess: true })
            ploeg = { id: Number(t.id), naam, reeks: 'andere', cat: 'senioren', voor: null }
            perClub.set(club, [...(perClub.get(club) ?? []), ploeg])
          }
        }
        const nrs = await bezet(ploeg.id)
        const shirtNumber = vrijNummer(0, nrs)
        nrs.add(shirtNumber)
        await payload.create({
          collection: 'players',
          data: {
            team: ploeg.id, indeling: teVerdelen ? 'poule' : 'ploeg', club, name: `${r.voornaam} ${r.achternaam}`, voornaam: r.voornaam, achternaam: r.achternaam, shirtNumber,
            birthDate: r.geboortedatum, geslacht: r.geslacht, soortLid: r.soort, email: r.email || null, ouderEmail: r.ouderEmail || null, telefoon: r.telefoon || null,
            straat: r.straat || null, postcode: r.postcode || null, gemeente: r.gemeente || null, nationaliteit: r.nationaliteit || null, lidSinds: r.lidSinds, medischeKeuringOp: r.keuring,
            vergunningsnummer: r.nummer || null, importRef: inv.ref,
            registratieStatus: inv.inOrde ? 'goedgekeurd' : 'concept',
            vergunningsstatus: inv.inOrde && r.soort === 'speler' ? 'geldig' : 'geen',
            medischAttest: inv.inOrde && r.soort === 'speler',
          } as never,
          overrideAccess: true,
        })
        nieuw++
      } else if (x.soort === 'bestaat') {
        if (await vulAan(payload, x.bestaand!.id, r)) aangevuld++
        else overgeslagen++
      } else overgeslagen++
    }
    return { ok: true as const, nieuw, aangevuld, overgeslagen }
  })
}

/** Enkel lege velden vullen: wat de club of het lid zelf invulde, blijft staan. */
async function vulAan(payload: Payload, id: number, r: LbRij): Promise<boolean> {
  const p = (await payload.findByID({ collection: 'players', id, depth: 0, overrideAccess: true })) as unknown as Record<string, unknown>
  const wens: Record<string, unknown> = {
    voornaam: r.voornaam, achternaam: r.achternaam, birthDate: r.geboortedatum, geslacht: r.geslacht, email: r.email, ouderEmail: r.ouderEmail, telefoon: r.telefoon,
    straat: r.straat, postcode: r.postcode, gemeente: r.gemeente, nationaliteit: r.nationaliteit, lidSinds: r.lidSinds, medischeKeuringOp: r.keuring, vergunningsnummer: r.nummer,
  }
  const data = Object.fromEntries(Object.entries(wens).filter(([k, v]) => v && !p[k]))
  // Een nieuwere keuring telt altijd: dat is net waarom de federatie het bestand opnieuw inleest.
  if (r.keuring && p.medischeKeuringOp && r.keuring > dateStrBE(new Date(String(p.medischeKeuringOp)))) data.medischeKeuringOp = r.keuring
  // Voornaam en naam samen, of geen van beide: anders verandert de weergavenaam half.
  if (!data.voornaam !== !data.achternaam) {
    delete data.voornaam
    delete data.achternaam
  }
  if (!Object.keys(data).length) return false
  await payload.update({ collection: 'players', id, data: data as never, overrideAccess: true })
  return true
}

/** Een invoer terugdraaien: de leden die ze maakte weer weg, behalve wie intussen gebruikt is. Per stuk, tot 0. */
export async function ledenbestandTerug(payload: Payload, ref: string): Promise<{ ok: true; weg: number; gebleven: number; klaar: boolean } | Fout> {
  if (!/^[a-z0-9-]{6,40}$/i.test(ref)) return fout(400, 'Onbekende invoer.')
  const res = await payload.find({ collection: 'players', where: { importRef: { equals: ref } }, select: { name: true }, depth: 0, limit: LB_STUK, overrideAccess: true })
  let weg = 0
  let gebleven = 0
  for (const p of res.docs) {
    const ok = await payload.delete({ collection: 'players', id: p.id, overrideAccess: true }).then(() => true).catch(() => false)
    if (ok) weg++
    else {
      // Intussen gespeeld of gekoppeld: dit lid hoort nu bij de club, niet meer bij de invoer.
      await payload.update({ collection: 'players', id: p.id, data: { importRef: null } as never, overrideAccess: true }).catch(() => null)
      gebleven++
    }
  }
  return { ok: true, weg, gebleven, klaar: res.docs.length < LB_STUK }
}
