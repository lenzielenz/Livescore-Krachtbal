import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userClubId } from './access'
import { withLock } from './async-mutex'
import { isKleur, leesKolommen, STANDAARD_KOLOMMEN, verzet, type Bord, type BordKaart, type BordSoort } from './bord'
import { withDbLock } from './db-lock'
import { clubStaf, federatieAccounts, meld, relId } from './meldingen'
import { isDag } from './sr-beschikbaarheid'

// Kanbanborden, de serverkant: wie hoort bij welk bord, en alles wat je ermee kan. Elke wijziging geeft het
// verse bord terug, zodat het scherm meteen toont wat een collega intussen deed.

export type BordUitkomst = { ok: true; bord: Bord | null } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): BordUitkomst => ({ ok: false, status, error })
type Ik = { id?: unknown }
type Doc = { id: number; naam: string; soort: BordSoort; user?: unknown; club?: unknown; kolommen?: unknown }

const clubVanStaf = (user: unknown): number | null => (hasRole(user as never, 'club-beheerder', 'club-medewerker') ? relId(userClubId(user as never)) : null)

/** Welke soorten borden kan deze gebruiker maken? */
export function bordSoorten(user: unknown): BordSoort[] {
  if (!user) return []
  return ['eigen', ...(clubVanStaf(user) != null ? (['club'] as const) : []), ...(isFederationLevel(user as never) ? (['federatie'] as const) : [])]
}

function hoortErbij(user: Ik, b: Doc): boolean {
  if (b.soort === 'eigen') return relId(b.user) != null && relId(b.user) === relId(user.id)
  if (b.soort === 'club') return relId(b.club) != null && relId(b.club) === clubVanStaf(user)
  return isFederationLevel(user as never)
}
const magWeg = (user: Ik, b: Doc) => relId(b.user) === relId(user.id) || (b.soort === 'club' ? hasRole(user as never, 'club-beheerder') : hasRole(user as never, 'admin'))

/** Alle borden waar ik bij kan, zonder kaarten. */
export async function mijnBorden(payload: Payload, user: Ik | null): Promise<{ id: number; naam: string; soort: BordSoort }[]> {
  const mij = relId(user?.id)
  if (!user || mij == null) return []
  const club = clubVanStaf(user)
  const res = await payload.find({
    collection: 'borden',
    where: {
      or: [
        { and: [{ soort: { equals: 'eigen' } }, { user: { equals: mij } }] },
        ...(club != null ? [{ and: [{ soort: { equals: 'club' } }, { club: { equals: club } }] }] : []),
        ...(isFederationLevel(user as never) ? [{ soort: { equals: 'federatie' } }] : []),
      ],
    },
    sort: 'id',
    depth: 0,
    limit: 100,
    overrideAccess: true,
  })
  return res.docs.map((b) => ({ id: Number(b.id), naam: b.naam, soort: b.soort }))
}

async function doc(payload: Payload, user: Ik, id: number): Promise<Doc | null> {
  const b = (await payload.findByID({ collection: 'borden', id, depth: 0, disableErrors: true, overrideAccess: true })) as unknown as Doc | null
  // Bestaat niet en mag niet zijn van buiten hetzelfde.
  return b && hoortErbij(user, b) ? b : null
}

const kaartenVan = async (payload: Payload, bord: number): Promise<BordKaart[]> =>
  (await payload.find({ collection: 'bord-kaarten', where: { bord: { equals: bord } }, sort: ['volgorde', 'id'], depth: 0, limit: 1000, pagination: false, overrideAccess: true })).docs.map((k) => ({
    id: Number(k.id),
    kolom: k.kolom,
    titel: k.titel,
    wie: relId(k.wie),
    tegen: k.tegen ?? null,
    kleur: isKleur(k.kleur) ? k.kleur : null,
  }))

async function mensenVan(payload: Payload, b: Doc): Promise<Bord['mensen']> {
  if (b.soort === 'eigen') return []
  const ids = b.soort === 'club' ? await clubStaf(payload, relId(b.club)) : await federatieAccounts(payload)
  if (!ids.length) return []
  const res = await payload.find({ collection: 'users', where: { id: { in: ids } }, select: { name: true, email: true }, depth: 0, limit: ids.length, overrideAccess: true })
  return res.docs.map((u) => ({ id: Number(u.id), naam: String(u.name || String(u.email ?? '').split('@')[0]) })).sort((a, c) => a.naam.localeCompare(c.naam))
}

export async function laadBord(payload: Payload, user: Ik | null, id: number): Promise<Bord | null> {
  const b = user ? await doc(payload, user, id) : null
  if (!b || !user) return null
  const [kaarten, mensen] = await Promise.all([kaartenVan(payload, b.id), mensenVan(payload, b)])
  const kolommen = leesKolommen(b.kolommen) ?? STANDAARD_KOLOMMEN
  // Een kaart in een kolom die niet meer bestaat, blijft zichtbaar: ze staat dan vooraan.
  const ken = new Set(kolommen.map((k) => k.id))
  return { id: Number(b.id), naam: b.naam, soort: b.soort, magWeg: magWeg(user, b), kolommen, kaarten: kaarten.map((k) => (ken.has(k.kolom) ? k : { ...k, kolom: kolommen[0].id })), mensen }
}

const MAX_BORDEN = 30
const MAX_KAARTEN = 500
const tekst = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function bordMaken(payload: Payload, user: Ik, v: Record<string, unknown>): Promise<BordUitkomst> {
  const naam = tekst(v.naam, 60)
  const soort = bordSoorten(user).find((s) => s === v.soort)
  if (!naam) return fout(400, 'Geef het bord een naam.')
  if (!soort) return fout(403, 'Zo een bord kan je niet maken.')
  if ((await mijnBorden(payload, user)).length >= MAX_BORDEN) return fout(409, 'Je hebt al genoeg borden. Verwijder er eerst een.')
  const b = await payload.create({
    collection: 'borden',
    data: { naam, soort, user: relId(user.id), club: soort === 'club' ? clubVanStaf(user) : null, kolommen: STANDAARD_KOLOMMEN },
    depth: 0,
    overrideAccess: true,
  })
  return { ok: true, bord: await laadBord(payload, user, Number(b.id)) }
}

/** Alles wat je met een bestaand bord doet. `null` = ongeldige aanvraag. */
export async function bordDoen(payload: Payload, user: Ik, v: Record<string, unknown>): Promise<BordUitkomst | null> {
  const id = relId(v.bord)
  if (id == null) return null
  const eerst = await laadBord(payload, user, id)
  if (!eerst) return fout(404, 'Dit bord bestaat niet meer.')
  return withLock(`bord:${id}`, () =>
    withDbLock(payload, 'bord', id, async () => {
      const b = await laadBord(payload, user, id)
      if (!b) return fout(404, 'Dit bord bestaat niet meer.')
      const vers = async (): Promise<BordUitkomst> => ({ ok: true, bord: await laadBord(payload, user, id) })
      const kaart = b.kaarten.find((k) => k.id === relId(v.kaart))
      const kolom = b.kolommen.find((k) => k.id === v.kolom)?.id

      switch (v.actie) {
        case 'instellen': {
          const naam = tekst(v.naam, 60)
          const kolommen = leesKolommen(v.kolommen)
          if (!naam || !kolommen) return fout(400, 'Elke kolom heeft een naam nodig.')
          const vol = b.kolommen.find((k) => !kolommen.some((n) => n.id === k.id) && b.kaarten.some((x) => x.kolom === k.id))
          if (vol) return fout(409, `Er staan nog kaarten in "${vol.naam}".`)
          await payload.update({ collection: 'borden', id, data: { naam, kolommen }, depth: 0, overrideAccess: true })
          return vers()
        }
        case 'weg':
          if (!b.magWeg) return fout(403, 'Enkel wie het bord maakte of de beheerder kan het verwijderen.')
          await payload.delete({ collection: 'borden', id, overrideAccess: true })
          return { ok: true, bord: null }
        case 'erbij': {
          const titel = tekst(v.titel, 200)
          if (!titel || !kolom) return null
          if (b.kaarten.length >= MAX_KAARTEN) return fout(409, 'Dit bord is vol. Ruim eerst oude kaarten op.')
          const laatste = await payload.find({ collection: 'bord-kaarten', where: { bord: { equals: id } }, sort: '-volgorde', depth: 0, limit: 1, overrideAccess: true })
          await payload.create({ collection: 'bord-kaarten', data: { bord: id, kolom, titel, volgorde: (laatste.docs[0]?.volgorde ?? 0) + 1 }, depth: 0, overrideAccess: true })
          return vers()
        }
        case 'zet': {
          // De kaart net door een collega verwijderd: toon gewoon hoe het bord nu is.
          if (!kaart) return vers()
          if (!kolom) return null
          const na = verzet(b.kaarten, kaart.id, kolom, relId(v.voor))
          for (const [i, k] of na.entries()) {
            const was = b.kaarten[i]
            if (was?.id === k.id && was.kolom === k.kolom) continue
            await payload.update({ collection: 'bord-kaarten', id: k.id, data: { kolom: k.kolom, volgorde: i + 1 }, depth: 0, overrideAccess: true })
          }
          return vers()
        }
        case 'wijzig': {
          if (!kaart) return fout(404, 'Deze kaart is er niet meer.')
          const titel = tekst(v.titel, 200)
          const wie = relId(v.wie)
          if (!titel || (wie != null && !b.mensen.some((m) => m.id === wie)) || (v.tegen != null && !isDag(v.tegen))) return null
          await payload.update({ collection: 'bord-kaarten', id: kaart.id, data: { titel, wie, tegen: (v.tegen as string | null) ?? null, kleur: isKleur(v.kleur) ? v.kleur : null }, depth: 0, overrideAccess: true })
          if (wie != null && wie !== kaart.wie && wie !== relId(user.id)) await meld(payload, [wie], { titel: `📌 Voor jou: ${titel}`, tekst: b.naam, url: `/borden/${id}` }).catch(() => 0)
          return vers()
        }
        case 'kaartweg':
          if (kaart) await payload.delete({ collection: 'bord-kaarten', id: kaart.id, overrideAccess: true })
          return vers()
      }
      return null
    }),
  )
}
