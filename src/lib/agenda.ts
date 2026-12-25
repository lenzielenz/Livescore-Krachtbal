// De agenda (/agenda): instaptornooien, opleidingen en activiteiten, met inschrijven. Puur: geen React, geen
// databank (zie agenda-server.ts). Dagen als jjjj-mm-dd en uren als uu:mm, altijd Belgische tijd: zo kan een
// tornooi zonder uur bestaan en verspringt er nooit een dag.

export const AGENDA_SOORTEN = ['instap', 'opleiding', 'activiteit'] as const
export type AgendaSoort = (typeof AGENDA_SOORTEN)[number]
export const AGENDA_NAAM: Record<AgendaSoort, [string, string]> = { instap: ['Instaptornooi', 'Instaptornooien'], opleiding: ['Opleiding', 'Opleidingen'], activiteit: ['Activiteit', 'Activiteiten'] }

/** Inschrijven per persoon (met een account), of met ploegen (de staf van een club). */
export const INSCHRIJVEN = ['nee', 'personen', 'ploegen'] as const
export type Inschrijven = (typeof INSCHRIJVEN)[number]
export const INSTAP_REEKSEN = ['U8', 'U10', 'U12'] as const
export type InstapReeks = (typeof INSTAP_REEKSEN)[number]
export type Aantallen = Partial<Record<InstapReeks, number>>

export type Inschrijving = { id: number; naam: string; clubId: number | null; aantallen: Aantallen; personen: number; opmerking: string }

const DAG = 86_400_000
const schuifDag = (dag: string, n: number) => new Date(Date.parse(`${dag}T12:00:00Z`) + n * DAG).toISOString().slice(0, 10)

/** Zonder eigen datum sluit een instaptornooi een week vooraf (zoals op krachtbal.be), de rest de dag ervoor. */
export const sluitDag = (a: { soort: AgendaSoort; dag: string; sluit: string | null }): string => a.sluit ?? schuifDag(a.dag, a.soort === 'instap' ? -7 : -1)
export const isOpen = (a: { soort: AgendaSoort; dag: string; sluit: string | null; inschrijven: Inschrijven; afgelast: boolean }, vandaag: string): boolean => a.inschrijven !== 'nee' && !a.afgelast && vandaag <= sluitDag(a)

export function leesAantallen(v: unknown): Aantallen {
  const uit: Aantallen = {}
  for (const r of INSTAP_REEKSEN) {
    const n = Math.round(Number((v as Record<string, unknown> | null)?.[r]))
    if (n > 0) uit[r] = Math.min(20, n)
  }
  return uit
}
export const telPloegen = (a: Aantallen): number => INSTAP_REEKSEN.reduce((s, r) => s + (a[r] ?? 0), 0)
/** Hoeveel plaatsen deze inschrijving neemt. */
export const plaatsen = (i: Pick<Inschrijving, 'aantallen' | 'personen'>, soort: Inschrijven): number => (soort === 'ploegen' ? telPloegen(i.aantallen) : i.personen)

/**
 * Wie erbij is en wie wacht, in volgorde van inschrijven. Wordt nergens bewaard: valt er iemand weg, dan schuift de
 * volgende vanzelf door. Wie niet past, houdt een kleinere groep na hem niet tegen.
 */
export function verdeel<T extends Pick<Inschrijving, 'aantallen' | 'personen'>>(lijst: T[], soort: Inschrijven, max: number | null): { ja: T[]; wacht: T[]; bezet: number } {
  const ja: T[] = []
  const wacht: T[] = []
  let bezet = 0
  for (const i of lijst) {
    const n = plaatsen(i, soort)
    if (max == null || bezet + n <= max) {
      ja.push(i)
      bezet += n
    } else wacht.push(i)
  }
  return { ja, wacht, bezet }
}

export const isUur = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/** De instaptornooien op krachtbal.be: "Koekelare - 26/09/2026", met de PDF eronder. */
export function leesInstap(html: string): { plaats: string; dag: string; link: string | null; bron: string }[] {
  const uit = new Map<string, { plaats: string; dag: string; link: string | null; bron: string }>()
  const schoon = html.replace(/<!--[\s\S]*?-->/g, ' ')
  for (const m of schoon.matchAll(/<h\d[^>]*>\s*([^<>]{2,60}?)\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(20\d\d)\s*<\/h\d>([\s\S]*?)(?=<h\d|$)/gi)) {
    const dag = `${m[4]}-${m[3]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`
    if (Number.isNaN(Date.parse(dag)) || !new Date(`${dag}T12:00:00Z`).toISOString().startsWith(dag)) continue
    const href = /href=["']([^"']+\.pdf)["']/i.exec(m[5]!)?.[1]
    let link: string | null = null
    try {
      const u = href ? new URL(href, 'https://www.krachtbal.be/') : null
      if (u && /(^|\.)krachtbal\.be$/i.test(u.hostname)) link = u.href.replace(/^http:/, 'https:')
    } catch {
      // Een kapotte link: het tornooi zelf telt nog.
    }
    const plaats = m[1]!.replace(/&amp;/g, '&')
    const bron = `instap:${dag}:${plaats.toLowerCase()}`
    if (!uit.has(bron)) uit.set(bron, { plaats, dag, link, bron })
  }
  return [...uit.values()]
}

const icsTekst = (t: string) => t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n')

/** Eén activiteit als agendabestand. Zonder uur is het een hele dag. */
export function icsVan(a: { id: number; titel: string; dag: string; uur: string | null; tot: string | null; plaats: string; afgelast: boolean }, url: string, nu: Date): string {
  const d = a.dag.replaceAll('-', '')
  const lokaal = (u: string) => `;TZID=Europe/Brussels:${d}T${u.replace(':', '')}00`
  const eind = a.uur ? (a.tot && a.tot > a.uur ? a.tot : null) : null
  const regels = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Krachtbal Live//Agenda//NL',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Brussels',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'DTSTART:19700329T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'DTSTART:19701025T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:agenda-${a.id}@krachtbal-live`,
    `DTSTAMP:${nu.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    a.uur ? `DTSTART${lokaal(a.uur)}` : `DTSTART;VALUE=DATE:${d}`,
    ...(eind ? [`DTEND${lokaal(eind)}`] : []),
    `SUMMARY:${icsTekst(a.titel)}`,
    ...(a.plaats ? [`LOCATION:${icsTekst(a.plaats)}`] : []),
    `URL:${url}`,
    ...(a.afgelast ? ['STATUS:CANCELLED'] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  // RFC 5545: een regel is hoogstens 75 bytes; de rest gaat verder met een spatie vooraan.
  return regels
    .flatMap((r) => {
      const uit: string[] = []
      let nuR = ''
      for (const c of r) {
        if (new TextEncoder().encode(nuR + c).length > 74) {
          uit.push(nuR)
          nuR = ' '
        }
        nuR += c
      }
      return [...uit, nuR]
    })
    .join('\r\n')
}
