import type { Payload, Where } from 'payload'

import { isFederationLevel, userClubId } from './access'
import { magInClub } from './club-rechten'
import { betrokkenen } from './aftrap'
import type { AuthedUser } from './api-auth'
import { verplaatsingsBedrag, verplaatsingsKost } from './boetes'
import { brusselsDayBoundsUtc, dateStrBE, formatDateTimeBE } from './datetime'
import { forfaitVervalt } from './forfait'
import { clubStaf, federatieAccounts, meld, relId } from './meldingen'
import { aantalVelden, verdeelVelden } from './velden'

// Verplaatsingsaanvraag (collections/Verplaatsingsaanvragen.ts):
//   thuisclub stelt een nieuw moment voor → federatie beslist. De tegenpartij hoort het meteen en kan
//   laten weten dat het niet past (bezwaar), maar houdt niets tegen: de thuisclub beheert haar terrein.
//   uitclub stelt voor → de thuisclub gaat akkoord of weigert → federatie beslist.
//   Bij goedkeuring krijgt de wedstrijd de nieuwe datum en hoort iedereen het: beide clubs,
//   de scheidsrechter (die laat weten als hij dan niet kan) en de spelers op de selectie.
// Een aanvraag kan zolang de wedstrijd gepland is; de aanvrager kan ze intrekken tot de federatie beslist.

export type Uitkomst = { ok: true; id?: number } | { ok: false; status: number; error: string }

type Ploeg = { name?: string | null; club?: unknown }
type Wedstrijd = { id: number; status?: string | null; date?: string | null; afgelast?: boolean | null; homeTeam?: unknown; awayTeam?: unknown }
const ploeg = (v: unknown): Ploeg | null => (v && typeof v === 'object' ? (v as Ploeg) : null)
const titel = (m: Wedstrijd) => `${ploeg(m.homeTeam)?.name ?? '?'} – ${ploeg(m.awayTeam)?.name ?? '?'}`

async function wedstrijd(payload: Payload, id: number) {
  return (await payload.findByID({ collection: 'matches', id, depth: 1, overrideAccess: true }).catch(() => null)) as Wedstrijd | null
}

/** Welke kant is deze clubgebruiker in deze wedstrijd (of null)? */
function eigenKlub(user: AuthedUser | null, m: Wedstrijd): number | null {
  if (!user || !magInClub(user, 'wedstrijden')) return null
  const c = Number(userClubId(user))
  return [relId(ploeg(m.homeTeam)?.club), relId(ploeg(m.awayTeam)?.club)].includes(c) ? c : null
}

export async function verplaatsingAanvragen(payload: Payload, user: AuthedUser, matchId: number, voorgesteld: string, reden: string): Promise<Uitkomst> {
  const m = await wedstrijd(payload, matchId)
  if (!m) return { ok: false, status: 404, error: 'Wedstrijd niet gevonden.' }
  const club = eigenKlub(user, m)
  if (club == null) return { ok: false, status: 403, error: 'Enkel de staf van een van beide clubs vraagt een verplaatsing aan.' }
  if (m.status !== 'scheduled') return { ok: false, status: 409, error: 'Enkel een geplande wedstrijd kan verplaatst worden.' }
  const d = new Date(voorgesteld)
  if (Number.isNaN(d.getTime()) || d.getTime() < Date.now()) return { ok: false, status: 400, error: 'Kies een datum in de toekomst.' }
  if (!reden.trim()) return { ok: false, status: 400, error: 'Geef een reden.' }
  const open = await payload.count({ collection: 'verplaatsingsaanvragen', where: { and: [{ match: { equals: matchId } }, { status: { in: ['wacht_tegenpartij', 'wacht_federatie'] } }] }, overrideAccess: true })
  if (open.totalDocs > 0) return { ok: false, status: 409, error: 'Er loopt al een aanvraag voor deze wedstrijd.' }
  const thuis = relId(ploeg(m.homeTeam)?.club)
  const uit = relId(ploeg(m.awayTeam)?.club)
  const tegen = club === thuis ? uit : thuis
  const rechtstreeks = club === thuis
  const a = await payload.create({
    collection: 'verplaatsingsaanvragen',
    data: { match: matchId, aanvrager: club, tegenpartij: tegen, oorspronkelijk: m.date, voorgesteld: d.toISOString(), reden: reden.trim().slice(0, 1000), status: rechtstreeks ? 'wacht_federatie' : 'wacht_tegenpartij', aangevraagdDoor: Number(user.id) },
    overrideAccess: true,
  })
  await meld(payload, await clubStaf(payload, tegen, 'wedstrijden'), {
    titel: `🔁 Voorstel: ${titel(m)}`,
    tekst: `Naar ${formatDateTimeBE(d.toISOString())}. ${rechtstreeks ? 'Past dat niet? Laat het weten.' : 'Akkoord?'}`,
    url: '/club/verplaatsen',
  })
  if (rechtstreeks) await meld(payload, await federatieAccounts(payload), { titel: `🔁 Te beslissen: ${titel(m)}`, tekst: `Naar ${formatDateTimeBE(d.toISOString())}. ${reden.trim()}`, url: '/federatie/aanvragen' })
  return { ok: true, id: Number(a.id) }
}

export async function verplaatsingBeantwoorden(
  payload: Payload,
  user: AuthedUser,
  id: number,
  actie: 'akkoord' | 'weigeren' | 'bezwaar' | 'intrekken' | 'goedkeuren' | 'afwijzen',
  opmerking?: string | null,
): Promise<Uitkomst> {
  const a = await payload.findByID({ collection: 'verplaatsingsaanvragen', id, depth: 0, overrideAccess: true }).catch(() => null)
  if (!a) return { ok: false, status: 404, error: 'Aanvraag niet gevonden.' }
  const m = await wedstrijd(payload, relId(a.match)!)
  if (!m) return { ok: false, status: 404, error: 'Wedstrijd niet gevonden.' }
  const opm = opmerking?.trim().slice(0, 1000) || null
  const nu = new Date().toISOString()
  const club = Number(userClubId(user))
  const isClub = (c: unknown) => magInClub(user, 'wedstrijden') && relId(c) === club
  const fed = isFederationLevel(user)

  if (actie === 'bezwaar') {
    if (!isClub(a.tegenpartij)) return { ok: false, status: 403, error: 'Enkel de tegenpartij.' }
    if (a.status !== 'wacht_federatie') return { ok: false, status: 409, error: 'Deze aanvraag is al behandeld.' }
    if (!opm) return { ok: false, status: 400, error: 'Zeg kort waarom.' }
    await payload.update({ collection: 'verplaatsingsaanvragen', id, data: { tegenpartijOpmerking: opm }, overrideAccess: true })
    await meld(payload, [...(await federatieAccounts(payload)), ...(await clubStaf(payload, relId(a.aanvrager), 'wedstrijden'))], { titel: `✋ Past niet voor de tegenpartij: ${titel(m)}`, tekst: opm, url: `/match/${m.id}` })
    return { ok: true }
  }
  if (actie === 'akkoord' || actie === 'weigeren') {
    if (!isClub(a.tegenpartij) && !fed) return { ok: false, status: 403, error: 'Enkel de tegenpartij antwoordt.' }
    if (a.status !== 'wacht_tegenpartij') return { ok: false, status: 409, error: 'Deze aanvraag wacht niet (meer) op de tegenpartij.' }
    await payload.update({ collection: 'verplaatsingsaanvragen', id, data: { status: actie === 'akkoord' ? 'wacht_federatie' : 'geweigerd', tegenpartijOpmerking: opm, ...(actie === 'weigeren' ? { behandeldOp: nu } : {}) }, overrideAccess: true })
    await meld(payload, await clubStaf(payload, relId(a.aanvrager), 'wedstrijden'), {
      titel: actie === 'akkoord' ? `👍 Tegenpartij akkoord: ${titel(m)}` : `✋ Tegenpartij weigert: ${titel(m)}`,
      tekst: actie === 'akkoord' ? `De federatie beslist nu.${opm ? ` ${opm}` : ''}` : opm ?? 'De wedstrijd blijft op de geplande datum.',
      url: '/club/verplaatsen',
    })
    if (actie === 'akkoord') {
      await meld(payload, await federatieAccounts(payload), { titel: `🔁 Verplaatsing te beslissen: ${titel(m)}`, tekst: `Naar ${formatDateTimeBE(String(a.voorgesteld))}; beide clubs akkoord.`, url: '/federatie/aanvragen' })
    }
    return { ok: true }
  }
  if (actie === 'intrekken') {
    if (!isClub(a.aanvrager) && !fed) return { ok: false, status: 403, error: 'Enkel de aanvrager trekt in.' }
    if (a.status !== 'wacht_tegenpartij' && a.status !== 'wacht_federatie') return { ok: false, status: 409, error: 'Deze aanvraag is al behandeld.' }
    await payload.update({ collection: 'verplaatsingsaanvragen', id, data: { status: 'ingetrokken', behandeldOp: nu }, overrideAccess: true })
    await meld(payload, await clubStaf(payload, relId(a.tegenpartij), 'wedstrijden'), { titel: `Verplaatsing ingetrokken: ${titel(m)}`, tekst: 'De wedstrijd blijft op de geplande datum.', url: `/match/${m.id}` })
    return { ok: true }
  }
  if (!fed) return { ok: false, status: 403, error: 'Enkel de federatie beslist.' }
  if (a.status !== 'wacht_federatie' && a.status !== 'wacht_tegenpartij') return { ok: false, status: 409, error: 'Deze aanvraag is al behandeld.' }
  if (actie === 'afwijzen') {
    await payload.update({ collection: 'verplaatsingsaanvragen', id, data: { status: 'afgewezen', federatieOpmerking: opm, behandeldOp: nu }, overrideAccess: true })
    const staf = [...(await clubStaf(payload, relId(a.aanvrager), 'wedstrijden')), ...(await clubStaf(payload, relId(a.tegenpartij), 'wedstrijden'))]
    await meld(payload, staf, { titel: `❌ Verplaatsing afgewezen: ${titel(m)}`, tekst: opm ?? 'De wedstrijd blijft op de geplande datum.', url: '/club/verplaatsen' })
    return { ok: true }
  }
  // Een vooraf gemeld forfait vervalt bij een verplaatsing (RCVK item 34): de wedstrijd staat dan weer gepland.
  if (m.status !== 'scheduled' && !(await forfaitVervalt(payload, Number(m.id), 'de wedstrijd werd verplaatst'))) {
    return { ok: false, status: 409, error: 'De wedstrijd is niet meer gepland.' }
  }
  await payload.update({ collection: 'matches', id: m.id, data: { date: String(a.voorgesteld), afgelast: false }, overrideAccess: true })
  await payload.update({ collection: 'verplaatsingsaanvragen', id, data: { status: 'goedgekeurd', federatieOpmerking: opm, behandeldOp: nu }, overrideAccess: true })
  // Administratieve kosten voor de aanvragende club (RCVK item 33), als voorstel op het bord.
  await verplaatsingsKost(payload, id).catch(() => 0)
  const aanvragers = await clubStaf(payload, relId(a.aanvrager), 'wedstrijden')
  await meld(payload, aanvragers, { titel: `✅ Goedgekeurd: ${titel(m)}`, tekst: `Nieuw tijdstip: ${formatDateTimeBE(String(a.voorgesteld))}.${opm ? ` ${opm}` : ''}`, url: '/club/verplaatsen' })
  await meld(payload, (await betrokkenen(payload, m)).filter((u) => u !== Number(user.id) && !aanvragers.includes(u)), {
    titel: `🔁 Verplaatst: ${titel(m)}`,
    tekst: `Nieuw tijdstip: ${formatDateTimeBE(String(a.voorgesteld))} (was ${formatDateTimeBE(String(m.date))}). Scheidsrechter: kan je dan niet, laat het de federatie meteen weten.`,
    url: `/match/${m.id}`,
  })
  return { ok: true }
}

export type VerplaatsingRij = {
  id: number
  matchId: number
  titel: string
  oorspronkelijk: string | null
  voorgesteld: string
  reden: string
  status: string
  aanvragerId: number | null
  tegenpartijId: number | null
  tegenpartijOpmerking: string | null
  federatieOpmerking: string | null
}

export async function verplaatsingen(payload: Payload, where: Record<string, unknown>, limit = 100): Promise<VerplaatsingRij[]> {
  const res = await payload.find({ collection: 'verplaatsingsaanvragen', where: where as never, sort: '-createdAt', depth: 2, limit, overrideAccess: true })
  return res.docs.map((a) => {
    const m = a.match as unknown as Wedstrijd | null
    return {
      id: Number(a.id),
      matchId: relId(a.match)!,
      titel: m && typeof m === 'object' ? titel(m) : 'Wedstrijd',
      oorspronkelijk: (a.oorspronkelijk as string | null) ?? null,
      voorgesteld: String(a.voorgesteld),
      reden: String(a.reden),
      status: String(a.status),
      aanvragerId: relId(a.aanvrager),
      tegenpartijId: relId(a.tegenpartij),
      tegenpartijOpmerking: (a.tegenpartijOpmerking as string | null) ?? null,
      federatieOpmerking: (a.federatieOpmerking as string | null) ?? null,
    }
  })
}

export type Controle = { punten: { ok: boolean; tekst: string }[]; kost: number }

/** Past dit moment? Een veld vrij bij de thuisclub, en geen van beide ploegen speelt die dag al. */
export async function verplaatsingControle(payload: Payload, user: AuthedUser, matchId: number, voorgesteld: string): Promise<Controle | null> {
  const m = await wedstrijd(payload, matchId)
  const d = new Date(voorgesteld)
  if (!m || Number.isNaN(d.getTime()) || (eigenKlub(user, m) == null && !isFederationLevel(user))) return null
  const [thuis, uit] = [m.homeTeam, m.awayTeam].map((t) => ({ id: relId(t), club: relId(ploeg(t)?.club), naam: String(ploeg(t)?.name ?? '?') }))
  const { start, end } = brusselsDayBoundsUtc(dateStrBE(d))
  const res = await payload.find({
    collection: 'matches',
    where: {
      and: [
        { id: { not_equals: matchId } },
        { date: { greater_than_equal: start } },
        { date: { less_than: end } },
        { analyseOnly: { not_equals: true } },
        { afgelast: { not_equals: true } },
        { or: [{ 'homeTeam.club': { equals: thuis.club } }, ...[thuis.id, uit.id].flatMap((id): Where[] => [{ homeTeam: { equals: id } }, { awayTeam: { equals: id } }])] },
      ],
    },
    depth: 1,
    limit: 200,
    overrideAccess: true,
  })
  const dag = res.docs as unknown as Wedstrijd[]
  const punten: Controle['punten'] = []
  const club = thuis.club != null ? await payload.findByID({ collection: 'clubs', id: thuis.club, depth: 0, disableErrors: true, overrideAccess: true }) : null
  const opTerrein = [...dag.filter((x) => relId(ploeg(x.homeTeam)?.club) === thuis.club).map((x) => ({ matchId: Number(x.id), aftrap: new Date(String(x.date)).getTime() })), { matchId, aftrap: d.getTime() }]
  const vrij = ![...verdeelVelden(opTerrein, aantalVelden(club?.velden)).values()].some((v) => v.dubbel)
  punten.push({ ok: vrij, tekst: vrij ? 'Veld vrij' : 'Geen veld vrij' })
  for (const t of [thuis, uit]) {
    if (dag.some((x) => relId(x.homeTeam) === t.id || relId(x.awayTeam) === t.id)) punten.push({ ok: false, tekst: `${t.naam} speelt die dag al` })
  }
  const eigen = eigenKlub(user, m)
  return { punten, kost: eigen == null ? 0 : await verplaatsingsBedrag(payload, eigen === thuis.club ? m.homeTeam : m.awayTeam) }
}
