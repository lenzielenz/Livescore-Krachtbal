// De rollen in de demoruimte (zie docs/DEMORUIMTE.md). Puur, ook bruikbaar in de browser: de
// presentatiepagina toont ze als knoppen, de server maakt er demo-accounts van.

export type DemoRol = {
  sleutel: string
  naam: string
  label: string
  icoon: string
  /** Waar je als deze rol het eerst kijkt. */
  start: string
}

export const DEMO_DOMEIN = 'demo.krachtbal.be'
export const demoEmail = (sleutel: string) => `demo-${sleutel}@${DEMO_DOMEIN}`
export const isDemoAccount = (email: unknown) => typeof email === 'string' && email.toLowerCase().endsWith(`@${DEMO_DOMEIN}`)

export const DEMO_ROLLEN: DemoRol[] = [
  { sleutel: 'federatie', naam: 'Fien Federatie', label: 'Federatie', icoon: '🏛️', start: '/federatie' },
  { sleutel: 'clubbeheer', naam: 'Bart Beheerder', label: 'Clubbeheerder Sint-Michiels', icoon: '🏠', start: '/club' },
  { sleutel: 'clubbeheer-baasrode', naam: 'Bea Bauwens', label: 'Clubbeheerder Baasrode', icoon: '🏠', start: '/club' },
  { sleutel: 'coach', naam: 'Chris Coeck', label: 'Coach heren Sint-Michiels', icoon: '📋', start: '/club' },
  { sleutel: 'coach-baasrode', naam: 'Kim Van Damme', label: 'Coach heren Baasrode', icoon: '📋', start: '/club' },
  { sleutel: 'tafel', naam: 'Tina Tafel', label: 'Aantekentafel Sint-Michiels', icoon: '✏️', start: '/club' },
  { sleutel: 'scheidsrechter', naam: 'Karel Fluit', label: 'Scheidsrechter', icoon: '🧑‍⚖️', start: '/profiel' },
  { sleutel: 'speler', naam: 'Jens Aerts', label: 'Speler Baasrode (geblesseerd)', icoon: '🏃', start: '/profiel' },
  { sleutel: 'ouder', naam: 'Olga Peeters', label: 'Ouder van een U14-speler', icoon: '👪', start: '/profiel' },
  { sleutel: 'supporter', naam: 'Sam Supporter', label: 'Supporter', icoon: '📣', start: '/live' },
]

export const demoRol = (sleutel: string) => DEMO_ROLLEN.find((r) => r.sleutel === sleutel) ?? null

// ── Eigen accounts in de proefomgeving ───────────────────────────────────────────────────────────
// Naast de gedeelde demo-rollen maakt elke tester een eigen account: een loginnaam + eigen wachtwoord,
// een club en een rol. Het e-mailadres is <loginnaam>@proef.krachtbal.be: er gaan nooit mails naar echte
// mensen, het account is herkenbaar als tester (blijft bij opnieuw klaarzetten, telt niet als "echt").

export const PROEF_DOMEIN = 'proef.krachtbal.be'
export const isTesterAccount = (email: unknown) => typeof email === 'string' && email.toLowerCase().endsWith(`@${PROEF_DOMEIN}`)

export type TesterRol = 'federatie' | 'clubbeheerder' | 'clubmedewerker' | 'coach' | 'trainer' | 'scheidsrechter'

export const TESTER_ROLLEN: { sleutel: TesterRol; label: string; uitleg: string; club: boolean; ploeg: boolean; start: string }[] = [
  { sleutel: 'clubbeheerder', label: 'Clubbeheerder', uitleg: 'beheert de hele club: leden, ploegen, staf, facturen', club: true, ploeg: false, start: '/club' },
  { sleutel: 'clubmedewerker', label: 'Clubmedewerker', uitleg: 'secretariaat, tafel, wedstrijddag', club: true, ploeg: false, start: '/club' },
  { sleutel: 'coach', label: 'Coach', uitleg: 'selectie en opstelling van één ploeg', club: true, ploeg: true, start: '/club' },
  { sleutel: 'trainer', label: 'Trainer', uitleg: 'trainingen en aanwezigheden van één ploeg', club: true, ploeg: true, start: '/club' },
  { sleutel: 'federatie', label: 'Federatie', uitleg: 'kalender, leden, boetes, scheidsrechters, alles', club: false, ploeg: false, start: '/federatie' },
  { sleutel: 'scheidsrechter', label: 'Scheidsrechter', uitleg: 'eigen wedstrijden, controle, rapport, vergoeding', club: false, ploeg: false, start: '/scheidsrechter/portaal' },
]
export const testerRol = (s: unknown) => TESTER_ROLLEN.find((r) => r.sleutel === s) ?? null

/** Loginnaam → e-mailadres van het testaccount, of null als de naam niet bruikbaar is (3–40 tekens). */
export function loginNaarEmail(loginnaam: unknown): string | null {
  if (typeof loginnaam !== 'string') return null
  const t = loginnaam.trim().toLowerCase()
  if (t.endsWith(`@${PROEF_DOMEIN}`)) return loginNaarEmail(t.slice(0, -PROEF_DOMEIN.length - 1))
  // Een echt e-mailadres is geen loginnaam: dat zou er een vreemd account van maken (en hoort hier niet).
  if (t.includes('@')) return null
  const schoon = t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s_]+/g, '.')
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '')
  return schoon.length >= 3 && schoon.length <= 40 ? `${schoon}@${PROEF_DOMEIN}` : null
}
