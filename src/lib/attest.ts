import type { AttestLezing } from './medische-kaart-lezen'

// Het medisch attest: wanneer keurt het systeem het zelf goed, en wanneer kijkt de federatie het na? Puur —
// gedeeld door elke weg waarlangs een attest binnenkomt (de club, het lid of de ouder op "Mijn profiel", de
// QR-pagina, de publieke link /attest) en door de wachtrij van de federatie (lib/attest-server.ts).
//
// Automatisch goedgekeurd enkel als ALLES juist staat:
//   · de QR-code van het lid staat op de foto (het systeem weet van wie het attest is);
//   · het blad is uitgelijnd op de vier hoekmerken (dus de vakjes zijn echt gelezen, niet geschat);
//   · de arts kruiste "geschikt" aan, en het vakje "mag niet hoger" is duidelijk (aangekruist of leeg);
//   · er staat iets in het vak van de stempel en in dat van de handtekening.
// Al de rest kijkt de federatie na: een foto zonder QR (bv. het eigen formulier van de arts), een onduidelijk
// vakje, of "geschikt" niet aangekruist.
//
// Twee wegen, volgens het papier:
//   · met de persoonlijke QR van een lid → rechtstreeks naar de federatie;
//   · blanco (geen lid) → eerst naar de club. Die weet van wie het is, voegt het bij het juiste lid, en dan pas
//     gaat het naar de federatie (lib/attest-club.ts). Is de club niet gekend, dan zoekt de federatie het lid.

export type AttestStatus = 'club' | 'goedgekeurd' | 'nakijken' | 'afgekeurd'

export const ATTEST_STATUS_OPTIONS: { label: string; value: AttestStatus }[] = [
  { label: 'Goedgekeurd', value: 'goedgekeurd' },
  { label: 'Bij de club: van wie is het?', value: 'club' },
  { label: 'Bij de federatie ter nakijken', value: 'nakijken' },
  { label: 'Afgekeurd', value: 'afgekeurd' },
]

export type Beoordeling = { status: AttestStatus; reden: string | null }

export function beoordeelAttest(o: { lid: boolean; viaQr: boolean; lezing: AttestLezing | null; doorFederatie?: boolean; bijClub?: boolean }): Beoordeling {
  if (!o.lid && o.bijClub) return { status: 'club', reden: null }
  if (!o.lid) return { status: 'nakijken', reden: 'Blanco attest: de federatie zoekt het lid op.' }
  if (o.doorFederatie) return { status: 'goedgekeurd', reden: null }
  if (!o.viaQr) return { status: 'nakijken', reden: 'Geen QR-code van het lid op de foto: de federatie kijkt het attest na.' }
  const l = o.lezing
  if (!l || l.uitlijning !== 'merken') {
    return { status: 'nakijken', reden: 'Niet het hele blad stond scherp in beeld: de federatie kijkt het attest na.' }
  }
  if (l.vakjes.geschikt.aangekruist === false) return { status: 'nakijken', reden: 'Het vakje "geschikt voor de krachtbalsport" is niet aangekruist.' }
  if (l.vakjes.geschikt.aangekruist === null) return { status: 'nakijken', reden: 'Het vakje "geschikt" kon niet duidelijk gelezen worden.' }
  if (l.vakjes.nietHoger.aangekruist === null) return { status: 'nakijken', reden: 'Het vakje "mag niet 1 categorie hoger spelen" kon niet duidelijk gelezen worden.' }
  if (l.stempel === false || l.handtekening === false) {
    return { status: 'nakijken', reden: `Er lijkt geen ${[l.stempel === false && 'stempel', l.handtekening === false && 'handtekening'].filter(Boolean).join(' en geen ')} van de arts op te staan.` }
  }
  return { status: 'goedgekeurd', reden: null }
}

/** Wat een blanco attest meebrengt: wie de uploader zegt dat het is (het lid staat er met de hand op). */
export type Opgegeven = {
  naam: string
  geboortedatum: string | null
  club: string | null
  email: string | null
  /** Het lid dat het systeem erbij vond (zelfde naam en geboortedatum), als voorstel voor de federatie. */
  voorstelLid?: number | null
}

const schoon = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max)

/** Een naam in losse woorden, zonder accenten en hoofdletters: "Élise De Cock" → elise, de, cock. */
export const naamWoorden = (s: string): string[] =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** Staan al deze woorden in de naam? De volgorde telt niet ("Kaart Kaat" is "Kaat Kaart"). */
export function naamPast(gezocht: string, naam: string): boolean {
  const woorden = naamWoorden(gezocht)
  const n = naamWoorden(naam)
  return woorden.length > 0 && woorden.every((w) => n.some((x) => x.startsWith(w)))
}

/**
 * Van wie is dit blanco attest? Enkel een voorstel als het er precies één kan zijn: dezelfde naam, en dezelfde
 * geboortedatum als beide gekend zijn. Bij twijfel null: dan kiest de club zelf.
 */
export function voorstelUit(opg: { naam: string; geboortedatum: string | null } | null, leden: { id: number; naam: string; geboren: string }[]): number | null {
  if (!opg || naamWoorden(opg.naam).length < 2) return null
  const zelfde = leden.filter((l) => naamPast(opg.naam, l.naam) && (!opg.geboortedatum || !l.geboren || l.geboren === opg.geboortedatum))
  return zelfde.length === 1 ? zelfde[0]!.id : null
}

/** "Kaat Kaart.jpg" zegt van wie het is; "IMG_2034.jpg" of "scan.pdf" niet. */
export function naamUitBestand(bestand: string): string | null {
  const n = bestand.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return /^[\p{L}.' -]+$/u.test(n) && naamWoorden(n).filter((w) => w.length > 1).length >= 2 ? n.slice(0, 100) : null
}

/** De gegevens van een blanco attest nakijken; null als de naam ontbreekt. */
export function opgegevenUit(invoer: Record<string, unknown>): Opgegeven | null {
  const naam = schoon(invoer.naam, 100)
  if (naam.length < 3) return null
  const g = schoon(invoer.geboortedatum, 10)
  const email = schoon(invoer.email, 120).toLowerCase()
  return {
    naam,
    geboortedatum: /^\d{4}-\d{2}-\d{2}$/.test(g) && !Number.isNaN(Date.parse(g)) ? g : null,
    club: schoon(invoer.club, 100) || null,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
  }
}

/**
 * Een naam zoals we hem tonen aan wie zonder login oplaadt: voornaam en de eerste letter van de familienaam
 * ("Kaat K."). Genoeg om te zien dat het attest bij het juiste kind kwam, zonder een medisch dossier aan een
 * naam te hangen voor wie toevallig de link heeft.
 */
export function korteNaam(voornaam: unknown, naam: unknown): string {
  const vn = String(voornaam ?? '').trim()
  const volledig = String(naam ?? '').trim()
  const delen = volledig.split(/\s+/).filter(Boolean)
  const voor = vn || delen[0] || 'Het lid'
  const rest = vn && volledig.toLowerCase().startsWith(vn.toLowerCase()) ? volledig.slice(vn.length).trim() : delen.slice(1).join(' ')
  return rest ? `${voor} ${rest[0]!.toUpperCase()}.` : voor
}
