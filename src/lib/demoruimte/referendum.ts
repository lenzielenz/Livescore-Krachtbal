import type { Payload } from 'payload'

import { kiesbaarVoor, PUNTEN } from '@/lib/referendum'
import { clubsVoor, COMPETITIES, deelnemers, geefDoor, namenKeuze, type Ronde, rondeVan } from '@/lib/referendum-server'
import { brusselsNoonUtc, dateStrBE, shiftDateStr } from '@/lib/datetime'
import { demoEmail } from './rollen'

// Het referendum in de demoruimte, voor de reeksen van de demowereld (RHA/RDA). Alle clubs gaven hun namen al door,
// behalve de club van de demo-clubbeheerder: die doet het in het verhaal zelf. Dan start de federatie het stemmen, en
// stemmen een pak spelers vanzelf (demoStemmenErbij), zodat er meteen iets te volgen is. "Referendum resetten" zet precies
// deze toestand terug, los van de rest van de demo.
//
// Enkel aanroepen in de demo-omgeving (de route controleert dat): het wist de stemmen en de bekendgemaakte prijzen van
// dit seizoen. De demo-adressen bestaan niet, dus krijgen de namen hier geen e-mail mee.

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

export async function demoReferendumKlaarzetten(payload: Payload): Promise<string> {
  const wedstrijd = (await payload.find({ collection: 'matches', where: { reeks: { equals: 'RHA' } }, sort: '-date', limit: 1, depth: 0, overrideAccess: true })).docs[0]
  const seizoen = String((wedstrijd as { seizoen?: unknown } | undefined)?.seizoen ?? '')
  if (!seizoen) throw new Error('Geen demoseizoen gevonden — zet de demo eerst klaar.')

  // Opruimen: de ronde van dit seizoen, haar stemmen en de prijzen die eruit bekendgemaakt werden.
  const oud = await payload.find({ collection: 'referendum-rondes', where: { or: [{ seizoen: { equals: seizoen } }, { status: { in: ['doorgeven', 'open'] } }] }, depth: 0, limit: 10, overrideAccess: true })
  for (const r of oud.docs) {
    await payload.delete({ collection: 'referendum-stemmen', where: { ronde: { equals: r.id } }, overrideAccess: true })
    await payload.delete({ collection: 'referendum-deelnemers', where: { ronde: { equals: r.id } }, overrideAccess: true })
    await payload.delete({ collection: 'referendum-rondes', id: r.id, overrideAccess: true })
  }
  await payload.delete({ collection: 'meldingen', where: { sleutel: { like: 'referendum' } }, overrideAccess: true })
  const prijzen = await payload.find({ collection: 'referendum-awards', depth: 0, limit: 50, pagination: false, overrideAccess: true })
  for (const p of prijzen.docs) {
    const rest = (p.winnaars ?? []).filter((w) => w.jaar !== seizoen).map((w) => ({ jaar: w.jaar, naam: w.naam, club: w.club }))
    if (rest.length === (p.winnaars ?? []).length) continue
    if (rest.length) await payload.update({ collection: 'referendum-awards', id: p.id, data: { winnaars: rest }, overrideAccess: true })
    else await payload.delete({ collection: 'referendum-awards', id: p.id, overrideAccess: true })
  }

  const ronde = rondeVan(
    await payload.create({
      collection: 'referendum-rondes',
      data: { seizoen, status: 'doorgeven', reeksHeren: 'RHA', reeksDames: 'RDA', aantalNamen: 4, maxLeeftijdBelofte: 21, doorgevenTot: brusselsNoonUtc(shiftDateStr(dateStrBE(), 7)).toISOString() },
      overrideAccess: true,
    }),
  )
  const beheerder = (await payload.find({ collection: 'users', where: { email: { equals: demoEmail('clubbeheer') } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const eigen = relId(beheerder?.club)
  let klaar = 0
  for (const club of await clubsVoor(payload, ronde)) {
    if (club.id === eigen) continue
    for (const competitie of club.competities) {
      const keuze = (await namenKeuze(payload, ronde, club.id, competitie)).slice(0, ronde.aantalNamen)
      if (keuze.length) await geefDoor(payload, ronde, club.id, competitie, keuze.map((n) => ({ id: n.id, email: '' })))
    }
    klaar++
  }
  return `Referendum ${seizoen}: ${klaar} clubs gaven hun namen al door, de demo-club nog niet`
}

/** Na de start: de meeste spelers stemmen meteen, een paar openden enkel het bericht. De demo-speler stemt zelf. */
export async function demoStemmenErbij(payload: Payload, ronde: Ronde): Promise<void> {
  const speler = (await payload.find({ collection: 'users', where: { email: { equals: demoEmail('speler') } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const ik = relId(speler?.player)
  const alle = await deelnemers(payload, ronde.id)
  for (const competitie of COMPETITIES) {
    const lijst = alle.filter((d) => d.competitie === competitie)
    const namen = lijst.filter((d) => d.kandidaat)
    for (const [i, d] of lijst.filter((x) => x.id !== ik).entries()) {
      const op = new Date(Date.now() - (i + 1) * 60_000).toISOString()
      const kiesbaar = kiesbaarVoor(d, namen)
      // Vast patroon (geen toeval), zodat elke demo hetzelfde verhaal vertelt.
      const gekozen = [...new Set(Array.from({ length: kiesbaar.length }, (_, j) => kiesbaar[(j * 2 + i) % kiesbaar.length]!))].slice(0, PUNTEN.length)
      const stemt = i % 3 !== 2 && gekozen.length === PUNTEN.length
      if (stemt) {
        await payload.create({
          collection: 'referendum-stemmen',
          data: { ronde: ronde.id, stemmer: d.id, sleutel: `${ronde.id}:${d.id}`, competitie, regels: gekozen.map((k, j) => ({ speler: k.id, punten: PUNTEN[j]! })) },
          overrideAccess: true,
        })
      }
      await payload.update({
        collection: 'referendum-deelnemers',
        id: d.deelnemer,
        data: { verstuurdOp: op, toegekomenOp: op, ...(stemt || i % 2 ? { geopendOp: op } : {}), ...(stemt ? { gestemdOp: op } : {}) },
        overrideAccess: true,
      })
    }
  }
}
