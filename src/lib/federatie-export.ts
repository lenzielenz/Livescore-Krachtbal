import type { CollectionSlug, Payload, Where } from 'payload'

import { competitionWhere } from './analyse-access'
import { maakZip, type ZipBestand } from './zip'

// Alles van de federatie in één bestand: een zip met één CSV per soort gegevens, te openen in Excel. Zo hangt de
// federatie nooit vast aan dit platform. Een vaste lijst, geen "alles behalve": een nieuwe collection gaat er pas in als
// iemand ze hier bewust bij zet. Niet erin: wachtwoorden en sessies, privéberichten, training en voeding (van de speler
// en zijn club), en medische stukken (die gaan apart en versleuteld, zie docs/FEDERATIEFLOW.md).
// Privé-analyses van een club (analyseOnly) zijn van die club en gaan niet mee.
const EIGEN = competitionWhere()
const VAN_MATCH: Where = { 'match.analyseOnly': { not_equals: true } }
export const EXPORT: { slug: CollectionSlug; naam: string; velden?: string[]; waar?: Where }[] = [
  { slug: 'clubs', naam: 'clubs', waar: EIGEN },
  { slug: 'teams', naam: 'ploegen', waar: EIGEN },
  { slug: 'players', naam: 'leden', waar: EIGEN },
  { slug: 'users', naam: 'accounts', velden: ['name', 'email', 'roles', 'club', 'player', 'official'] },
  { slug: 'officials', naam: 'scheidsrechters' },
  { slug: 'sr-loopbanen', naam: 'scheidsrechters-brevet' },
  { slug: 'sr-evaluaties', naam: 'scheidsrechters-evaluaties' },
  { slug: 'sr-rapporten', naam: 'scheidsrechters-rapporten' },
  { slug: 'matches', naam: 'wedstrijden', waar: EIGEN, velden: ['title', 'date', 'seizoen', 'reeks', 'category', 'status', 'homeTeam', 'awayTeam', 'simpleScore', 'afgelast', 'bekerCode', 'bekerRonde', 'eindronde', 'testVoor', 'plaats', 'finishedAt'] },
  { slug: 'matchsheets', naam: 'wedstrijdbladen', waar: VAN_MATCH, velden: ['match', 'status', 'assignedReferee', 'geflotenDoor', 'assignedLinesman', 'officials', 'homeLineup', 'awayLineup', 'wedstrijdstart', 'wedstrijdeinde', 'refereeKm', 'forfait', 'uitsluitingen', 'voorbehoud', 'opmerkingen'] },
  { slug: 'throws', naam: 'worpen', waar: VAN_MATCH, velden: ['match', 'period', 'gameClock', 'throwNumber', 'team', 'player', 'type', 'outcome', 'distance', 'zone', 'landingX', 'landingY', 'caughtBy', 'tappedBy'] },
  { slug: 'seizoenen', naam: 'seizoenen' },
  { slug: 'kampioenen', naam: 'kampioenen' },
  { slug: 'bekerwinnaars', naam: 'bekerwinnaars' },
  { slug: 'inschrijvingen', naam: 'inschrijvingen' },
  { slug: 'clubwissels', naam: 'clubwissels' },
  { slug: 'uitleningen', naam: 'uitleningen' },
  { slug: 'tuchtzaken', naam: 'tuchtzaken' },
  { slug: 'sanctions', naam: 'knipjes' },
  { slug: 'klachten', naam: 'klachten' },
  { slug: 'boetes', naam: 'boetes' },
  { slug: 'facturen', naam: 'facturen' },
  { slug: 'betalingen', naam: 'betalingen' },
  { slug: 'organen', naam: 'comites' },
  { slug: 'algemene-vergaderingen', naam: 'algemene-vergaderingen' },
  { slug: 'reglementen', naam: 'reglementen' },
  { slug: 'paginas', naam: 'infopaginas' },
  { slug: 'news', naam: 'nieuws' },
  { slug: 'nieuwsbrief-abonnees', naam: 'nieuwsbrief-abonnees', velden: ['email', 'club', 'status', 'sinds'] },
]
/** Medische velden en geheimen blijven eruit, ook als ze ooit op een gewone collection staan. */
const NOOIT = /^(hash|salt|sessions|resetPassword.*|loginAttempts|lockUntil|token|.*Token|geheim|.*Secret|medisch.*|medicatie|allergie.*|huisarts.*|bloedgroep|analyse.*|_.*)$/i

const cel = (v: unknown): string => {
  if (v == null) return ''
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  // Een cel die met = + - @ begint, voert Excel uit als formule. Een gewoon (negatief) getal mag.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
/** Puur: rijen naar een CSV die Excel meteen juist opent. */
export function naarCsv(rijen: Record<string, unknown>[], velden?: string[]): string {
  const kop = velden ? ['id', ...velden] : [...new Set(rijen.flatMap((r) => Object.keys(r)))].filter((k) => !NOOIT.test(k))
  return '\uFEFF' + [kop.join(';'), ...rijen.map((r) => kop.map((k) => cel(r[k])).join(';'))].join('\r\n')
}

export async function exportTellen(payload: Payload): Promise<{ naam: string; aantal: number }[]> {
  return Promise.all(EXPORT.map(async (e) => ({ naam: e.naam, aantal: (await payload.count({ collection: e.slug, where: e.waar, overrideAccess: true })).totalDocs })))
}

export async function maakExport(payload: Payload, nu: Date = new Date()): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const bestanden: ZipBestand[] = []
  // Eén na één en per bladzijde: de databank blijft intussen vrij voor een wedstrijd.
  for (const e of EXPORT) {
    const rijen: Record<string, unknown>[] = []
    for (let page = 1; ; page++) {
      const r = await payload.find({ collection: e.slug, where: e.waar, depth: 0, sort: 'id', limit: 2000, page, overrideAccess: true })
      rijen.push(...(r.docs as unknown as Record<string, unknown>[]))
      if (!r.hasNextPage) break
    }
    bestanden.push({ naam: `${e.naam}.csv`, data: enc.encode(naarCsv(rijen, e.velden)) })
  }
  return maakZip(bestanden, nu)
}
