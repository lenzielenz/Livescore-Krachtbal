import type { Payload, Where } from 'payload'

import { AGENDA_NAAM, AGENDA_SOORTEN, type AgendaSoort, INSCHRIJVEN, type Inschrijven, type Inschrijving, isOpen, isUur, leesAantallen, leesInstap, plaatsen, sluitDag, telPloegen, verdeel } from './agenda'
import { withLock } from './async-mutex'
import { dateStrBE, formatDateBE, shiftDateStr } from './datetime'
import { withDbLock } from './db-lock'
import { haalFederatiePagina } from './federatie-fetch'
import { clubStaf, meld, meldEenmalig, relId } from './meldingen'
import { type Redactie, redactieVan } from './redactie'
import { isDag } from './sr-beschikbaarheid'
import { veiligAdres } from './tekst-html'
import type { Uitkomst } from './wie-komt'

// De agenda, de serverkant. De federatie beheert haar activiteiten, een club de hare. Met ploegen inschrijven doet de
// clubstaf (één inschrijving per club), als persoon wie een account heeft. Wie erbij is en wie wacht, volgt uit de
// volgorde (lib/agenda.ts verdeel) en wordt niet bewaard.

type Doc = {
  id: number
  soort: AgendaSoort
  club?: unknown
  titel: string
  dag: string
  uur?: string | null
  tot?: string | null
  plaats?: string | null
  info?: string | null
  link?: string | null
  inschrijven: Inschrijven
  sluit?: string | null
  max?: number | null
  prijs?: number | null
  afgelast?: boolean | null
  bron?: string | null
  weg?: boolean | null
}
type InDoc = { id: number; activiteit: unknown; club?: unknown; user?: unknown; naam: string; aantallen?: unknown; personen?: number | null; opmerking?: string | null }

export type AgendaItem = {
  id: number
  soort: AgendaSoort
  club: string | null
  vanClub: boolean
  titel: string
  dag: string
  uur: string | null
  tot: string | null
  plaats: string
  info: string
  link: string | null
  inschrijven: Inschrijven
  sluit: string
  eigenSluit: string | null
  max: number | null
  prijs: number | null
  afgelast: boolean
  open: boolean
  bezet: number
  /** Wie met ploegen komt: publiek, want andere clubs willen het weten. Personen ziet enkel de organisator. */
  clubs: { naam: string; ploegen: number }[]
  mijn: (Inschrijving & { wacht: boolean }) | null
  /** Kan ik (als staf of als persoon) hier inschrijven? */
  kan: boolean
  mag: boolean
  lijst: (Inschrijving & { wacht: boolean })[] | null
}

const magA = (r: Redactie | null, club: number | null) => r != null && (club == null ? r.fed : r.club === club)
const inVan = (d: InDoc): Inschrijving => ({ id: Number(d.id), naam: d.naam, clubId: relId(d.club), aantallen: leesAantallen(d.aantallen), personen: d.personen ?? 1, opmerking: d.opmerking ?? '' })
const inschrijvingen = async (payload: Payload, waar: Where) => (await payload.find({ collection: 'activiteit-inschrijvingen', where: waar, sort: ['createdAt', 'id'], depth: 0, limit: 5000, pagination: false, overrideAccess: true })).docs as unknown as InDoc[]
const sleutel = (id: number, wie: { club: number } | { user: number }) => ('club' in wie ? `${id}:c${wie.club}` : `${id}:u${wie.user}`)

function item(d: Doc, inn: InDoc[], user: unknown, r: Redactie | null, vandaag: string): AgendaItem {
  const club = relId(d.club)
  const mag = magA(r, club)
  const alle = inn.map(inVan)
  const max = d.max ?? null
  const v = verdeel(alle, d.inschrijven, max)
  const wacht = new Set(v.wacht.map((i) => i.id))
  const mij = relId((user as { id?: unknown } | null)?.id)
  const mijnId = d.inschrijven === 'ploegen' ? inn.find((i) => r?.club != null && relId(i.club) === r.club)?.id : inn.find((i) => mij != null && relId(i.user) === mij)?.id
  const mijn = alle.find((i) => i.id === Number(mijnId))
  return {
    id: Number(d.id),
    soort: d.soort,
    club: d.club && typeof d.club === 'object' ? String((d.club as { name?: unknown }).name ?? '') : null,
    vanClub: club != null,
    titel: d.titel,
    dag: d.dag,
    uur: d.uur || null,
    tot: d.tot || null,
    plaats: d.plaats ?? '',
    info: d.info ?? '',
    link: veiligAdres(d.link),
    inschrijven: d.inschrijven,
    sluit: sluitDag({ ...d, sluit: d.sluit ?? null }),
    eigenSluit: d.sluit ?? null,
    max,
    prijs: d.prijs ?? null,
    afgelast: Boolean(d.afgelast),
    open: isOpen({ ...d, sluit: d.sluit ?? null, afgelast: Boolean(d.afgelast) }, vandaag),
    bezet: v.bezet,
    clubs: d.inschrijven === 'ploegen' ? v.ja.map((i) => ({ naam: i.naam, ploegen: telPloegen(i.aantallen) })) : [],
    mijn: mijn ? { ...mijn, wacht: wacht.has(mijn.id) } : null,
    kan: d.inschrijven === 'ploegen' ? r?.club != null : d.inschrijven === 'personen' && mij != null,
    mag,
    lijst: mag ? alle.map((i) => ({ ...i, wacht: wacht.has(i.id) })) : null,
  }
}

/** Alles vanaf vandaag; wie beheert, ziet ook de voorbije 60 dagen (om de lijst nog te kunnen nakijken). */
export async function laadAgenda(payload: Payload, user: unknown, vandaag = dateStrBE()): Promise<AgendaItem[]> {
  const r = user ? redactieVan(user, 'bestuur') : null
  const res = await payload.find({ collection: 'activiteiten', where: { dag: { greater_than_equal: r ? shiftDateStr(vandaag, -60) : vandaag }, weg: { not_equals: true } }, sort: ['dag', 'uur'], depth: 1, limit: 400, pagination: false, overrideAccess: true })
  const docs = (res.docs as unknown as Doc[]).filter((d) => d.dag >= vandaag || magA(r, relId(d.club)))
  const inn = docs.length ? await inschrijvingen(payload, { activiteit: { in: docs.map((d) => d.id) } }) : []
  return docs.map((d) => item(d, inn.filter((i) => relId(i.activiteit) === Number(d.id)), user, r, vandaag))
}

export async function laadActiviteit(payload: Payload, id: number): Promise<Doc | null> {
  const d = (await payload.findByID({ collection: 'activiteiten', id, depth: 1, disableErrors: true, overrideAccess: true })) as unknown as Doc | null
  return d?.weg ? null : d
}

/** De eerstvolgende activiteiten, voor de nieuwsbrief. */
export async function komendeActiviteiten(payload: Payload, club: number | null, dagen: number): Promise<{ titel: string; plaats: string; dag: string; uur: string | null }[]> {
  const nu = dateStrBE()
  const res = await payload.find({ collection: 'activiteiten', where: { and: [{ dag: { greater_than_equal: nu } }, { dag: { less_than_equal: shiftDateStr(nu, dagen) } }, { afgelast: { not_equals: true } }, { weg: { not_equals: true } }, club == null ? { club: { exists: false } } : { or: [{ club: { equals: club } }, { club: { exists: false } }] }] }, sort: ['dag', 'uur'], limit: 12, depth: 0, overrideAccess: true })
  return res.docs.map((d) => ({ titel: d.titel, plaats: d.plaats ?? '', dag: d.dag, uur: d.uur || null }))
}

const tekst = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
const dagNl = (dag: string) => formatDateBE(`${dag}T12:00:00Z`, { weekday: 'long', day: 'numeric', month: 'long' })

/** De accounts achter inschrijvingen: de staf van de club, of de persoon zelf. */
async function accounts(payload: Payload, lijst: InDoc[]): Promise<number[]> {
  const uit: number[] = []
  for (const i of lijst) {
    if (relId(i.user) != null) uit.push(relId(i.user)!)
    else uit.push(...(await clubStaf(payload, relId(i.club), 'bestuur')))
  }
  return [...new Set(uit)]
}

/** Alles wat je met de agenda doet. `null` = ongeldige aanvraag. */
export async function agendaDoen(payload: Payload, user: { id: unknown; name?: unknown; email?: unknown }, b: Record<string, unknown>, vandaag = dateStrBE()): Promise<Uitkomst | null> {
  const r = redactieVan(user, 'bestuur')
  if (b.actie === 'bewaar' && !b.id) {
    const club = b.van === 'club' || !r?.fed ? (r?.club ?? null) : null
    if (!magA(r, club)) return { ok: false, status: 403, error: 'Dit mag je niet.' }
    const v = velden(b)
    if (!v.ok) return v
    await payload.create({ collection: 'activiteiten', data: { ...v.data, club }, overrideAccess: true })
    return { ok: true }
  }
  const id = relId(b.id)
  if (id == null) return null
  return withLock(`agenda:${id}`, () =>
    withDbLock(payload, 'agenda', id, async (): Promise<Uitkomst | null> => {
      const d = await laadActiviteit(payload, id)
      if (!d) return { ok: false, status: 404, error: 'Deze activiteit bestaat niet meer.' }
      const mag = magA(r, relId(d.club))
      const inn = await inschrijvingen(payload, { activiteit: { equals: id } })
      const naar = `/agenda#a${id}`
      const meldAllen = async (titel: string, info: string) => meld(payload, await accounts(payload, inn), { titel, tekst: info, url: '/agenda' }).catch(() => 0)

      if (b.actie === 'bewaar' || b.actie === 'weg' || b.actie === 'afgelast') {
        if (!mag) return { ok: false, status: 403, error: 'Dit mag je niet.' }
        const komt = d.dag >= vandaag && !d.afgelast
        if (b.actie === 'weg') {
          if (komt) await meldAllen(`❌ Gaat niet door: ${d.titel}`, dagNl(d.dag))
          if (d.bron) {
            await payload.update({ collection: 'activiteiten', id, data: { weg: true }, overrideAccess: true })
            await payload.delete({ collection: 'activiteit-inschrijvingen', where: { activiteit: { equals: id } }, overrideAccess: true })
          } else await payload.delete({ collection: 'activiteiten', id, overrideAccess: true })
          return { ok: true }
        }
        if (b.actie === 'afgelast') {
          const afgelast = b.afgelast !== false
          await payload.update({ collection: 'activiteiten', id, data: { afgelast }, overrideAccess: true })
          if (afgelast ? komt : d.afgelast && d.dag >= vandaag) await meldAllen(afgelast ? `❌ Gaat niet door: ${d.titel}` : `✅ Gaat toch door: ${d.titel}`, dagNl(d.dag))
          return { ok: true }
        }
        const v = velden(b)
        if (!v.ok) return v
        // Een lijst met ploegen wordt geen lijst met personen: eerst moeten de inschrijvingen weg.
        if (inn.length && v.data.inschrijven !== d.inschrijven) return { ok: false, status: 409, error: 'Er zijn al inschrijvingen. De manier van inschrijven kan niet meer wijzigen.' }
        await payload.update({ collection: 'activiteiten', id, data: v.data, overrideAccess: true })
        if (komt && (v.data.dag !== d.dag || v.data.uur !== (d.uur || null) || v.data.plaats !== (d.plaats ?? ''))) await meldAllen(`🗓️ Gewijzigd: ${v.data.titel}`, [dagNl(v.data.dag), v.data.uur, v.data.plaats].filter(Boolean).join(' · '))
        return { ok: true }
      }

      // ── In- en uitschrijven ──
      const mij = relId(user.id)!
      const wie: { club: number } | { user: number } | null = d.inschrijven === 'ploegen' ? (r?.club != null ? { club: r.club } : null) : d.inschrijven === 'personen' ? { user: mij } : null
      const voor = verdeel(inn.map(inVan), d.inschrijven, d.max ?? null)
      const doorgeschoven = async () => {
        const nu = await inschrijvingen(payload, { activiteit: { equals: id } })
        const ja = new Set(verdeel(nu.map(inVan), d.inschrijven, d.max ?? null).ja.map((i) => i.id))
        const blij = nu.filter((i) => ja.has(Number(i.id)) && voor.wacht.some((w) => w.id === Number(i.id)))
        if (blij.length) await meld(payload, await accounts(payload, blij), { titel: `✅ Je bent erbij: ${d.titel}`, tekst: `Er kwam plaats vrij. ${dagNl(d.dag)}`, url: naar }).catch(() => 0)
      }

      if (b.actie === 'uitschrijf' || b.actie === 'haalweg') {
        const doel = b.actie === 'haalweg' ? (mag ? inn.find((i) => Number(i.id) === relId(b.inschrijving)) : undefined) : wie && inn.find((i) => ('club' in wie ? relId(i.club) === wie.club : relId(i.user) === wie.user))
        if (!doel) return { ok: false, status: 404, error: 'Deze inschrijving is er niet meer.' }
        if (b.actie === 'uitschrijf' && d.dag < vandaag) return { ok: false, status: 409, error: 'Deze activiteit is voorbij.' }
        await payload.delete({ collection: 'activiteit-inschrijvingen', id: Number(doel.id), overrideAccess: true })
        await doorgeschoven()
        return { ok: true }
      }
      if (b.actie !== 'inschrijf') return null
      if (!wie) return { ok: false, status: 403, error: d.inschrijven === 'ploegen' ? 'Je club schrijft hiervoor in.' : 'Hiervoor kan je niet inschrijven.' }
      if (!isOpen({ ...d, sluit: d.sluit ?? null, afgelast: Boolean(d.afgelast) }, vandaag)) return { ok: false, status: 409, error: 'Inschrijven kan niet meer.' }
      const aantallen = leesAantallen(b.aantallen)
      if (d.inschrijven === 'ploegen' && !telPloegen(aantallen)) return { ok: false, status: 400, error: 'Kies minstens één ploeg.' }
      const personen = d.soort === 'opleiding' ? 1 : Math.min(20, Math.max(1, Math.round(Number(b.personen)) || 1))
      const naam = 'club' in wie ? String((await payload.findByID({ collection: 'clubs', id: wie.club, depth: 0, overrideAccess: true })).name) : tekst(b.naam, 80) || tekst(user.name, 80) || String(user.email ?? '').split('@')[0]!
      const data = { naam, aantallen: d.inschrijven === 'ploegen' ? aantallen : null, personen: d.inschrijven === 'ploegen' ? 1 : personen, opmerking: tekst(b.opmerking, 200) }
      const s = sleutel(id, wie)
      const was = inn.find((i) => ('club' in wie ? relId(i.club) === wie.club : relId(i.user) === wie.user))
      if (!was) {
        await payload.create({ collection: 'activiteit-inschrijvingen', data: { ...data, sleutel: s, activiteit: id, ...('club' in wie ? { club: wie.club } : { user: wie.user }) }, overrideAccess: true })
        return { ok: true }
      }
      // Meer ploegen dan voordien terwijl het vol is: je houdt je plaats, maar niet voor de extra ploegen.
      const nieuw = { ...inVan(was), aantallen, personen }
      const erBij = voor.ja.some((i) => i.id === Number(was.id))
      if (erBij && d.max != null && voor.bezet - plaatsen(inVan(was), d.inschrijven) + plaatsen(nieuw, d.inschrijven) > d.max) return { ok: false, status: 409, error: 'Er is geen plaats meer voor zoveel.' }
      await payload.update({ collection: 'activiteit-inschrijvingen', id: was.id, data, overrideAccess: true })
      await doorgeschoven()
      return { ok: true }
    }),
  )
}

function velden(b: Record<string, unknown>) {
  const nee = (error: string) => ({ ok: false as const, status: 400, error })
  const soort = AGENDA_SOORTEN.find((s) => s === b.soort)
  const inschrijven = INSCHRIJVEN.find((s) => s === b.inschrijven)
  if (!soort || !inschrijven) return nee('Ongeldige aanvraag.')
  if (!isDag(b.dag)) return nee('Kies een dag.')
  const plaats = tekst(b.plaats, 120)
  const titel = tekst(b.titel, 100) || (soort === 'instap' && plaats ? `${AGENDA_NAAM.instap[0]} ${plaats}` : '')
  if (!titel) return nee('Geef een titel.')
  const uur = isUur(b.uur) ? b.uur : null
  const sluit = isDag(b.sluit) ? b.sluit : null
  if (sluit && sluit > b.dag) return nee('Inschrijven stopt ten laatste op de dag zelf.')
  const link = tekst(b.link, 500)
  if (link && !veiligAdres(link)) return nee('Deze link klopt niet.')
  const getal = (v: unknown, max: number) => (v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : null)
  return {
    ok: true as const,
    data: { soort, titel, dag: b.dag, uur, tot: uur && isUur(b.tot) ? b.tot : null, plaats, info: String(b.info ?? '').replace(/\r/g, '').trim().slice(0, 5000), link: link || null, inschrijven, sluit, max: Math.round(getal(b.max, 10_000) ?? 0) || null, prijs: getal(b.prijs, 10_000) },
  }
}

type Haal = (url: string) => Promise<{ html: string; status: number }>

/** De instaptornooien van krachtbal.be erbij. Wat er al staat, blijft zoals het hier aangepast werd. */
export async function instapOvernemen(payload: Payload, haal: Haal = haalFederatiePagina): Promise<{ nieuw: number; samen: number }> {
  const r = await haal('https://www.krachtbal.be/instaptornooien.php').catch(() => null)
  if (!r || r.status !== 200) throw new Error('krachtbal.be antwoordt niet. Probeer straks opnieuw.')
  const l = leesInstap(r.html)
  return withDbLock(payload, 'documentImport', 2, async () => {
    const al = l.length ? new Set((await payload.find({ collection: 'activiteiten', where: { bron: { in: l.map((x) => x.bron) } }, select: { bron: true }, depth: 0, limit: l.length, overrideAccess: true })).docs.map((d) => d.bron)) : new Set()
    let nieuw = 0
    for (const x of l) {
      if (al.has(x.bron)) continue
      await payload.create({ collection: 'activiteiten', data: { soort: 'instap', titel: `Instaptornooi ${x.plaats}`, dag: x.dag, plaats: x.plaats, link: x.link, inschrijven: 'ploegen', bron: x.bron }, overrideAccess: true })
      nieuw++
    }
    return { nieuw, samen: l.length }
  })
}

/** Elke dag: morgen iets? Dan een herinnering. En nieuwe tornooien van krachtbal.be, als de federatie ze ooit overnam. */
export async function agendaDagelijks(payload: Payload, vandaag = dateStrBE(), haal?: Haal): Promise<number> {
  if ((await payload.count({ collection: 'activiteiten', where: { bron: { exists: true } }, overrideAccess: true })).totalDocs) await instapOvernemen(payload, haal).catch(() => null)
  const res = await payload.find({ collection: 'activiteiten', where: { and: [{ dag: { equals: shiftDateStr(vandaag, 1) } }, { afgelast: { not_equals: true } }, { weg: { not_equals: true } }] }, depth: 0, limit: 100, overrideAccess: true })
  let n = 0
  for (const d of res.docs as unknown as Doc[]) {
    const inn = await inschrijvingen(payload, { activiteit: { equals: d.id } })
    const ja = new Set(verdeel(inn.map(inVan), d.inschrijven, d.max ?? null).ja.map((i) => i.id))
    n += await meldEenmalig(payload, await accounts(payload, inn.filter((i) => ja.has(Number(i.id)))), { sleutel: `agenda:${d.id}:${d.dag}`, titel: `Morgen: ${d.titel}`, tekst: [d.uur, d.plaats].filter(Boolean).join(' · '), url: '/agenda' })
  }
  return n
}
