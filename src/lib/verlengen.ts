import type { Payload } from 'payload'
import { clubMet } from './club-rechten'

import { dateStrBE, formatDateBE, shiftDateStr } from './datetime'
import { leesHelpt, leesNota, type Helpt } from './helpen'
import { ficheUit } from './ledenfiche'
import { type Fout } from './lidgeld-server'
import { accountsVanSpeler, meld, meldEenmalig, relId } from './meldingen'
import { leeftijd } from './registratie'
import { isDag } from './sr-beschikbaarheid'
import { huidigSeizoen } from './uitlening'
import { eigenSpelers } from './wie-komt'

// "Blijf je?" — bestaande leden bevestigen met één tik dat ze volgend seizoen meedoen, kijken hun gegevens na en
// zeggen waar ze willen helpen. De club zet de vraag open tot een datum en ziet meteen wie blijft, wie stopt en
// wie nog niets zei. Wie stopt, krijgt voor dat seizoen geen lidgeld; uitschrijven doet de club zelf.

const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
export type Antwoord = 'ja' | 'nee'
type Lid = { id: number; name?: string | null; voornaam?: string | null; birthDate?: string | null; team?: unknown; telefoon?: string | null; straat?: string | null; postcode?: string | null; gemeente?: string | null; helpt?: unknown; helptNota?: string | null }

const vraagVan = async (payload: Payload, club: number) => {
  const d = (await payload.find({ collection: 'club-lidgeld', where: { club: { equals: club } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  return d?.verlengSeizoen && d.verlengTegen ? { seizoen: d.verlengSeizoen, tegen: d.verlengTegen } : null
}

/** De actieve leden van een club. */
async function ledenVan(payload: Payload, club: number): Promise<Lid[]> {
  const res = await payload.find({
    collection: 'players',
    where: { and: [{ 'team.club': { equals: club } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }] },
    select: { name: true, voornaam: true, birthDate: true, team: true, telefoon: true, helpt: true, helptNota: true },
    sort: 'name',
    depth: 0,
    limit: 5000,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs as unknown as Lid[]
}

const antwoordenVan = async (payload: Payload, spelers: number[], seizoen: string): Promise<Map<number, Antwoord>> =>
  spelers.length
    ? new Map((await payload.find({ collection: 'lid-verlengingen', where: { and: [{ seizoen: { equals: seizoen } }, { player: { in: spelers } }] }, depth: 0, limit: spelers.length, pagination: false, overrideAccess: true })).docs.map((d) => [relId(d.player)!, d.antwoord]))
    : new Map()

/** Voor welk seizoen kan de club het vragen? Het lopende en het volgende. */
export async function seizoenen(payload: Payload): Promise<string[]> {
  const { startJaar } = await huidigSeizoen(payload)
  return [0, 1].map((n) => `${startJaar + n}-${startJaar + n + 1}`)
}

const bericht = (naam: string, seizoen: string, tegen: string) => ({ titel: `🙋 Blijft ${naam} in ${seizoen}?`, tekst: `Laat het weten vóór ${formatDateBE(`${tegen}T12:00:00Z`, { day: 'numeric', month: 'long' })}.`, url: '/hub' })
const voornaam = (p: Lid) => String(p.voornaam || p.name || 'je kind')

export async function opvragen(payload: Payload, club: number, v: { seizoen: unknown; tegen: unknown }): Promise<{ ok: true; verwittigd: number } | Fout> {
  const seizoen = (await seizoenen(payload)).find((s) => s === v.seizoen)
  if (!seizoen) return fout(400, 'Kies een seizoen.')
  if (!isDag(v.tegen) || v.tegen < dateStrBE() || v.tegen > shiftDateStr(dateStrBE(), 200)) return fout(400, 'Kies een datum in de komende maanden.')
  const data = { club, verlengSeizoen: seizoen, verlengTegen: v.tegen }
  const al = (await payload.find({ collection: 'club-lidgeld', where: { club: { equals: club } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  if (al) await payload.update({ collection: 'club-lidgeld', id: al.id, data, overrideAccess: true })
  else await payload.create({ collection: 'club-lidgeld', data, overrideAccess: true })
  // Zette de club enkel de datum om, dan krijgt niemand de vraag twee keer.
  const nieuw = al?.verlengSeizoen !== seizoen
  return { ok: true, verwittigd: nieuw ? await vraagOpen(payload, club) : 0 }
}

export async function stoppen(payload: Payload, club: number): Promise<{ ok: true }> {
  await payload.update({ collection: 'club-lidgeld', where: { club: { equals: club } }, data: { verlengSeizoen: null, verlengTegen: null }, overrideAccess: true })
  return { ok: true }
}

/** Een bericht aan wie nog niets zei. Geeft hoeveel leden het bereikte. */
export async function vraagOpen(payload: Payload, club: number, sleutel?: string): Promise<number> {
  const vraag = await vraagVan(payload, club)
  if (!vraag) return 0
  const leden = await ledenVan(payload, club)
  const al = await antwoordenVan(payload, leden.map((p) => Number(p.id)), vraag.seizoen)
  let n = 0
  for (const p of leden) {
    if (al.has(Number(p.id))) continue
    const wie = await accountsVanSpeler(payload, Number(p.id))
    const m = bericht(voornaam(p), vraag.seizoen, vraag.tegen)
    if (sleutel ? await meldEenmalig(payload, wie, { ...m, sleutel: `${sleutel}|${p.id}` }) : await meld(payload, wie, m)) n += 1
  }
  return n
}

/** Dagelijks: vijf dagen voor het einde, één herinnering aan wie nog niets zei. */
export async function verlengHerinneringen(payload: Payload, nu: Date = new Date()): Promise<number> {
  const vandaag = dateStrBE(nu)
  const res = await payload.find({ collection: 'club-lidgeld', where: { and: [{ verlengTegen: { greater_than_equal: vandaag } }, { verlengTegen: { less_than_equal: shiftDateStr(vandaag, 5) } }] }, depth: 0, limit: 500, overrideAccess: true })
  let n = 0
  for (const d of res.docs) {
    const club = relId(d.club)
    if (club != null) n += await vraagOpen(payload, club, `verleng|${d.verlengSeizoen}`)
  }
  return n
}

export type MijnVerlenging = { playerId: number; naam: string; club: string; seizoen: string; tegen: string; antwoord: Antwoord | null; telefoon: string; straat: string; postcode: string; gemeente: string; helpt: Helpt[]; nota: string }

/** De open vragen voor mezelf en mijn kinderen. */
export async function mijnVerlengingen(payload: Payload, user: unknown): Promise<MijnVerlenging[]> {
  const ids = eigenSpelers(user)
  if (!ids.length) return []
  const res = await payload.find({ collection: 'players', where: { and: [{ id: { in: ids } }, { actief: { not_equals: false } }] }, depth: 2, limit: 20, overrideAccess: true })
  const uit: MijnVerlenging[] = []
  for (const p of res.docs as unknown as Lid[]) {
    const club = p.team && typeof p.team === 'object' ? ((p.team as { club?: unknown }).club as { id?: unknown; name?: unknown } | null) : null
    const clubId = relId(club)
    const vraag = clubId != null ? await vraagVan(payload, clubId) : null
    if (!vraag || vraag.tegen < dateStrBE()) continue
    uit.push({
      playerId: Number(p.id),
      naam: voornaam(p),
      club: String(club?.name ?? ''),
      ...vraag,
      antwoord: (await antwoordenVan(payload, [Number(p.id)], vraag.seizoen)).get(Number(p.id)) ?? null,
      telefoon: p.telefoon ?? '',
      straat: p.straat ?? '',
      postcode: p.postcode ?? '',
      gemeente: p.gemeente ?? '',
      helpt: leesHelpt(p.helpt),
      nota: p.helptNota ?? '',
    })
  }
  return uit
}

/** Het antwoord van een lid, zijn ouder of de staf van de club (voor wie belt). */
export async function antwoorden(payload: Payload, user: unknown, playerId: number, v: Record<string, unknown>): Promise<{ ok: true } | Fout> {
  const p = (await payload.findByID({ collection: 'players', id: playerId, depth: 1, disableErrors: true, overrideAccess: true })) as unknown as (Lid & { actief?: boolean }) | null
  const club = p?.team && typeof p.team === 'object' ? relId((p.team as { club?: unknown }).club) : null
  const staf = club != null && clubMet(user, 'leden') === club
  // Bestaat niet en mag niet zijn van buiten hetzelfde.
  if (!p || club == null || (!staf && !eigenSpelers(user).includes(playerId))) return fout(404, 'Lid niet gevonden.')
  const vraag = await vraagVan(payload, club)
  if (!vraag || (vraag.tegen < dateStrBE() && !staf)) return fout(409, 'De club vraagt dit nu niet.')
  if (v.antwoord !== 'ja' && v.antwoord !== 'nee') return fout(400, 'Kies ja of nee.')
  const zelf = relId((user as { player?: unknown }).player) === playerId
  if (!staf && zelf && (leeftijd(p.birthDate) ?? 0) < 18 && (await accountsVanSpeler(payload, playerId)).length > 1) return fout(403, 'Je ouder bevestigt dit.')

  // Enkel wat meegestuurd is, en nooit een ingevuld gegeven leegmaken.
  const f = ficheUit(Object.fromEntries(['telefoon', 'straat', 'postcode', 'gemeente'].filter((k) => typeof v[k] === 'string' && v[k] !== '').map((k) => [k, v[k]])))
  if (!f.ok) return fout(400, f.error)
  const data = { ...f.fiche, ...('helpt' in v ? { helpt: leesHelpt(v.helpt).length ? leesHelpt(v.helpt) : null, helptNota: leesNota(v.nota) } : {}) }
  if (Object.keys(data).length) await payload.update({ collection: 'players', id: playerId, data, depth: 0, overrideAccess: true })

  const sleutel = `${vraag.seizoen}|${playerId}`
  const werkBij = async () => (await payload.update({ collection: 'lid-verlengingen', where: { sleutel: { equals: sleutel } }, data: { antwoord: v.antwoord as Antwoord }, depth: 0, overrideAccess: true })).docs.length > 0
  if (!(await werkBij())) {
    try {
      await payload.create({ collection: 'lid-verlengingen', data: { player: playerId, seizoen: vraag.seizoen, antwoord: v.antwoord, sleutel }, depth: 0, overrideAccess: true })
    } catch (err) {
      if (!(await werkBij())) throw err
    }
  }
  return { ok: true }
}

export type ClubBeeld = {
  vraag: { seizoen: string; tegen: string } | null
  leden: { id: number; naam: string; ploeg: number | null; antwoord: Antwoord | null; telefoon: string; helpt: Helpt[]; nota: string }[]
}

export async function clubBeeld(payload: Payload, club: number): Promise<ClubBeeld> {
  const [vraag, leden] = await Promise.all([vraagVan(payload, club), ledenVan(payload, club)])
  const al = vraag ? await antwoordenVan(payload, leden.map((p) => Number(p.id)), vraag.seizoen) : new Map<number, Antwoord>()
  return {
    vraag,
    leden: leden.map((p) => ({ id: Number(p.id), naam: String(p.name ?? ''), ploeg: relId(p.team), antwoord: al.get(Number(p.id)) ?? null, telefoon: p.telefoon ?? '', helpt: leesHelpt(p.helpt), nota: p.helptNota ?? '' })),
  }
}
