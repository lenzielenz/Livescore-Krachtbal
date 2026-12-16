import { createHash, timingSafeEqual } from 'node:crypto'

import { isDemoOmgeving } from '../omgeving'

// Toegang tot de demoruimte. De demo-omgeving is een aparte, publieke URL; met DEMO_TOEGANGSCODE
// gezet, vraagt de demoruimte eerst die code (één keer per toestel, bewaard in een cookie). Zo kan
// een toevallige bezoeker niet midden in je presentatie alles opnieuw klaarzetten.

export const TOEGANG_COOKIE = 'demo-toegang'

const code = () => (process.env.DEMO_TOEGANGSCODE ?? '').trim()
export const codeNodig = () => code().length > 0
export const codeHash = (c: string) => createHash('sha256').update(`krachtbal-demo:${c.trim()}`).digest('hex').slice(0, 32)

/** Mag dit verzoek de demoruimte gebruiken? (enkel in de demo-omgeving, met de code als die gezet is) */
export function demoToegang(cookieWaarde: string | undefined | null): boolean {
  if (!isDemoOmgeving()) return false
  if (!codeNodig()) return true
  return cookieWaarde === codeHash(code())
}

export function cookieUitVerzoek(req: Request, naam: string): string | null {
  const c = req.headers.get('cookie') ?? ''
  for (const deel of c.split(';')) {
    const [k, ...v] = deel.trim().split('=')
    if (k === naam) return decodeURIComponent(v.join('='))
  }
  return null
}

export const cookieRegel = (naam: string, waarde: string, maxAge: number) =>
  `${naam}=${encodeURIComponent(waarde)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`

// Alles wissen (opnieuw klaarzetten, referendum resetten) kan iedereen met de toegangscode — prima voor een
// presentatie. Wordt de demo een proefomgeving waar clubs en federatie weken in werken, zet dan ook
// DEMO_BEHEERCODE: dan wist enkel wie die tweede code kent. Zonder DEMO_BEHEERCODE verandert er niets.
const beheerCode = () => (process.env.DEMO_BEHEERCODE ?? '').trim()
export const beheerNodig = () => beheerCode().length > 0

/** Mag dit verzoek de demowereld wissen? Altijd zonder DEMO_BEHEERCODE, anders enkel met die code. */
export function beheerCodeKlopt(gegeven: unknown): boolean {
  if (!beheerNodig()) return true
  if (typeof gegeven !== 'string' || gegeven.trim() === '') return false
  const a = Buffer.from(codeHash(gegeven), 'utf8')
  const b = Buffer.from(codeHash(beheerCode()), 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** De beheercode uit de JSON-body van een verzoek (`{ beheercode }`), of null. */
export async function beheercodeUitVerzoek(req: Request): Promise<string | null> {
  const body = (await req.json().catch(() => null)) as { beheercode?: unknown } | null
  return typeof body?.beheercode === 'string' ? body.beheercode : null
}
