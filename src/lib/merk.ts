/** Het adres van de site, en meteen haar naam: zo staat ze in het logo, op affiches en in mails. */
export const ADRES = 'krachtbal.live'

/**
 * Hosts waar de site vroeger woonde. Pagina's daar sturen door naar het nieuwe adres (src/middleware.ts), zodra
 * PUBLIC_SERVER_URL naar het nieuwe wijst. De API blijft er antwoorden: de Android-apps, agenda-abonnementen en de
 * dagelijkse taken kennen het oude adres nog.
 */
export const OUDE_ADRESSEN = ['livescore.roodgries.be', 'www.krachtbal.live']

/** Waar moet een pagina op een oud adres naartoe? Null = gewoon tonen. Puur, zie tests/unit/merk.unit.spec.ts. */
export function doorsturen(host: string | null, pad: string, methode: string, basis: string | undefined): string | null {
  if (!host || !basis || (methode !== 'GET' && methode !== 'HEAD') || /^\/(api|admin)(\/|$)/.test(pad)) return null
  let nieuw: URL
  try {
    nieuw = new URL(basis)
  } catch {
    return null
  }
  const hier = host.toLowerCase().replace(/:\d+$/, '')
  // Enkel naar het nieuwe adres zelf: een andere waarde (een Railway-adres, een test) mag niemand wegsturen.
  return OUDE_ADRESSEN.includes(hier) && nieuw.hostname === ADRES ? nieuw.origin : null
}

/**
 * Van welke adressen een ingelogde aanvraag mag komen. Tijdens de overstap zijn dat het oude en het nieuwe, anders
 * weigert het ene adres de logins van het andere. Een test- of demo-omgeving kent enkel zichzelf.
 */
export function eigenAdressen(basis: string): string[] {
  let host = ''
  try {
    host = new URL(basis).hostname
  } catch {
    return [basis]
  }
  const live = [ADRES, ...OUDE_ADRESSEN]
  return live.includes(host) ? [...new Set([basis.replace(/\/+$/, ''), ...live.map((h) => `https://${h}`)])] : [basis]
}
