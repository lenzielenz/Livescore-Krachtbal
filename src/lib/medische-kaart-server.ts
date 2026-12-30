import type { Payload } from 'payload'

import { categorieVoorGeboortedatum } from './age-categories'
import { hasRole, isFederationLevel, userClubId } from './access'
import { formatDateBE } from './datetime'
import { kaartCode, kaartQrs } from './medische-kaart-code'
import { type ScanUitkomst, splitsAttesten } from './medische-kaart-scan'
import { clubStaf, meld, relId } from './meldingen'
import { isOuderVan } from './ouders'
import { clubMagBewerken } from './registratie'
import { type AttestStatus, naamUitBestand } from './attest'
import { attestKlaarmaken } from './attest-bestand'
import { attestOpslaan, clubVoorBlanco, meldBlanco, TWEE_BLADEN } from './attest-server'
import { clubPloegen } from './registratie-server'
import type { MedischeKaartData } from './submit/pdf-medische-kaart'
import { huidigSeizoen } from './uitlening'

// De medische kaart met QR (lib/medische-kaart-code.ts, submit/pdf-medische-kaart.ts): wie welke kaart
// mag afdrukken en opladen, en het opladen zelf — één kaart of een hele stapel. De QR op de foto zegt
// bij welk lid een kaart hoort; de gebruiker hoeft niemand te kiezen.
//
// Wie mag wat (medisch document, GDPR):
//   • de federatie: elk lid;
//   • de staf van een club: de leden van de eigen club (via de ploegen — players.club is bij oude leden leeg);
//   • het lid zelf of een ouder: het eigen dossier (afdrukken en opladen).
// Opladen kan ook zonder login, via de publieke link (lib/attest-server.ts → attestPubliek).

export type Rol = 'federatie' | 'club' | 'lid'
type Speler = Record<string, unknown> & { id: number | string }

export async function kaartRol(payload: Payload, user: unknown, speler: Speler | null): Promise<Rol | null> {
  if (!user || !speler) return null
  if (isFederationLevel(user)) return 'federatie'
  const playerId = Number(speler.id)
  if (relId((user as { player?: unknown }).player) === playerId || isOuderVan(user, playerId)) return 'lid'
  const club = userClubId(user)
  if (club != null && hasRole(user, 'club-beheerder', 'club-medewerker')) {
    if (relId(speler.club) != null && String(relId(speler.club)) === String(club)) return 'club'
    const team = relId(speler.team)
    if (team != null && (await clubPloegen(payload, club)).has(team)) return 'club'
  }
  return null
}

const speler = (payload: Payload, id: number) =>
  payload.findByID({ collection: 'players', id, depth: 0, overrideAccess: true }).then((p) => p as unknown as Speler).catch(() => null)

/**
 * Mag deze gebruiker het attest van dit lid afdrukken? De federatie, de club van het lid, het lid zelf en elke
 * ouder: elk lid heeft zijn eigen attest met QR, en vindt het (of dat van zijn kinderen) op "Mijn profiel".
 */
export async function magKaartAfdrukken(payload: Payload, user: unknown, playerId: number): Promise<boolean> {
  return (await kaartRol(payload, user, await speler(payload, playerId))) != null
}

/** De gegevens voor de PDF van deze leden (in deze volgorde; onbekende ids vallen weg). */
export async function kaartGegevens(payload: Payload, playerIds: number[], basis: string): Promise<MedischeKaartData[]> {
  if (!playerIds.length) return []
  const [res, seizoen] = await Promise.all([
    payload.find({ collection: 'players', where: { id: { in: playerIds } }, depth: 2, limit: playerIds.length, pagination: false, overrideAccess: true }),
    huidigSeizoen(payload),
  ])
  const per = new Map(res.docs.map((p) => [Number(p.id), p as unknown as Record<string, unknown>]))
  const naamVan = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '')
  return playerIds.flatMap((id) => {
    const p = per.get(id)
    if (!p) return []
    const team = p.team && typeof p.team === 'object' ? (p.team as { club?: unknown }) : null
    return [
      {
        playerId: id,
        naam: String(p.name ?? ''),
        geboortedatum: p.birthDate ? formatDateBE(String(p.birthDate)) : null,
        club: naamVan(p.club) || naamVan(team?.club) || null,
        vergunningsnummer: p.vergunningsnummer ? String(p.vergunningsnummer) : null,
        categorie: p.berekendeCategorie ? String(p.berekendeCategorie) : categorieVoorGeboortedatum(p.birthDate ? String(p.birthDate) : null, seizoen.startJaar),
        seizoen: seizoen.label,
        code: kaartCode(id),
        qr: kaartQrs(basis, id),
      },
    ]
  })
}

export type OpgeladenKaart =
  | { bestand: string; ok: true; playerId: number | null; naam: string; viaQr: boolean; status: AttestStatus; reden: string | null; meldingen: string[] }
  | { bestand: string; ok: false; fout: string }

/**
 * Een of meer foto's/scans van ingevulde attesten opladen. Per bestand: de QR lezen → het lid; mag deze
 * gebruiker dat lid? → attest bewaren en beoordelen (lib/attest.ts): alles juist → goedgekeurd (met `datum`
 * als keuringsdatum, anders vandaag); anders kijkt de federatie het na. `voorLid`: het lid waarvoor de
 * gebruiker oplaadt (de pagina achter de QR, of "Mijn profiel"); geldt enkel bij één bestand, en enkel als de
 * foto geen leesbare QR heeft — een attest van een ánder lid wordt geweigerd.
 *
 * Een blanco attest (zonder lid) wacht bij de club op het blad, anders bij de club die oplaadt: haar
 * verantwoordelijke voegt het bij het juiste lid (/club/attesten). Is er geen club, dan zoekt de federatie het lid.
 */
export async function kaartenOpladen(
  payload: Payload,
  user: { id: unknown } & Record<string, unknown>,
  invoer: File[],
  o: { datum?: string | null; voorLid?: number | null } = {},
): Promise<OpgeladenKaart[]> {
  const datum = o.datum && /^\d{4}-\d{2}-\d{2}$/.test(o.datum) ? o.datum : null
  if (datum && (Number.isNaN(Date.parse(datum)) || Date.parse(datum) > Date.now() + 86_400_000)) {
    return invoer.map((b) => ({ bestand: b.name, ok: false as const, fout: 'De datum van de keuring kan niet in de toekomst liggen.' }))
  }
  const uit: OpgeladenKaart[] = []
  const gemeld = new Map<number, { naam: string; club: number | null; rol: Rol }>()
  const bijClub = new Map<number, number>()
  const eigenClub = hasRole(user, 'club-beheerder', 'club-medewerker') ? Number(userClubId(user)) || null : null
  // Elk bestand klaarmaken (iPhone-foto, te groot, verkeerd type) en een stapel in één PDF per blad uit elkaar halen.
  const bestanden: { b: File; scan: ScanUitkomst }[] = []
  for (const f of invoer) {
    const klaar = await attestKlaarmaken(f)
    if (!klaar.ok) {
      uit.push({ bestand: f.name, ok: false, fout: klaar.fout })
      continue
    }
    for (const d of await splitsAttesten(klaar.bestand)) bestanden.push({ b: d.bestand, scan: d.scan })
  }
  for (const { b, scan } of bestanden) {
    if (scan?.anderen) {
      uit.push({ bestand: b.name, ok: false, fout: TWEE_BLADEN })
      continue
    }
    if (scan?.playerId != null && o.voorLid != null && bestanden.length === 1 && scan.playerId !== o.voorLid) {
      uit.push({ bestand: b.name, ok: false, fout: 'Dit is het attest van een ander lid (zie de QR-code). Laad het op bij dat lid.' })
      continue
    }
    const playerId = scan?.playerId ?? (bestanden.length === 1 ? (o.voorLid ?? null) : null)
    if (playerId == null && (isFederationLevel(user) || eigenClub != null)) {
      const club = (await clubVoorBlanco(payload, scan?.clubId)) ?? (isFederationLevel(user) ? null : await clubVoorBlanco(payload, eigenClub))
      if (club) {
        const naam = naamUitBestand(b.name)
        await attestOpslaan(payload, { playerId: null, bestand: b, userId: Number(user.id), via: isFederationLevel(user) ? 'federatie' : 'club', scan, keuringOp: datum, clubId: club.id, opgegeven: naam ? { naam, geboortedatum: null, club: club.naam, email: null } : null })
        uit.push({ bestand: b.name, ok: true, playerId: null, naam: '', viaQr: false, status: 'club', reden: club.id === eigenClub ? null : `Naar ${club.naam}: die weet van wie het is.`, meldingen: [] })
        bijClub.set(club.id, (bijClub.get(club.id) ?? 0) + 1)
        continue
      }
    }
    // De federatie laadt ook kaarten zonder (leesbare) QR op, of blanco kaarten: die komen ter nakijken in
    // /beheer/attesten, waar ze aan het juiste lid toegekend worden.
    if (playerId == null && isFederationLevel(user)) {
      const r = await attestOpslaan(payload, { playerId: null, bestand: b, userId: Number(user.id), via: 'federatie', scan, keuringOp: datum, opgegeven: { naam: b.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 100) || 'Opgeladen door de federatie', geboortedatum: null, club: null, email: null } })
      uit.push({ bestand: b.name, ok: true, playerId: null, naam: '', viaQr: false, status: r.status, reden: 'Lid nog toe te kennen in de lijst hieronder.', meldingen: [] })
      continue
    }
    if (playerId == null) {
      uit.push({
        bestand: b.name,
        ok: false,
        fout: scan?.blanco
          ? 'Dit is een blanco attest: laad het op via de algemene link (/attest), met de naam van het lid.'
          : 'Geen QR-code gevonden. Neem een scherpere foto van het hele blad, of laad het op bij het lid zelf.',
      })
      continue
    }
    const sp = await speler(payload, playerId)
    const rol = await kaartRol(payload, user, sp)
    if (!sp || !rol) {
      uit.push({ bestand: b.name, ok: false, fout: 'Dit attest hoort bij een lid waarvoor je niet mag opladen.' })
      continue
    }
    // Met zijn persoonlijke QR gaat een attest altijd rechtstreeks naar de federatie, ook als zijn registratie daar al ligt.
    if (rol === 'club' && scan?.playerId == null && !clubMagBewerken(sp.registratieStatus as string)) {
      uit.push({ bestand: b.name, ok: false, fout: `${String(sp.name ?? 'Dit lid')} ligt bij de federatie ter goedkeuring; probeer na de beslissing opnieuw.` })
      continue
    }
    const r = await attestOpslaan(payload, { playerId, bestand: b, userId: Number(user.id), via: rol, scan, keuringOp: datum })
    uit.push({ bestand: b.name, ok: true, playerId, naam: String(sp.name ?? ''), viaQr: scan?.playerId != null, status: r.status, reden: r.reden, meldingen: r.meldingen })
    gemeld.set(playerId, { naam: String(sp.name ?? ''), club: relId(sp.club), rol })
  }

  for (const [club, n] of bijClub) await meldBlanco(payload, club, n, Number(user.id))
  // Eén melding per lid; de club krijgt bij een stapel van een lid/ouder er telkens één per lid.
  for (const [, g] of gemeld) {
    if (g.rol === 'lid') {
      await meld(payload, await clubStaf(payload, g.club), {
        titel: `🩺 Nieuw medisch attest voor ${g.naam}`,
        tekst: 'Het lid of een ouder laadde het ingevulde attest op.',
        url: '/club/leden',
      })
    }
  }
  return uit
}
