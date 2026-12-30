import type { Payload } from 'payload'

import { withLock } from './async-mutex'
import { type AttestStatus, type Opgegeven, voorstelUit } from './attest'
import { lezingToepassen, wachtendAttestZetten } from './attest-server'
import { dateStrBE } from './datetime'
import type { AttestLezing } from './medische-kaart-lezen'
import { accountsVanSpeler, meld, relId } from './meldingen'
import { keuringGeldig } from './registratie'
import { clubPloegen } from './registratie-server'

// Een blanco attest bij de club (/club/attesten). Het blad draagt geen lid, dus niemand weet van wie het is,
// behalve de club: die kent het handschrift, het kind, de ouder. De clubverantwoordelijke voegt het bij het juiste
// lid, en dan gaat het naar de federatie, zoals een attest met een persoonlijke QR dat meteen doet.

type Uitkomst = { ok: true } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })

export type BlancoRij = {
  id: number
  url: string | null
  pdf: boolean
  op: string
  naam: string
  geboren: string
  /** Wie het volgens de naam en de geboortedatum moet zijn. */
  voorstel: number | null
}
export type LidKeuze = { id: number; naam: string; geboren: string; ploeg: string; /** Heeft nog geen geldige keuring. */ zoekt: boolean }
export type OnderwegRij = { id: number; naam: string; op: string; status: AttestStatus; reden: string }

/** De Belgische dag: een geboortedatum staat in de databank soms als middernacht hier, soms als middernacht UTC. */
const dag = (v: unknown) => (v ? dateStrBE(new Date(String(v))) : '')

/** De spelers van de club om uit te kiezen: wie nog een keuring nodig heeft eerst. */
async function spelersVan(payload: Payload, club: number, nu: Date): Promise<LidKeuze[]> {
  const ploegen = [...(await clubPloegen(payload, club))]
  if (!ploegen.length) return []
  const res = await payload.find({
    collection: 'players',
    where: { and: [{ team: { in: ploegen } }, { soortLid: { not_equals: 'lid' } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }] },
    sort: 'name',
    depth: 1,
    limit: 3000,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs
    .map((p) => ({
      id: Number(p.id),
      naam: String(p.name ?? ''),
      geboren: dag(p.birthDate),
      ploeg: p.team && typeof p.team === 'object' ? String(p.team.name ?? '') : '',
      zoekt: !keuringGeldig(p.medischeKeuringOp ? String(p.medischeKeuringOp) : null, nu),
    }))
    .sort((a, b) => Number(b.zoekt) - Number(a.zoekt))
}

/** Wat bij de club ligt, en wat van haar leden bij de federatie ligt of teruggestuurd is. */
export async function attestenVanClub(payload: Payload, club: number, nu: Date = new Date()): Promise<{ blanco: BlancoRij[]; leden: LidKeuze[]; onderweg: OnderwegRij[] }> {
  const [bij, weg] = await Promise.all([
    payload.find({ collection: 'medische-attesten', where: { and: [{ club: { equals: club } }, { status: { equals: 'club' } }] }, sort: 'createdAt', depth: 0, limit: 200, overrideAccess: true }),
    payload.find({
      collection: 'medische-attesten',
      where: { and: [{ club: { equals: club } }, { player: { exists: true } }, { or: [{ status: { equals: 'nakijken' } }, { and: [{ status: { equals: 'afgekeurd' } }, { updatedAt: { greater_than: new Date(nu.getTime() - 30 * 86_400_000).toISOString() } }] }] }] },
      sort: '-createdAt',
      depth: 1,
      limit: 200,
      overrideAccess: true,
    }),
  ])
  const leden = bij.docs.length ? await spelersVan(payload, club, nu) : []
  return {
    leden,
    blanco: bij.docs.map((d) => {
      const opg = (d.opgegeven ?? null) as Opgegeven | null
      return {
        id: Number(d.id),
        url: d.url ?? null,
        pdf: d.mimeType === 'application/pdf',
        op: String(d.createdAt),
        naam: opg?.naam ?? '',
        geboren: opg?.geboortedatum ?? '',
        voorstel: voorstelUit(opg, leden),
      }
    }),
    onderweg: weg.docs.map((d) => ({
      id: Number(d.id),
      naam: d.player && typeof d.player === 'object' ? String(d.player.name ?? '') : '',
      op: String(d.createdAt),
      status: d.status as AttestStatus,
      reden: String((d.status === 'afgekeurd' ? d.afkeurReden : '') ?? ''),
    })),
  }
}

/** Hoeveel blanco attesten op de club wachten (de teller in het menu). */
export async function blancoBijClub(payload: Payload, club: number | string): Promise<number> {
  return (await payload.count({ collection: 'medische-attesten', where: { and: [{ club: { equals: club } }, { status: { equals: 'club' } }] }, overrideAccess: true })).totalDocs
}

export type BlancoActie = { actie: 'toewijzen'; playerId: number } | { actie: 'federatie' } | { actie: 'wissen' }

/**
 * De clubverantwoordelijke handelt een blanco attest af. Toewijzen: het hoort nu bij dat lid en gaat naar de
 * federatie. Federatie: wij kennen dit lid niet, de federatie zoekt verder. Wissen: een mislukte of dubbele foto.
 */
export async function blancoAfhandelen(payload: Payload, club: number, id: number, b: BlancoActie): Promise<Uitkomst> {
  return withLock(`attest:${id}`, async () => {
    const doc = await payload.findByID({ collection: 'medische-attesten', id, depth: 0, disableErrors: true, overrideAccess: true })
    if (!doc || relId(doc.club) !== club) return fout(404, 'Attest niet gevonden.')
    if (doc.status !== 'club') return fout(409, 'Dit attest is al doorgegeven.')

    if (b.actie === 'wissen') {
      await payload.delete({ collection: 'medische-attesten', id, overrideAccess: true })
      return { ok: true }
    }
    if (b.actie === 'federatie') {
      const naam = String((await payload.findByID({ collection: 'clubs', id: club, depth: 0, disableErrors: true, overrideAccess: true }))?.name ?? 'De club')
      await payload.update({ collection: 'medische-attesten', id, data: { status: 'nakijken', club: null, reden: `Blanco attest: ${naam} kent dit lid niet.` }, overrideAccess: true })
      return { ok: true }
    }

    const sp = await payload.findByID({ collection: 'players', id: b.playerId, depth: 0, disableErrors: true, overrideAccess: true })
    if (!sp || !(await clubPloegen(payload, club)).has(relId(sp.team) ?? -1)) return fout(404, 'Lid niet gevonden in jouw club.')
    await payload.update({
      collection: 'medische-attesten',
      id,
      data: { status: 'nakijken', player: b.playerId, blanco: false, reden: 'Blanco attest: de club voegde het bij dit lid.' },
      overrideAccess: true,
    })
    if (doc.lezing) await lezingToepassen(payload, b.playerId, doc.lezing as unknown as AttestLezing)
    await wachtendAttestZetten(payload, sp as unknown as Parameters<typeof wachtendAttestZetten>[1], id)
    await meld(payload, await accountsVanSpeler(payload, b.playerId), { titel: `📋 Medisch attest van ${String(sp.name ?? '')} ontvangen`, tekst: 'De federatie kijkt het na.', url: '/profiel' })
    return { ok: true }
  })
}
