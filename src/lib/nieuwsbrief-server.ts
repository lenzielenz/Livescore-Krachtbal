import { randomBytes } from 'crypto'

import type { Payload, Where } from 'payload'

import { komendeActiviteiten } from './agenda-server'
import { competitionWhere } from './analyse-access'
import { withLock } from './async-mutex'
import { formatDateBE, formatTimeBE } from './datetime'
import { withDbLock } from './db-lock'
import { logoBron } from './logo-bron'
import { bevestigHtml, mailKlaar, type PartijMail, stuurMail, stuurPartij } from './mail'
import { buildScoreboards } from './match-engine'
import { relId } from './meldingen'
import { type Blok, type Brief, briefHtml, briefTekst, type Deel, heeftInhoud, isKleur, leesBlokken, leesMail, leesMails, UITLINK, type Wedstrijd, WEBLINK } from './nieuwsbrief'
import type { Redactie } from './redactie'
import { reeksNaam } from './reeksen'
import { nieuwId } from './vergadering'

// De nieuwsbrief, de serverkant: opmaken, versturen in stukken van 100, inschrijven met bevestiging en uitschrijven
// met één tik. Elke lijst is van één afzender: de federatie (club leeg) of een club.

const DAG = 86_400_000
export const FEDERATIE = 'Krachtbal (KVKBF)'

export type BriefRij = { id: number; onderwerp: string; status: 'concept' | 'bezig' | 'klaar'; op: string | null; aantal: number; van: string; vanClub: boolean }
export type BriefBewerk = BriefRij & { blokken: Blok[]; ontvangers: number }
export type BriefUitkomst = { ok: true; brief: BriefBewerk | null } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): BriefUitkomst => ({ ok: false, status, error })

type Doc = { id: number; club?: unknown; onderwerp: string; blokken?: unknown; status: BriefRij['status']; html?: string | null; platteTekst?: string | null; verstuurdOp?: string | null; aantal?: number | null }
const vanLijst = (club: number | null): Where => (club == null ? { club: { exists: false } } : { club: { equals: club } })
const mag = (r: Redactie, club: number | null) => (club == null ? r.fed : r.club === club)
const clubNaam = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? 'Club') : FEDERATIE)
const doc = async (payload: Payload, id: number) => (await payload.findByID({ collection: 'nieuwsbrieven', id, depth: 1, disableErrors: true, overrideAccess: true })) as unknown as Doc | null

const rijVan = (d: Doc): BriefRij => ({ id: Number(d.id), onderwerp: d.onderwerp, status: d.status, op: d.verstuurdOp ?? null, aantal: d.aantal ?? 0, van: clubNaam(d.club), vanClub: relId(d.club) != null })
const actief = (club: number | null): Where => ({ and: [vanLijst(club), { status: { equals: 'actief' } }] })
export const aantalAbonnees = async (payload: Payload, club: number | null) => (await payload.count({ collection: 'nieuwsbrief-abonnees', where: actief(club), overrideAccess: true })).totalDocs

async function vers(payload: Payload, id: number): Promise<BriefBewerk | null> {
  const d = await doc(payload, id)
  return d && { ...rijVan(d), blokken: leesBlokken(d.blokken), ontvangers: await aantalAbonnees(payload, relId(d.club)) }
}

/** Mijn brieven, de nieuwste eerst. */
export async function mijnBrieven(payload: Payload, r: Redactie): Promise<BriefRij[]> {
  const of = [...(r.fed ? [vanLijst(null)] : []), ...(r.club != null ? [vanLijst(r.club)] : [])]
  const res = await payload.find({ collection: 'nieuwsbrieven', where: { or: of }, sort: '-createdAt', depth: 1, limit: 100, select: { club: true, onderwerp: true, status: true, verstuurdOp: true, aantal: true }, overrideAccess: true })
  return (res.docs as unknown as Doc[]).map(rijVan)
}

export async function laadBrief(payload: Payload, r: Redactie, id: number): Promise<BriefBewerk | null> {
  const d = await doc(payload, id)
  return d && mag(r, relId(d.club)) ? vers(payload, id) : null
}

// ── Inhoud ──────────────────────────────────────────────────────────────────

async function wedstrijden(payload: Payload, club: number | null, soort: 'uitslagen' | 'wedstrijden', dagen: number, nu: number): Promise<Wedstrijd[]> {
  const [van, tot] = soort === 'uitslagen' ? [nu - dagen * DAG, nu] : [nu, nu + dagen * DAG]
  const ploegen = club == null ? null : (await payload.find({ collection: 'teams', where: { club: { equals: club } }, select: { name: true }, depth: 0, limit: 200, overrideAccess: true })).docs.map((t) => t.id)
  if (ploegen && !ploegen.length) return []
  const res = await payload.find({
    collection: 'matches',
    where: {
      and: [
        { date: { greater_than_equal: new Date(van).toISOString() } },
        { date: { less_than_equal: new Date(tot).toISOString() } },
        { status: { equals: soort === 'uitslagen' ? 'finished' : 'scheduled' } },
        { isDemo: { not_equals: true } },
        competitionWhere(),
        ...(ploegen ? [{ or: [{ homeTeam: { in: ploegen } }, { awayTeam: { in: ploegen } }] }] : []),
      ],
    },
    sort: 'date',
    depth: 1,
    limit: 30,
    overrideAccess: true,
  })
  const kaarten = soort === 'uitslagen' ? await buildScoreboards(payload, res.docs as unknown as Parameters<typeof buildScoreboards>[1]) : null
  const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '') : '')
  return res.docs.flatMap((m) => {
    const s = kaarten?.get(Number(m.id))?.score
    if (kaarten && !s) return []
    const dag = formatDateBE(String(m.date), { weekday: 'short', day: 'numeric', month: 'short' })
    return [{ thuis: naam(m.homeTeam), uit: naam(m.awayTeam), reeks: m.reeks ? reeksNaam(m.reeks) : '', wanneer: s ? dag : `${dag} ${formatTimeBE(String(m.date))}`, ...(s ? { score: `${s.home}-${s.away}` } : {}) }]
  })
}

/** De blokken ingevuld met wat er nu is. */
async function vulIn(payload: Payload, d: Doc, nu = Date.now()): Promise<Brief> {
  const club = d.club && typeof d.club === 'object' ? (d.club as { id: number; name?: string; colorPrimary?: string | null; logo?: unknown; logoUrl?: string | null }) : null
  const blokken = leesBlokken(d.blokken)
  const ids = blokken.flatMap((b) => (b.k === 'nieuws' ? [b.nieuws] : []))
  const nieuws = new Map(ids.length ? (await payload.find({ collection: 'news', where: { and: [{ id: { in: ids } }, { published: { equals: true } }] }, depth: 1, limit: ids.length, overrideAccess: true })).docs.map((n) => [Number(n.id), n]) : [])
  const delen: Deel[] = []
  for (const b of blokken) {
    if (b.k === 'tekst') delen.push({ k: 'tekst', t: b.t })
    else if (b.k === 'knop') delen.push({ k: 'knop', t: b.t, url: b.url })
    else if (b.k === 'nieuws') {
      const n = nieuws.get(b.nieuws)
      if (n) delen.push({ k: 'nieuws', titel: n.title, intro: n.excerpt ?? '', url: `/nieuws/${n.id}`, foto: n.coverImage && typeof n.coverImage === 'object' ? (n.coverImage.url ?? null) : null })
    } else if (b.k === 'agenda') {
      const l = await komendeActiviteiten(payload, club ? Number(club.id) : null, b.dagen)
      delen.push({ k: 'lijst', titel: 'Agenda', meer: '/agenda', rijen: l.map((a) => ({ thuis: a.titel, uit: '', reeks: a.plaats, wanneer: [formatDateBE(`${a.dag}T12:00:00Z`, { weekday: 'short', day: 'numeric', month: 'short' }), a.uur].filter(Boolean).join(' ') })) })
    } else delen.push({ k: 'lijst', titel: b.k === 'uitslagen' ? 'Uitslagen' : 'Volgende wedstrijden', rijen: await wedstrijden(payload, club ? Number(club.id) : null, b.k, b.dagen, nu), meer: club ? `/clubs/${club.id}` : '/live' })
  }
  const logo = club ? logoBron((club.logo && typeof club.logo === 'object' ? (club.logo as { url?: string }).url : null) ?? club.logoUrl) : '/icon-192.png'
  return { afzender: clubNaam(d.club), logo, kleur: isKleur(club?.colorPrimary) ? club.colorPrimary : '#1f5fbf', onderwerp: d.onderwerp, datum: formatDateBE(d.verstuurdOp ?? new Date(nu), { day: 'numeric', month: 'long', year: 'numeric' }), delen }
}

/** Het voorbeeld in de redactie, of het archief. Een concept ziet enkel wie eraan schrijft. */
export async function briefOnline(payload: Payload, r: Redactie | null, id: number, basis: string): Promise<{ html: string; onderwerp: string; van: string; op: string | null } | null> {
  const d = await doc(payload, id)
  if (!d) return null
  const af = d.status !== 'concept' && d.html
  if (!af && !(r && mag(r, relId(d.club)))) return null
  const html = (af ? d.html! : briefHtml(await vulIn(payload, d), basis)).replaceAll(WEBLINK, `${basis}/nieuwsbrief/${id}`).replaceAll(UITLINK, `${basis}/nieuwsbrief`)
  return { html, onderwerp: d.onderwerp, van: clubNaam(d.club), op: d.verstuurdOp ?? null }
}

export async function archief(payload: Payload): Promise<BriefRij[]> {
  const res = await payload.find({ collection: 'nieuwsbrieven', where: { status: { not_equals: 'concept' } }, sort: '-verstuurdOp', depth: 1, limit: 100, select: { club: true, onderwerp: true, status: true, verstuurdOp: true }, overrideAccess: true })
  return (res.docs as unknown as Doc[]).map(rijVan)
}

/** De lijsten waarop je kan inschrijven: de federatie, en elke club die al een brief maakte. */
export async function lijsten(payload: Payload): Promise<{ club: number; naam: string }[]> {
  const res = await payload.find({ collection: 'nieuwsbrieven', where: { and: [{ club: { exists: true } }, { status: { not_equals: 'concept' } }] }, depth: 1, limit: 500, pagination: false, select: { club: true }, overrideAccess: true })
  const clubs = new Map((res.docs as unknown as Doc[]).flatMap((d) => (relId(d.club) != null ? [[relId(d.club)!, clubNaam(d.club)] as const] : [])))
  return [{ club: 0, naam: FEDERATIE }, ...[...clubs].map(([club, naam]) => ({ club, naam })).sort((a, b) => a.naam.localeCompare(b.naam))]
}

// ── Opmaken en versturen ────────────────────────────────────────────────────

async function maak(payload: Payload, user: { id?: unknown }, r: Redactie, b: Record<string, unknown>): Promise<BriefUitkomst> {
  const club = b.van === 'club' || !r.fed ? r.club : null
  if (!mag(r, club)) return fout(403, 'Dit mag je niet.')
  const vorige = (await payload.find({ collection: 'nieuwsbrieven', where: { and: [vanLijst(club), { status: { not_equals: 'concept' } }] }, sort: '-verstuurdOp', limit: 1, depth: 0, overrideAccess: true })).docs[0]
  const sinds = Math.max(Date.now() - 45 * DAG, vorige?.verstuurdOp ? Date.parse(vorige.verstuurdOp) : 0)
  const nieuws = await payload.find({ collection: 'news', where: { and: [{ published: { equals: true } }, vanLijst(club), { publishedAt: { greater_than: new Date(sinds).toISOString() } }] }, sort: '-publishedAt', limit: 4, depth: 0, overrideAccess: true })
  const blokken: Blok[] = [
    { id: nieuwId(), k: 'tekst', t: '' },
    ...nieuws.docs.map((n) => ({ id: nieuwId(), k: 'nieuws' as const, nieuws: Number(n.id) })),
    { id: nieuwId(), k: 'uitslagen', dagen: 7 },
    { id: nieuwId(), k: 'wedstrijden', dagen: 7 },
    { id: nieuwId(), k: 'agenda', dagen: 60 },
  ]
  const d = await payload.create({ collection: 'nieuwsbrieven', data: { club, onderwerp: `Nieuwsbrief ${formatDateBE(new Date(), { month: 'long', year: 'numeric' })}`, blokken, status: 'concept', door: relId(user.id) }, overrideAccess: true })
  return { ok: true, brief: await vers(payload, Number(d.id)) }
}

/** Alles wat de redactie met een brief doet. `null` = ongeldige aanvraag. */
export async function briefDoen(payload: Payload, user: { id?: unknown; email?: unknown }, r: Redactie, b: Record<string, unknown>, basis: string): Promise<BriefUitkomst | null> {
  if (b.actie === 'maak') return maak(payload, user, r, b)
  const id = relId(b.id)
  const d = id == null ? null : await doc(payload, id)
  if (!d || !mag(r, relId(d.club))) return fout(404, 'Deze nieuwsbrief bestaat niet meer.')
  const concept = d.status === 'concept'

  switch (b.actie) {
    case 'bewaar': {
      if (!concept) return fout(409, 'Deze nieuwsbrief is al verstuurd.')
      const onderwerp = String(b.onderwerp ?? '').trim().slice(0, 140)
      if (!onderwerp) return fout(400, 'Geef een onderwerp.')
      await payload.update({ collection: 'nieuwsbrieven', id: d.id, data: { onderwerp, blokken: leesBlokken(b.blokken) }, depth: 0, overrideAccess: true })
      return { ok: true, brief: await vers(payload, d.id) }
    }
    case 'weg':
      // Wat vertrokken is, blijft in het archief: de link staat in de mails.
      if (!concept) return fout(409, 'Een verstuurde nieuwsbrief kan je niet verwijderen.')
      await payload.delete({ collection: 'nieuwsbrieven', id: d.id, overrideAccess: true })
      return { ok: true, brief: null }
    case 'proef': {
      const aan = leesMail(user.email)
      if (!aan) return fout(400, 'Je account heeft geen e-mailadres.')
      if (!mailKlaar()) return fout(503, 'Mail is nog niet gekoppeld.')
      const o = await briefOnline(payload, r, d.id, basis)
      return (await stuurMail({ aan, onderwerp: `[Proef] ${d.onderwerp}`, html: o!.html })).verstuurd ? { ok: true, brief: await vers(payload, d.id) } : fout(502, 'De mail kon niet vertrekken. Probeer opnieuw.')
    }
    case 'online':
    case 'verstuur': {
      const mail = b.actie === 'verstuur'
      if (mail && !mailKlaar()) return fout(503, 'Mail is nog niet gekoppeld.')
      if (concept) {
        const klaar = await vertrek(payload, d.id, mail, basis)
        if (klaar) return klaar
      }
      if (mail) {
        const s = await verstuurDeel(payload, d.id, basis)
        if (s) return fout(502, s)
      }
      return { ok: true, brief: await vers(payload, d.id) }
    }
  }
  return null
}

const opSlot = <T>(payload: Payload, id: number, fn: () => Promise<T>) => withLock(`nieuwsbrief:${id}`, () => withDbLock(payload, 'nieuwsbrief', id, fn))

/** De inhoud vastzetten: vanaf nu is dit de brief. Geeft een fout als er niets in staat. */
const vertrek = (payload: Payload, id: number, mail: boolean, basis: string): Promise<BriefUitkomst | null> =>
  opSlot(payload, id, async () => {
    const d = await doc(payload, id)
    if (!d || d.status !== 'concept') return null
    const brief = await vulIn(payload, { ...d, verstuurdOp: new Date().toISOString() })
    if (!heeftInhoud(brief.delen)) return fout(409, 'Er staat nog niets in deze nieuwsbrief.')
    const online = `${basis}/nieuwsbrief/${id}`
    await payload.update({
      collection: 'nieuwsbrieven',
      id,
      data: { status: mail ? 'bezig' : 'klaar', html: briefHtml(brief, basis).replaceAll(WEBLINK, online), platteTekst: briefTekst(brief, basis), verstuurdOp: new Date().toISOString(), aantal: 0 },
      depth: 0,
      overrideAccess: true,
    })
    return null
  })

const PER_KEER = 5

/** Het volgende stuk versturen (hoogstens 500 mails). Geeft een foutmelding terug, of null als het lukte. */
export const verstuurDeel = (payload: Payload, id: number, basis: string): Promise<string | null> =>
  opSlot(payload, id, async () => {
    const d = await doc(payload, id)
    if (!d || d.status !== 'bezig' || !d.html) return null
    const club = relId(d.club)
    const antwoordAan = leesMail(club == null ? ((await payload.findGlobal({ slug: 'secretariaat', depth: 0 })).email ?? 'info@krachtbal.be') : (d.club as { email?: unknown }).email)
    let aantal = d.aantal ?? 0
    for (let i = 0; i < PER_KEER; i++) {
      const { docs } = await payload.find({ collection: 'nieuwsbrief-abonnees', where: { and: [actief(club), { or: [{ laatste: { exists: false } }, { laatste: { not_equals: id } }] }] }, sort: 'id', limit: 100, depth: 0, overrideAccess: true })
      if (!docs.length) {
        await payload.update({ collection: 'nieuwsbrieven', id, data: { status: 'klaar' }, depth: 0, overrideAccess: true })
        return null
      }
      const mails: PartijMail[] = docs.map((a) => {
        const uit = `${basis}/nieuwsbrief/uit?t=${a.token}`
        return { aan: a.email, onderwerp: d.onderwerp, html: d.html!.replaceAll(UITLINK, uit), tekst: (d.platteTekst ?? '').replaceAll(UITLINK, uit), uitschrijven: `${basis}/api/nieuwsbrief/uit?t=${a.token}` }
      })
      const stuur = (deel: PartijMail[], sleutel: string) => stuurPartij(clubNaam(d.club), antwoordAan, deel, `nieuwsbrief-${id}-${sleutel}`)
      let r = await stuur(mails, `${docs[0]!.id}-${docs.at(-1)!.id}-${docs.length}`)
      let gelukt = docs.length
      if (!r.ok && r.reden === 'ongeldig') {
        // Eén fout adres houdt de hele partij tegen: dan elk apart, en het foute overslaan.
        gelukt = 0
        for (const [n, m] of mails.entries()) {
          r = await stuur([m], String(docs[n]!.id))
          if (r.ok) gelukt++
          else if (r.reden !== 'ongeldig') break
        }
        if (r.ok || r.reden === 'ongeldig') r = { ok: true, ids: [] }
      }
      if (!r.ok) return r.reden === 'limiet' ? 'De daglimiet van de mail is bereikt. De rest vertrekt morgen vanzelf.' : 'De mail hapert. Tik op Verder om door te gaan.'
      await payload.update({ collection: 'nieuwsbrief-abonnees', where: { id: { in: docs.map((a) => a.id) } }, data: { laatste: id }, depth: 0, overrideAccess: true })
      aantal += gelukt
      await payload.update({ collection: 'nieuwsbrieven', id, data: { aantal }, depth: 0, overrideAccess: true })
    }
    return null
  })

/** Elke dag: verder met wat bleef liggen, en inschrijvingen opruimen die nooit bevestigd werden. */
export async function nieuwsbrievenDagelijks(payload: Payload, basis: string): Promise<number> {
  await payload.delete({ collection: 'nieuwsbrief-abonnees', where: { and: [{ status: { equals: 'wacht' } }, { sinds: { less_than: new Date(Date.now() - 7 * DAG).toISOString() } }] }, overrideAccess: true })
  if (!mailKlaar()) return 0
  const open = await payload.find({ collection: 'nieuwsbrieven', where: { status: { equals: 'bezig' } }, select: { onderwerp: true }, depth: 0, limit: 10, overrideAccess: true })
  for (const d of open.docs) {
    for (let i = 0; i < 20; i++) {
      if (await verstuurDeel(payload, Number(d.id), basis)) break
      if ((await payload.findByID({ collection: 'nieuwsbrieven', id: d.id, depth: 0, overrideAccess: true })).status !== 'bezig') break
    }
  }
  return open.docs.length
}

// ── Abonnees ────────────────────────────────────────────────────────────────

const sleutelVan = (club: number | null, email: string) => `${club ?? 0}:${email}`
const zoek = async (payload: Payload, waar: Where) => (await payload.find({ collection: 'nieuwsbrief-abonnees', where: waar, limit: 1, depth: 1, overrideAccess: true })).docs[0]

/**
 * Inschrijven. Met een account en je eigen adres meteen; anders pas na een klik in de mail. Het antwoord verraadt
 * nooit of een adres al op de lijst staat.
 */
export async function inschrijven(payload: Payload, user: { email?: unknown } | null, v: { email: unknown; club: unknown }, basis: string): Promise<{ ok: true; klaar: boolean } | { ok: false; status: number; error: string }> {
  const email = leesMail(v.email)
  if (!email) return { ok: false, status: 400, error: 'Dit e-mailadres klopt niet.' }
  const lijst = (await lijsten(payload)).find((l) => l.club === Number(v.club))
  if (!lijst) return { ok: false, status: 400, error: 'Kies een nieuwsbrief.' }
  const club = lijst.club || null
  const eigen = user != null && leesMail(user.email) === email
  if (!eigen && !mailKlaar()) return { ok: false, status: 503, error: 'Log in om je in te schrijven.' }
  return withLock(`abonnee:${sleutelVan(club, email)}`, async () => {
    const was = await zoek(payload, { sleutel: { equals: sleutelVan(club, email) } })
    const nu = new Date().toISOString()
    if (eigen) {
      if (was?.status !== 'actief') await bewaar(payload, was?.id, { club, email, status: 'actief', bron: 'account', sinds: nu })
      return { ok: true, klaar: true }
    }
    // Al ingeschreven, of net gemaild: geen nieuwe mail. Zo kan niemand een ander bestoken.
    if (was && (was.status === 'actief' || (was.status === 'wacht' && Date.parse(was.sinds ?? '') > Date.now() - 10 * 60_000))) return { ok: true, klaar: false }
    const token = nieuwToken()
    await bewaar(payload, was?.id, { club, email, status: 'wacht', bron: 'site', sinds: nu, token })
    const { verstuurd } = await stuurMail({ aan: email, onderwerp: 'Bevestig je inschrijving', html: bevestigHtml(lijst.naam, `${basis}/nieuwsbrief/bevestig?t=${token}`) })
    return verstuurd ? { ok: true, klaar: false } : { ok: false, status: 502, error: 'De mail kon niet vertrekken. Probeer straks opnieuw.' }
  })
}

const nieuwToken = () => randomBytes(24).toString('base64url')
async function bewaar(payload: Payload, id: number | undefined, v: { club: number | null; email: string; status: 'wacht' | 'actief'; bron: string; sinds: string; token?: string }) {
  if (id != null) await payload.update({ collection: 'nieuwsbrief-abonnees', id, data: { status: v.status, bron: v.bron, sinds: v.sinds, ...(v.token ? { token: v.token } : {}) }, overrideAccess: true })
  else await payload.create({ collection: 'nieuwsbrief-abonnees', data: { ...v, sleutel: sleutelVan(v.club, v.email), token: v.token ?? nieuwToken() }, overrideAccess: true })
}

const TOKEN = /^[\w-]{32}$/
export async function abonneeVan(payload: Payload, token: unknown): Promise<{ id: number; email: string; van: string; status: string } | null> {
  const a = typeof token === 'string' && TOKEN.test(token) ? await zoek(payload, { token: { equals: token } }) : undefined
  return a ? { id: Number(a.id), email: a.email, van: clubNaam(a.club), status: a.status } : null
}

/** Bevestigen of uitschrijven met de geheime link. Uitschrijven lukt altijd, ook de tweede keer. */
export async function abonneeZet(payload: Payload, token: unknown, status: 'actief' | 'uit'): Promise<boolean> {
  const a = await abonneeVan(payload, token)
  if (!a) return false
  if (a.status !== status) await payload.update({ collection: 'nieuwsbrief-abonnees', id: a.id, data: { status, sinds: new Date().toISOString() }, overrideAccess: true })
  return true
}

export type AbonneeRij = { id: number; email: string; sinds: string | null }
export async function abonneeLijst(payload: Payload, club: number | null): Promise<AbonneeRij[]> {
  const res = await payload.find({ collection: 'nieuwsbrief-abonnees', where: actief(club), sort: 'email', limit: 0, pagination: false, depth: 0, select: { email: true, sinds: true }, overrideAccess: true })
  return res.docs.map((a) => ({ id: Number(a.id), email: a.email, sinds: a.sinds ?? null }))
}

/** Bestaande adressen overnemen, of er een weghalen. Wie zich ooit uitschreef, komt er zo niet terug bij. */
export async function abonneesDoen(payload: Payload, r: Redactie, b: Record<string, unknown>): Promise<{ ok: true; nieuw: number } | { ok: false; status: number; error: string } | null> {
  const club = b.van === 'club' || !r.fed ? r.club : null
  if (!mag(r, club)) return { ok: false, status: 403, error: 'Dit mag je niet.' }
  if (b.actie === 'weg') {
    const a = await zoek(payload, { and: [{ id: { equals: relId(b.id) ?? -1 } }, vanLijst(club)] })
    if (a) await payload.update({ collection: 'nieuwsbrief-abonnees', id: a.id, data: { status: 'uit', sinds: new Date().toISOString() }, overrideAccess: true })
    return { ok: true, nieuw: 0 }
  }
  if (b.actie !== 'erbij') return null
  if (b.zelfGevraagd !== true) return { ok: false, status: 400, error: 'Voeg enkel adressen toe van wie de nieuwsbrief zelf vroeg.' }
  const mails = leesMails(String(b.tekst ?? '').slice(0, 200_000)).slice(0, 5000)
  if (!mails.length) return { ok: false, status: 400, error: 'Geen e-mailadressen gevonden.' }
  const al = new Set((await payload.find({ collection: 'nieuwsbrief-abonnees', where: { sleutel: { in: mails.map((m) => sleutelVan(club, m)) } }, select: { email: true }, depth: 0, limit: mails.length, pagination: false, overrideAccess: true })).docs.map((a) => a.email))
  let nieuw = 0
  for (const email of mails) {
    if (al.has(email)) continue
    await bewaar(payload, undefined, { club, email, status: 'actief', bron: 'lijst', sinds: new Date().toISOString() }).then(() => nieuw++, () => null)
  }
  return { ok: true, nieuw }
}

/** Een account verwijderd: zijn adres gaat van elke lijst. */
export async function abonneeWissen(payload: Payload, email: unknown): Promise<void> {
  const m = leesMail(email)
  if (m) await payload.delete({ collection: 'nieuwsbrief-abonnees', where: { email: { equals: m } }, overrideAccess: true })
}
