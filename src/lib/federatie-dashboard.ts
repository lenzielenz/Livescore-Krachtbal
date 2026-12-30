import type { Payload, Where } from 'payload'

import { vervallenFacturen } from './facturatie-server'
import { eindrondeStatus } from './competitieregels'
import { formatDateBE } from './datetime'
import type { FedIcon } from './federatie-nav'
import { getScoreMode } from './score-mode'

// Wat staat er voor de federatie nog te doen? Eén lijst opdrachten, elk met één zin en de plek waar je het
// oplost. Gelezen bij elke paginalading van /federatie: enkel tellingen, geen zware aggregaties.

export type Taak = {
  sleutel: string
  icoon: FedIcon
  /** Wat je moet doen, als opdracht: "Scheidsrechters aanduiden". */
  titel: string
  /** Waarover het gaat, met het aantal erin: "100 wedstrijden in de komende 2 weken". */
  zin: string
  aantal: number
  /** 'rood' = moet nu, 'oranje' = deze week, 'groen' = niets te doen. */
  dringend: 'rood' | 'oranje' | 'groen'
  href: string
}

const DAG = 86_400_000
const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}
const meer = (n: number, een: string, meerv: string) => `${n} ${n === 1 ? een : meerv}`

const COMPETITIE: Where[] = [{ analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }]

export async function federatieTaken(payload: Payload, nu: Date = new Date()): Promise<Taak[]> {
  const t = nu.getTime()
  const verplaatsingenOpen = await payload
    .count({ collection: 'verplaatsingsaanvragen', where: { status: { equals: 'wacht_federatie' } }, overrideAccess: true })
    .catch(() => ({ totalDocs: 0 }))
  const inschrijvingenOpen = await payload
    .count({ collection: 'inschrijvingen', where: { status: { equals: 'ingediend' } }, overrideAccess: true })
    .catch(() => ({ totalDocs: 0 }))
  const boetesOpen = await payload
    .count({ collection: 'boetes', where: { status: { in: ['voorstel', 'betwist', 'betaling_gemeld'] } }, overrideAccess: true })
    .catch(() => ({ totalDocs: 0 }))
  const klachtenOpen = await payload
    .count({ collection: 'klachten', where: { status: { equals: 'open' } }, overrideAccess: true })
    .catch(() => ({ totalDocs: 0 }))
  const iso = (ms: number) => new Date(ms).toISOString()

  const [registraties, komend, live, recentAf, clubs, beheerders, kaarten, ongevallen, afgelast, attesten, vervallen, modus] = await Promise.all([
    payload.count({ collection: 'players', where: { registratieStatus: { equals: 'ingediend' } }, overrideAccess: true }),
    payload.find({
      collection: 'matches',
      // Afgelaste wedstrijden staan apart (taak "Afgelaste wedstrijden"), niet als opstelling of scheidsrechter te regelen.
      where: { and: [...COMPETITIE, { status: { equals: 'scheduled' } }, { afgelast: { not_equals: true } }, { date: { greater_than_equal: iso(t) } }, { date: { less_than: iso(t + 14 * DAG) } }] },
      sort: 'date',
      depth: 0,
      limit: 500,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'matches',
      where: { and: [...COMPETITIE, { status: { equals: 'live' } }, { date: { less_than: iso(t - 4 * 3600_000) } }] },
      depth: 0,
      limit: 50,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'matches',
      // Een uitslag die van krachtbal.be komt, heeft daar haar blad: bij ons is er geen in te dienen.
      where: { and: [...COMPETITIE, { status: { equals: 'finished' } }, { autoImported: { not_equals: true } }, { date: { greater_than_equal: iso(t - 30 * DAG) } }, { date: { less_than_equal: iso(t) } }] },
      sort: '-date',
      depth: 0,
      limit: 500,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({ collection: 'clubs', where: { analyseOnly: { not_equals: true } }, depth: 0, limit: 500, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'users', where: { roles: { contains: 'club-beheerder' } }, depth: 0, limit: 2000, pagination: false, overrideAccess: true }),
    payload.count({ collection: 'medische-kaart-aanvragen', where: { status: { equals: 'aangevraagd' } }, overrideAccess: true }),
    payload.count({ collection: 'accidents', where: { status: { equals: 'ingediend' } }, overrideAccess: true }),
    payload.count({ collection: 'afgelastingen', where: { status: { equals: 'gemeld' } }, overrideAccess: true }),
    payload.count({ collection: 'medische-attesten', where: { status: { equals: 'nakijken' } }, overrideAccess: true }),
    vervallenFacturen(payload).catch(() => []),
    getScoreMode(payload),
  ])
  // In de supportersmodus is er geen opstelling en geen blad: daar valt dan niets aan te doen.
  const metBlad = modus === 'federatie'

  const matchIds = [...komend.docs, ...recentAf.docs].map((m) => Number(m.id))
  const bladen = matchIds.length
    ? await payload.find({ collection: 'matchsheets', where: { match: { in: matchIds } }, depth: 0, limit: matchIds.length, pagination: false, overrideAccess: true })
    : { docs: [] }
  const bladVan = new Map(bladen.docs.map((b) => [relId(b.match), b]))

  const zonderRef = komend.docs.filter((m) => relId(bladVan.get(Number(m.id))?.assignedReferee) == null)
  const binnen48 = komend.docs.filter((m) => new Date(String(m.date)).getTime() < t + 2 * DAG)
  const opstellingOpen = !metBlad ? [] : binnen48.filter((m) => {
    const b = bladVan.get(Number(m.id))
    return !b?.homeLineupConfirmed || !b?.awayLineupConfirmed
  })
  const nietIngediend = !metBlad ? [] : recentAf.docs.filter((m) => bladVan.get(Number(m.id))?.status !== 'ingediend')

  // Clubs met ploegen maar zonder iemand die de club kan beheren: die club kan niets registreren.
  const metBeheerder = new Set(beheerders.docs.map((u) => relId(u.club)).filter((x): x is number => x != null))
  const ploegen = await payload.find({ collection: 'teams', where: { analyseOnly: { not_equals: true } }, depth: 0, limit: 2000, pagination: false, overrideAccess: true })
  const clubsMetPloeg = new Set(ploegen.docs.map((p) => relId(p.club)).filter((x): x is number => x != null))
  const zonderLogin = clubs.docs.filter((c) => clubsMetPloeg.has(Number(c.id)) && !metBeheerder.has(Number(c.id)))

  const kleur = (n: number, rood: boolean): Taak['dringend'] => (n === 0 ? 'groen' : rood ? 'rood' : 'oranje')

  // Eindrondes volgens de regels: klaar om te starten (het systeem maakt ze zelf aan na de volgende
  // afgelopen wedstrijd) of al aangemaakt in de laatste 14 dagen (kalender nakijken).
  const eindRegels = await payload.find({ collection: 'competitieregels', where: { and: [{ soort: { equals: 'eindronde' } }, { actief: { equals: true } }] }, depth: 0, limit: 20, overrideAccess: true })
  const eindItems: string[] = []
  for (const r of eindRegels.docs) {
    const st = await eindrondeStatus(payload, r as never).catch(() => null)
    if (!st) continue
    if (st.bestaat) {
      const er = await payload.findByID({ collection: 'eindrondes', id: st.bestaat, depth: 0, overrideAccess: true }).catch(() => null)
      if (er && t - new Date(String(er.createdAt)).getTime() < 14 * DAG) eindItems.push(`${st.naam}: kijk de kalender na`)
    } else if (st.klaar) eindItems.push(`${st.naam}: ${st.doorgaan.length} ploegen gaan door`)
  }
  const eersteRefDatum = zonderRef[0] ? new Date(String(zonderRef[0].date)).getTime() : Infinity

  const eersteRef = zonderRef[0] ? formatDateBE(String(zonderRef[0].date), { weekday: 'long', day: 'numeric', month: 'long' }) : ''

  return [
    { sleutel: 'registraties', icoon: 'leden', titel: 'Spelers goedkeuren', zin: `${meer(registraties.totalDocs, 'speler wacht', 'spelers wachten')} op je goedkeuring`, aantal: registraties.totalDocs, dringend: kleur(registraties.totalDocs, registraties.totalDocs > 20), href: '/beheer/leden' },
    { sleutel: 'eindrondes', icoon: 'beker', titel: 'Eindronde nakijken', zin: eindItems[0] ?? '', aantal: eindItems.length, dringend: kleur(eindItems.length, false), href: '/federatie/reglement' },
    { sleutel: 'verplaatsingen', icoon: 'verplaatsen', titel: 'Verplaatsingen beslissen', zin: `${meer(verplaatsingenOpen.totalDocs, 'club vraagt', 'keer vraagt een club')} een andere datum`, aantal: verplaatsingenOpen.totalDocs, dringend: kleur(verplaatsingenOpen.totalDocs, false), href: '/beheer/planner' },
    { sleutel: 'inschrijvingen', icoon: 'inschrijvingen', titel: 'Inschrijvingen verwerken', zin: `${meer(inschrijvingenOpen.totalDocs, 'club schreef haar ploegen in', 'clubs schreven hun ploegen in')}`, aantal: inschrijvingenOpen.totalDocs, dringend: kleur(inschrijvingenOpen.totalDocs, false), href: '/beheer/inschrijvingen' },
    { sleutel: 'klachten', icoon: 'klachten', titel: 'Klachten beslissen', zin: `${meer(klachtenOpen.totalDocs, 'klacht', 'klachten')} over een wedstrijdblad`, aantal: klachtenOpen.totalDocs, dringend: kleur(klachtenOpen.totalDocs, true), href: '/beheer/klachten' },
    { sleutel: 'boetes', icoon: 'boetes', titel: 'Boetes beoordelen', zin: `${meer(boetesOpen.totalDocs, 'boete wacht', 'boetes wachten')} op je beslissing`, aantal: boetesOpen.totalDocs, dringend: kleur(boetesOpen.totalDocs, false), href: '/beheer/boetes' },
    { sleutel: 'afgelastingen', icoon: 'afgelast', titel: 'Nieuwe datum kiezen', zin: `${meer(afgelast.totalDocs, 'afgelaste wedstrijd', 'afgelaste wedstrijden')}`, aantal: afgelast.totalDocs, dringend: kleur(afgelast.totalDocs, false), href: '/beheer/afgelastingen' },
    { sleutel: 'ongevallen', icoon: 'ongevallen', titel: 'Ongevallen behandelen', zin: `${meer(ongevallen.totalDocs, 'volledig dossier', 'volledige dossiers')}`, aantal: ongevallen.totalDocs, dringend: kleur(ongevallen.totalDocs, false), href: '/ongevallen' },
    { sleutel: 'facturen', icoon: 'facturen', titel: 'Onbetaalde facturen opvolgen', zin: `${meer(vervallen.length, 'factuur is', 'facturen zijn')} over de vervaldatum`, aantal: vervallen.length, dringend: kleur(vervallen.length, false), href: '/beheer/facturen' },
    { sleutel: 'attesten', icoon: 'leden', titel: 'Doktersattesten nakijken', zin: `${meer(attesten.totalDocs, 'attest is', 'attesten zijn')} niet leesbaar of onvolledig`, aantal: attesten.totalDocs, dringend: kleur(attesten.totalDocs, false), href: '/beheer/attesten' },
    { sleutel: 'kaarten', icoon: 'leden', titel: 'Medische kaarten bezorgen', zin: `${meer(kaarten.totalDocs, 'kaart', 'kaarten')} aangevraagd`, aantal: kaarten.totalDocs, dringend: kleur(kaarten.totalDocs, false), href: '/beheer/leden#kaarten' },
    { sleutel: 'scheidsrechters', icoon: 'scheidsrechters', titel: 'Scheidsrechters aanduiden', zin: `${meer(zonderRef.length, 'wedstrijd', 'wedstrijden')} zonder, de eerste op ${eersteRef}`, aantal: zonderRef.length, dringend: kleur(zonderRef.length, eersteRefDatum < t + 3 * DAG), href: '/beheer/scheidsrechters' },
    { sleutel: 'opstellingen', icoon: 'oefeningen', titel: 'Opstellingen opvragen', zin: `${meer(opstellingOpen.length, 'wedstrijd', 'wedstrijden')} binnen 48 uur zonder opstelling`, aantal: opstellingOpen.length, dringend: kleur(opstellingOpen.length, true), href: '/beheer/wedstrijden' },
    { sleutel: 'bladen', icoon: 'bladen', titel: 'Wedstrijdbladen afwerken', zin: `${meer(nietIngediend.length, 'gespeelde wedstrijd', 'gespeelde wedstrijden')} zonder blad`, aantal: nietIngediend.length, dringend: kleur(nietIngediend.length, false), href: '/beheer/wedstrijden?filter=bladen' },
    { sleutel: 'live', icoon: 'live', titel: 'Wedstrijden afsluiten', zin: `${meer(live.docs.length, 'wedstrijd staat', 'wedstrijden staan')} al meer dan 4 uur live`, aantal: live.docs.length, dringend: kleur(live.docs.length, true), href: '/beheer/wedstrijden?filter=live' },
    { sleutel: 'clubs', icoon: 'clubs', titel: 'Clubs uitnodigen', zin: `${meer(zonderLogin.length, 'club heeft', 'clubs hebben')} nog geen login`, aantal: zonderLogin.length, dringend: kleur(zonderLogin.length, false), href: '/beheer/clubs' },
  ]
}
