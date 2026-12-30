// Waar kom je terecht na het inloggen? Altijd bij de wedstrijden, voor elk account. Enkel wie via een
// link inlogt (een uitnodiging, "Log in om deze match aan te tekenen") gaat naar de pagina van die link.
export const NA_INLOGGEN = '/'

/** Enkel een pad binnen de site: nooit een externe URL, anders is de login een open redirect. */
export function naInloggen(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : NA_INLOGGEN
}
