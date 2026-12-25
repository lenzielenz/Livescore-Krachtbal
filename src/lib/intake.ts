import { clubMagBewerken, isSpeelgerechtigd, ontbreektVoorIndienen, type RegistratieInput } from './registratie'

// De weg van een nieuwe speler: gegevens → dokter → federatie → speelt. Puur; de toestand volgt altijd uit
// het lid en zijn attest zoals ze nu zijn (lib/registratie.ts), er wordt niets extra bewaard.

export const STAPPEN = ['Gegevens', 'Dokter', 'Federatie', 'Speelt'] as const
/** Wat nu moet gebeuren. */
export type Actie = 'gegevens' | 'dokter' | 'nakijken' | 'indienen' | 'federatie' | 'afgekeurd' | 'klaar'
export type Stand = { /** Hoeveel stappen er af zijn (0–4). */ af: number; actie: Actie; tekst: string }

export function intakeStand(p: RegistratieInput & { attestStatus?: string | null; afkeurReden?: string | null }, emailVanaf?: number, nu: Date = new Date()): Stand {
  if (isSpeelgerechtigd(p)) return { af: 4, actie: 'klaar', tekst: 'Mag spelen' }
  if (!clubMagBewerken(p.registratieStatus)) return { af: 2, actie: 'federatie', tekst: 'Bij de federatie' }
  if (p.registratieStatus === 'afgekeurd') return { af: 1, actie: 'afgekeurd', tekst: p.afkeurReden || 'Afgekeurd' }
  const mist = ontbreektVoorIndienen(p, nu, emailVanaf)
  const gegevens = mist.filter((m) => !/keuring|attest/.test(m))
  if (gegevens.length) return { af: 0, actie: 'gegevens', tekst: `Ontbreekt: ${gegevens.join(', ')}` }
  if (p.heeftAttest && p.attestStatus === 'nakijken') return { af: 1, actie: 'nakijken', tekst: 'Attest wordt nagekeken' }
  if (mist.length) return { af: 1, actie: 'dokter', tekst: 'Naar de dokter' }
  return { af: 2, actie: 'indienen', tekst: 'Klaar om in te dienen' }
}
