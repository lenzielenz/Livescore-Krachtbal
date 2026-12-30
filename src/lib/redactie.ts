import type { Payload } from 'payload'
import sharp from 'sharp'

import { isFederationLevel } from './access'
import { clubMet, type ClubRecht } from './club-rechten'
import { relId } from './meldingen'
import type { Uitkomst } from './wie-komt'

// Wie schrijft voor wie: de federatie voor zichzelf, de clubstaf voor haar club. Voor nieuws kan de federatie ook
// ingrijpen bij een club (het staat op de gedeelde nieuwspagina); een nieuwsbrief en zijn adressen blijven van de club.

export type Redactie = { fed: boolean; club: number | null }
/** `recht`: wat iemand in zijn club moet mogen. Nieuws schrijven, tenzij anders gezegd (de agenda: bestuur, bestellen: geld). */
export function redactieVan(user: unknown, recht: ClubRecht = 'nieuws'): Redactie | null {
  const fed = isFederationLevel(user as never)
  const club = clubMet(user, recht)
  return fed || club != null ? { fed, club } : null
}

export type NieuwsRij = { id: number; titel: string; intro: string; tekst: string; foto: string | null; fotos: boolean; publiek: boolean; op: string | null; club: string | null; vanClub: boolean }

export async function mijnNieuws(payload: Payload, r: Redactie): Promise<NieuwsRij[]> {
  const res = await payload.find({ collection: 'news', where: r.fed ? {} : { club: { equals: r.club } }, sort: '-createdAt', depth: 1, limit: 200, pagination: false, overrideAccess: true })
  return res.docs.map((n) => ({
    id: Number(n.id),
    titel: n.title,
    intro: n.excerpt ?? '',
    tekst: n.body,
    foto: n.coverImage && typeof n.coverImage === 'object' ? (n.coverImage.url ?? null) : null,
    fotos: Boolean(n.photosEnabled),
    publiek: Boolean(n.published),
    op: n.publishedAt ?? null,
    club: n.club && typeof n.club === 'object' ? n.club.name : null,
    vanClub: n.club != null,
  }))
}

export const MAX_FOTO = 15 * 1024 * 1024

export async function nieuwsDoen(payload: Payload, r: Redactie, b: Record<string, unknown>, foto: File | null): Promise<Uitkomst | null> {
  const id = relId(b.id || null)
  const was = id == null ? null : await payload.findByID({ collection: 'news', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (id != null && (!was || !(r.fed || (relId(was.club) != null && relId(was.club) === r.club)))) return { ok: false, status: 404, error: 'Dit bericht bestaat niet meer.' }
  if (b.actie === 'weg') {
    if (!was) return null
    const kijkers = await payload.find({ collection: 'news-photos', where: { news: { equals: was.id } }, depth: 0, limit: 1000, overrideAccess: true })
    for (const p of kijkers.docs) await payload.delete({ collection: 'news-photos', id: p.id, overrideAccess: true })
    await payload.delete({ collection: 'news', id: was.id, overrideAccess: true })
    return { ok: true }
  }
  if (b.actie !== 'bewaar') return null
  const title = String(b.titel ?? '').trim().slice(0, 140)
  const body = String(b.tekst ?? '').replace(/\r/g, '').trim().slice(0, 40_000)
  if (!title || !body) return { ok: false, status: 400, error: 'Geef een titel en een tekst.' }
  const published = b.publiek === true || b.publiek === 'true'

  let coverImage = relId(was?.coverImage)
  if (b.fotoWeg === 'true') coverImage = null
  if (foto) {
    if (foto.size > MAX_FOTO) return { ok: false, status: 413, error: 'Deze foto is te groot (max. 15 MB).' }
    let data: Buffer
    try {
      data = await sharp(Buffer.from(await foto.arrayBuffer()), { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()
    } catch {
      return { ok: false, status: 400, error: 'Dit is geen foto.' }
    }
    // jpg en geen webp: de foto gaat ook mee in de nieuwsbrief, en niet elk mailprogramma kent webp.
    const m = await payload.create({ collection: 'media', data: { alt: title }, file: { data, mimetype: 'image/jpeg', name: `nieuws-${crypto.randomUUID()}.jpg`, size: data.length }, overrideAccess: true })
    coverImage = Number(m.id)
  }
  const data = {
    title,
    excerpt: String(b.intro ?? '').trim().slice(0, 300),
    body,
    coverImage,
    published,
    publishedAt: published ? (was?.publishedAt ?? new Date().toISOString()) : (was?.publishedAt ?? null),
  }
  if (was) await payload.update({ collection: 'news', id: was.id, data, overrideAccess: true })
  else await payload.create({ collection: 'news', data: { ...data, club: r.fed && b.van !== 'club' ? null : r.club }, overrideAccess: true })
  return { ok: true }
}
