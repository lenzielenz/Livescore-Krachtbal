import type { CollectionSlug, Payload } from 'payload'

import { withLock } from './async-mutex'
import { withDbLock } from './db-lock'

// Een dubbele club samenvoegen: ALLES wat naar de bronclub wijst, verhuist naar de doelclub (leden, facturen,
// ongevallen, documenten, bestellingen …). De velden komen uit de Payload-config zelf, zodat een nieuwe collectie
// vanzelf mee verhuist. Pas als alles verhuisd is, gaat de lege bronclub weg.

/** Collecties waarvan de unieke sleutel het clubnummer bevat: die sleutel verhuist mee. */
const SLEUTELS: Partial<Record<CollectionSlug, (s: string, van: number, naar: number) => string>> = {
  lidmaatschappen: (s, van, naar) => s.replace(new RegExp(`:${van}$`), `:${naar}`),
  'nieuwsbrief-abonnees': (s, van, naar) => s.replace(new RegExp(`^${van}:`), `${naar}:`),
  'activiteit-inschrijvingen': (s, van, naar) => s.replace(new RegExp(`:c${van}$`), `:c${naar}`),
}

type Veld = { naam: string; veel: boolean }

/** Elk veld in de hele databank dat naar een club wijst. */
export function clubVelden(payload: Payload): Map<CollectionSlug, Veld[]> {
  const uit = new Map<CollectionSlug, Veld[]>()
  for (const c of payload.config.collections) {
    const l = c.flattenedFields.flatMap((f): Veld[] => (f.type === 'relationship' && f.relationTo === 'clubs' ? [{ naam: f.name, veel: Boolean(f.hasMany) }] : []))
    if (l.length) uit.set(c.slug as CollectionSlug, l)
  }
  return uit
}

/** Hangt er naast ploegen nog iets aan deze club (facturen, leden, vergaderingen …)? Dan is ze niet leeg. */
export async function clubInGebruik(payload: Payload, club: number): Promise<boolean> {
  for (const [collection, velden] of clubVelden(payload))
    if (collection !== 'teams' && (await payload.count({ collection, where: { or: velden.map((v) => ({ [v.naam]: v.veel ? { in: [club] } : { equals: club } })) }, overrideAccess: true })).totalDocs) return true
  return false
}

export async function clubsSamenvoegen(payload: Payload, van: number, naar: number): Promise<{ verhuisd: number; ploegen: number }> {
  return withLock('clubs-samenvoegen', () =>
    withDbLock(payload, 'clubLidgeld', van, async () => {
      const ploegen = (await payload.count({ collection: 'teams', where: { club: { equals: van } }, overrideAccess: true })).totalDocs
      let verhuisd = 0
      // Rechtstreeks in de databank, zonder de hooks: er verandert enkel van wie iets is, en een betaalde factuur of een
      // ingediende fiche mag via de gewone weg terecht niet meer wijzigen.
      const zet = (collection: CollectionSlug, id: number, data: Record<string, unknown>) => payload.db.updateOne({ collection, id, data, returning: false })
      for (const [collection, velden] of clubVelden(payload))
        for (const { naam, veel } of velden) {
          const sleutel = SLEUTELS[collection]
          const res = await payload.db.find({ collection, where: { [naam]: veel ? { in: [van] } : { equals: van } }, limit: 0, pagination: false })
          const rijen = res.docs as unknown as Record<string, unknown>[]
          for (const d of rijen) {
            const id = Number(d.id)
            if (veel) {
              const nummers = ((d[naam] as unknown[]) ?? []).map((x) => Number(x && typeof x === 'object' ? (x as { id: unknown }).id : x))
              await zet(collection, id, { [naam]: [...new Set(nummers.map((x) => (x === van ? naar : x)))] })
            } else if (collection === 'club-lidgeld' || sleutel) {
              // Eén per club (of per lid, per adres …): heeft de doelclub er al een, dan telt die.
              const nieuw = sleutel?.(String(d.sleutel), van, naar)
              const al = (await payload.find({ collection, where: nieuw ? { sleutel: { equals: nieuw } } : { club: { equals: naar } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
              if (al) {
                // Uitgeschreven bij een van beide blijft uitgeschreven.
                if (collection === 'nieuwsbrief-abonnees' && d.status === 'uit') await zet(collection, Number(al.id), { status: 'uit' })
                await payload.delete({ collection, id, overrideAccess: true })
              } else await zet(collection, id, { [naam]: naar, ...(nieuw ? { sleutel: nieuw } : {}) })
            } else await zet(collection, id, { [naam]: naar })
            verhuisd++
          }
        }
      // Nu is de bronclub leeg; de opruiming bij het verwijderen vindt niets meer van waarde.
      await payload.delete({ collection: 'clubs', id: van, overrideAccess: true })
      return { verhuisd, ploegen }
    }),
  )
}
