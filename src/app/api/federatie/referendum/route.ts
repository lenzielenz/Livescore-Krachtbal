import { dateStrBE, brusselsNoonUtc } from '@/lib/datetime'
import { federatieToegang, leesJson } from '@/lib/federatie-api'
import { isDemoOmgeving } from '@/lib/omgeving'
import { REEKS_OPTIONS } from '@/lib/reeksen'
import { NAMEN_PER_CLUB } from '@/lib/referendum'
import { clubStanden, deelnemers, publiceer, rondeVan, startStemmen, stemLink, uitslagVan, verstuurStembrieven, vraagClubs } from '@/lib/referendum-server'
import { geldigEmail } from '@/lib/registratie'

// Het referendum leiden (vanuit /federatie/referendum), stap voor stap:
//   { actie: 'vraag', seizoen, tot, aantal?, stemmers?, maxLeeftijdBelofte?, reeksHeren?, reeksDames? } → de clubs geven namen door
//   { actie: 'herinner-clubs', rondeId }
//   { actie: 'start', rondeId, tot }        → elke stemmer krijgt zijn persoonlijke link
//   { actie: 'herinner', rondeId }          → nog eens naar wie niet stemde
//   { actie: 'stuur', deelnemer, email }    → één speler, op een (nieuw) adres
//   { actie: 'link', deelnemer }            → { link } om zelf door te geven
//   { actie: 'sluit' | 'heropen' | 'publiceren', rondeId, tot? }
const REEKSEN = new Set(REEKS_OPTIONS.map((o) => o.value as string))
const fout = (error: string, status = 400) => Response.json({ error }, { status })
const datum = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v >= dateStrBE() ? v : null)
const getal = (v: unknown, min: number, max: number, anders: number) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || anders))
/** Pas na zoveel uur mag dezelfde speler opnieuw een herinnering krijgen. */
const HERINNER_NA = 12 * 3_600_000

export async function POST(req: Request) {
  const t = await federatieToegang(req)
  if (t.fout) return t.fout
  const { payload } = t
  const body = await leesJson(req)
  if (!body) return fout('Ongeldige aanvraag.')
  const { actie } = body

  if (actie === 'vraag') {
    const seizoen = String(body.seizoen ?? '').trim()
    if (!/^\d{4}-\d{4}$/.test(seizoen)) return fout('Seizoen als 2026-2027.')
    const tot = datum(body.tot)
    if (!tot) return fout('Kies een dag vanaf vandaag.')
    const reeksHeren = String(body.reeksHeren || '1NAH')
    const reeksDames = String(body.reeksDames || '1NAD')
    if (!REEKSEN.has(reeksHeren) || !REEKSEN.has(reeksDames)) return fout('Onbekende reeks.')
    const al = (await payload.find({ collection: 'referendum-rondes', where: { seizoen: { equals: seizoen } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    if (al && al.status !== 'voorbereiding') return fout('Er loopt al een ronde voor dit seizoen.', 409)
    const andere = (await payload.find({ collection: 'referendum-rondes', where: { status: { in: ['doorgeven', 'open'] } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    if (andere) return fout(`De ronde ${andere.seizoen} loopt nog.`, 409)
    const data = {
      seizoen,
      status: 'doorgeven' as const,
      reeksHeren,
      reeksDames,
      aantalNamen: getal(body.aantal, 1, 20, NAMEN_PER_CLUB),
      stemmers: body.stemmers === 'reeks' ? ('reeks' as const) : ('doorgegeven' as const),
      maxLeeftijdBelofte: getal(body.maxLeeftijdBelofte, 10, 40, 21),
      doorgevenTot: brusselsNoonUtc(tot).toISOString(),
      stemmenTot: null,
      peildatum: null,
    }
    if (al) {
      // Een ronde die nooit echt liep, begint proper.
      await payload.delete({ collection: 'referendum-stemmen', where: { ronde: { equals: al.id } }, overrideAccess: true })
      await payload.delete({ collection: 'referendum-deelnemers', where: { ronde: { equals: al.id } }, overrideAccess: true })
    }
    const doc = al
      ? await payload.update({ collection: 'referendum-rondes', id: al.id, data, overrideAccess: true })
      : await payload.create({ collection: 'referendum-rondes', data, overrideAccess: true })
    const ronde = rondeVan(doc)
    const clubs = await clubStanden(payload, ronde)
    return Response.json({ ok: true, id: ronde.id, clubs: clubs.length, bericht: await vraagClubs(payload, ronde, clubs.map((c) => c.id)) })
  }

  if (actie === 'stuur' || actie === 'link') {
    const id = Number(body.deelnemer)
    const rij = Number.isInteger(id) ? await payload.findByID({ collection: 'referendum-deelnemers', id, depth: 0, overrideAccess: true }).catch(() => null) : null
    const doc = rij ? await payload.findByID({ collection: 'referendum-rondes', id: Number(typeof rij.ronde === 'object' ? rij.ronde.id : rij.ronde), depth: 0, overrideAccess: true }).catch(() => null) : null
    if (!rij || !doc) return fout('Speler niet gevonden.', 404)
    if (doc.status !== 'open') return fout('Stemmen staat niet open.', 409)
    if (rij.gestemdOp) return fout('Deze speler stemde al.', 409)
    if (actie === 'link') return Response.json({ ok: true, link: await stemLink(payload, id) })
    const email = String(body.email ?? '').trim()
    if (!geldigEmail(email)) return fout('Kijk het e-mailadres na.')
    await payload.update({ collection: 'referendum-deelnemers', id, data: { email, mailFout: null, mailId: null }, overrideAccess: true })
    const n = await verstuurStembrieven(payload, rondeVan(doc), await deelnemers(payload, Number(doc.id), [{ id: { equals: id } }]))
    return n ? Response.json({ ok: true }) : fout('De mail vertrok niet. Deel de link.', 502)
  }

  const rondeId = Number(body.rondeId)
  const doc = Number.isInteger(rondeId) ? await payload.findByID({ collection: 'referendum-rondes', id: rondeId, depth: 0, overrideAccess: true }).catch(() => null) : null
  if (!doc) return fout('Ronde niet gevonden.', 404)
  const ronde = rondeVan(doc)
  const zet = (data: object) => payload.update({ collection: 'referendum-rondes', id: rondeId, data, overrideAccess: true })

  switch (actie) {
    case 'herinner-clubs': {
      if (ronde.status !== 'doorgeven') return fout('De clubs geven nu geen namen door.', 409)
      const open = (await clubStanden(payload, ronde)).filter((c) => !c.klaar)
      return Response.json({ ok: true, bericht: await vraagClubs(payload, ronde, open.map((c) => c.id)) })
    }
    case 'start': {
      const tot = datum(body.tot)
      if (!tot) return fout('Kies tot wanneer er gestemd wordt.')
      const r = await startStemmen(payload, ronde, tot)
      if ('fout' in r) return fout(r.fout, r.status)
      if (isDemoOmgeving()) await (await import('@/lib/demoruimte/referendum')).demoStemmenErbij(payload, r.ronde)
      return Response.json({ ok: true, verstuurd: r.verstuurd })
    }
    case 'herinner': {
      if (ronde.status !== 'open') return fout('Stemmen staat niet open.', 409)
      const nu = Date.now()
      const lijst = (await deelnemers(payload, ronde.id)).filter((d) => !d.gestemdOp && (!d.verstuurdOp || nu - Date.parse(d.verstuurdOp) > HERINNER_NA))
      return Response.json({ ok: true, verstuurd: await verstuurStembrieven(payload, ronde, lijst) })
    }
    case 'sluit':
      if (ronde.status !== 'open') return fout('Stemmen staat niet open.', 409)
      // De peildatum voor de belofte vastleggen als die nog leeg is.
      await zet({ status: 'gesloten', ...(doc.peildatum ? {} : { peildatum: new Date().toISOString() }) })
      return Response.json({ ok: true })
    case 'heropen': {
      const tot = datum(body.tot)
      if (ronde.status !== 'gesloten') return fout('Deze ronde is niet gesloten.', 409)
      if (!tot) return fout('Kies tot wanneer er gestemd wordt.')
      const andere = await payload.count({ collection: 'referendum-rondes', where: { status: { in: ['doorgeven', 'open'] } }, overrideAccess: true })
      if (andere.totalDocs) return fout('Er loopt al een andere ronde.', 409)
      await zet({ status: 'open', stemmenTot: brusselsNoonUtc(tot).toISOString() })
      return Response.json({ ok: true })
    }
    case 'publiceren': {
      if (ronde.status !== 'gesloten') return fout('Sluit eerst het stemmen.', 409)
      const u = await uitslagVan(payload, ronde)
      if (!u.heren.jaar.length && !u.dames.jaar.length) return fout('Er stemde nog niemand.', 409)
      return Response.json({ ok: true, winnaars: await publiceer(payload, ronde) })
    }
    default:
      return fout('Onbekende actie.')
  }
}
