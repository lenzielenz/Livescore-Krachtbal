import type { FedIcon, FedNavItem } from './federatie-nav'
import type { PlatformBlok } from './platform-nav'

// Start (/hub) als eigen dashboard. Iedereen kiest zijn tegels uit alles waar hij recht op heeft:
//   live       wat nu telt: Kom je?, mijn wedstrijden, te doen…
//   bord       een kanbanbord waar je meteen kaarten op zet
//   knop       elk scherm uit het menu, als snelkoppeling
// Bewaard per gebruiker (users.dashboard). Wie niets koos, krijgt de standaard; die volgt je rechten. Wie
// wel koos en later een recht bijkrijgt, krijgt de nieuwe standaardtegels er onderaan bij: `ken` onthoudt
// welke standaardtegels er al waren, zodat een weggehaalde tegel weg blijft.
//
// Puur: geen React, geen databank.

/** klein = 1 vak, breed = 2, vol = de hele rij. */
export type Maat = 's' | 'm' | 'l'
export type Tegel = { k: string; g: Maat }
export type TegelKeuze = { k: string; titel: string; icoon: FedIcon; groep: string; href?: string; maten: Maat[]; g: Maat; standaard: boolean }
export type Indeling = { tegels: Tegel[]; ken: string[] }

const ALGEMEEN: [string, string, FedIcon, string][] = [
  ['live', 'Live', 'stadion', '/live'],
  ['stand', 'Rangschikking', 'statistieken', '/rangschikking'],
  ['clubs', 'Clubs', 'clubs', '/clubs'],
  ['tornooi', 'Tornooien', 'beker', '/tornooi'],
  ['beker', 'Bekerfinale', 'beker', '/bekerfinale'],
  ['nieuwsblad', 'Nieuws', 'bladen', '/nieuws'],
  ['kantine', 'Kantinescherm', 'tv', '/kantine'],
  ['pronostiek', 'Pronostiek', 'pronostiek', '/pronostiek'],
  ['fans', 'Supporters', 'accounts', '/fans'],
  ['paspoort', 'Paspoort', 'referendum', '/profiel/paspoort'],
  ['scorecard', 'Scorecard', 'progressie', '/profiel/scorecard'],
  ['wrapped', 'Wrapped', 'pronostiek', '/wrapped'],
  ['weekendplan', 'Weekendplan', 'weekend', '/weekendplan'],
  ['ideeenbus', 'Ideeënbus', 'pronostiek', '/ideeenbus'],
  ['krachtbal', 'Zo speel je krachtbal', 'fluiten', '/krachtbal'],
  ['quiz', 'Test je kennis', 'referendum', '/krachtbal/quiz'],
  ['info', 'Info & contact', 'info', '/info'],
  ['documenten', 'Documenten', 'documenten', '/documenten'],
  ['nieuwsbrief', 'Nieuwsbrief', 'nieuwsbrief', '/nieuwsbrief'],
  ['agenda', 'Agenda', 'kalender', '/agenda'],
  ['bestellen', 'Ballen bestellen', 'bestellen', '/bestellen'],
  ['uitleg', 'Zo werkt het', 'reglement', '/uitleg'],
]
const ALGEMEEN_START = new Set(['kantine', 'pronostiek', 'weekendplan', 'wrapped', 'ideeenbus', 'uitleg'])

export type Wie = { speelt: boolean; ingelogd: boolean; clubstaf: boolean; berichten?: boolean; borden: { id: number; naam: string }[] }

/** Alles waaruit deze gebruiker kan kiezen, in de volgorde van de standaard. */
export function catalogus(blokken: PlatformBlok[], w: Wie): TegelKeuze[] {
  const heeft = (k: string) => blokken.some((b) => b.key === k)
  const uit: TegelKeuze[] = []
  const live = (aan: boolean | undefined, k: string, titel: string, icoon: FedIcon, g: Maat = 'l', standaard = true) => {
    if (aan) uit.push({ k, titel, icoon, groep: 'Live', maten: ['m', 'l'], g, standaard })
  }
  live(w.berichten, 'belangrijk', 'Belangrijk', 'berichten')
  live(w.speelt, 'blijf', 'Blijf je?', 'leden')
  live(w.speelt, 'kom', 'Kom je?', 'aanwezigheid')
  // Wat moet gebeuren staat naast de snelle ingangen van datzelfde blok: twee tegels van een halve rij.
  const blok = (key: string) => {
    const b = blokken.find((x) => x.key === key)
    if (b) uit.push({ k: `blok-${key}`, titel: b.titel, icoon: 'dashboard', groep: 'Live', maten: ['m', 'l'], g: 'm', standaard: true })
  }
  live(heeft('scheidsrechter'), 'fluiten', 'Ik fluit', 'fluiten', 'm')
  blok('scheidsrechter')
  live(w.clubstaf, 'doen-club', 'Te doen: club', 'oefeningen', 'm')
  blok('club')
  live(heeft('federatie'), 'doen-federatie', 'Te doen: federatie', 'oefeningen', 'm')
  blok('federatie')
  blok('taken')
  live(heeft('federatie'), 'aanvragen', 'Aanvragen', 'bord')
  live(w.berichten, 'berichten', 'Berichten', 'berichten', 'm')
  for (const b of w.borden) uit.push({ k: `bord-${b.id}`, titel: b.naam, icoon: 'bord', groep: 'Borden', maten: ['m', 'l'], g: 'l', standaard: false })
  live(w.speelt, 'vervoer', 'Vervoer & taken', 'uitleningen')
  live(w.speelt, 'lidgeld', 'Lidgeld', 'geld')
  live(w.speelt, 'coach', 'Van je coach', 'training')
  live(true, 'wedstrijden', 'Mijn wedstrijden', 'wedstrijden')
  const knop = (i: Pick<FedNavItem, 'key' | 'label' | 'icon' | 'href'>, groep: string, standaard: boolean) =>
    uit.push({ k: `knop-${i.key}`, titel: i.label, icoon: i.icon, groep, href: i.href, maten: ['s', 'm'], g: 's', standaard })
  for (const b of blokken) {
    for (const g of b.groepen) for (const i of g.items) knop(i, b.titel, b.key === 'jij' && (i.key === 'profiel' || i.key === 'badges'))
  }
  for (const [key, label, icon, href] of ALGEMEEN) {
    if (key === 'paspoort' || key === 'scorecard' ? w.ingelogd : true) knop({ key: `a-${key}`, label, icon, href }, 'Krachtbal', ALGEMEEN_START.has(key))
  }
  live(true, 'nieuws', 'Laatste nieuws', 'bladen')
  live(true, 'app', 'Aantekenapp', 'aantekenaars', 'l', w.clubstaf || heeft('federatie') || heeft('taken'))
  // Hetzelfde scherm kan in twee blokken zitten: één tegel volstaat.
  const gezien = new Set<string>()
  return uit.filter((t) => !gezien.has(t.k) && gezien.add(t.k))
}

export const standaard = (keuzes: TegelKeuze[]): Tegel[] => keuzes.filter((t) => t.standaard).map(({ k, g }) => ({ k, g }))

const MAX = 80

/** Wat er bewaard is of binnenkomt, opgeschoond: enkel wat bestaat en mag, geen dubbels, een geldige maat. */
export function leesTegels(v: unknown, keuzes: TegelKeuze[]): Tegel[] | null {
  if (!Array.isArray(v)) return null
  const ken = new Map(keuzes.map((t) => [t.k, t]))
  const uit = new Map<string, Tegel>()
  for (const x of v.slice(0, MAX) as Record<string, unknown>[]) {
    const t = typeof x?.k === 'string' ? ken.get(x.k) : undefined
    if (!t || uit.has(t.k)) continue
    uit.set(t.k, { k: t.k, g: t.maten.includes(x.g as Maat) ? (x.g as Maat) : t.g })
  }
  return [...uit.values()]
}

/** De tegels die nu op Start komen. */
export function indeling(bewaard: unknown, keuzes: TegelKeuze[]): { tegels: Tegel[]; eigen: boolean } {
  const b = bewaard && typeof bewaard === 'object' ? (bewaard as Partial<Indeling>) : null
  const mijn = b ? leesTegels(b.tegels, keuzes) : null
  if (!b || !mijn) return { tegels: standaard(keuzes), eigen: false }
  const ken = new Set(Array.isArray(b.ken) ? b.ken : [])
  const erbij = standaard(keuzes).filter((t) => !ken.has(t.k) && !mijn.some((m) => m.k === t.k))
  return { tegels: [...mijn, ...erbij], eigen: true }
}

/** Wat we bewaren. Ook wat iemand vroeger al kende, blijft gekend: een recht dat even wegvalt, brengt niets terug. */
export function teBewaren(tegels: Tegel[], keuzes: TegelKeuze[], vorig: unknown): Indeling {
  const oud = (vorig as Partial<Indeling> | null)?.ken
  return { tegels, ken: [...new Set([...(Array.isArray(oud) ? oud.filter((x): x is string => typeof x === 'string') : []), ...standaard(keuzes).map((t) => t.k)])].slice(0, 200) }
}
