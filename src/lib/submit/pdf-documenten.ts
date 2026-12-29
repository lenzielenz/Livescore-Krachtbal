import { PDFDocument } from 'pdf-lib'

import { nieuwFormulier } from './pdf-ongeval'

// De ondertekende documenten van de federatie die niet het wedstrijdblad zijn: het
// scheidsrechtersrapport (RCVK item 27) en de uitleenovereenkomst (item 45). Zelfde opmaak en zelfde
// WinAnsi-veilige tekst als de ongevalsaangifte (pdf-ongeval.ts). De PDF wordt telkens opnieuw
// gemaakt uit het record — dat verandert na de handtekening niet meer, dus de PDF ook niet.

export type Handtekening = { rol: string; naam: string | null; op: string | null }

export type SrRapportPdfData = {
  nummer: number
  wedstrijd: string
  datum: string
  reeks?: string
  scheidsrechter: string
  aanleidingen: string[]
  relaas: string
  bijlagen: string[]
  ondertekend: Handtekening
  status: string
  besluit?: string | null
}

export async function generateSrRapportPdf(d: SrRapportPdfData): Promise<Uint8Array> {
  const { doc, line, veld, witregel, grey } = await nieuwFormulier()
  line('SCHEIDSRECHTERSRAPPORT', { size: 14, b: true })
  line(`Aan het scheidsrechterscomité - KVKBF (RCVK item 27) - rapport nr. ${d.nummer}`, { color: grey, size: 9, gap: 20 })

  line('Wedstrijd', { b: true, size: 11 })
  veld('Wedstrijd', d.wedstrijd)
  veld('Datum', d.datum)
  if (d.reeks) veld('Reeks', d.reeks)
  veld('Scheidsrechter', d.scheidsrechter)
  witregel()

  line('Aanleiding', { b: true, size: 11 })
  for (const a of d.aanleidingen) line(`- ${a}`, { size: 10, inspring: 10 })
  witregel()

  line('Relaas van de feiten', { b: true, size: 11 })
  for (const alinea of d.relaas.split(/\n+/)) line(alinea, { size: 10, inspring: 10 })
  witregel()

  if (d.bijlagen.length) {
    line('Bijlagen', { b: true, size: 11 })
    for (const b of d.bijlagen) line(`- ${b}`, { size: 9, inspring: 10 })
    witregel()
  }

  line('Ondertekening', { b: true, size: 11 })
  veld(d.ondertekend.rol, d.ondertekend.naam ? `${d.ondertekend.naam} - digitaal ondertekend op ${d.ondertekend.op ?? ''}` : undefined)
  witregel()

  line('Behandeling door het comité', { b: true, size: 11 })
  veld('Status', d.status)
  if (d.besluit) line(d.besluit, { size: 10, inspring: 10 })
  return doc.save()
}

export type UitleningPdfData = {
  nummer: number
  speler: { naam: string; adres: string; geboortedatum: string; leeftijd: string; categorie: string }
  vanClub: string
  naarClub: string
  ploeg: string
  competitie: string
  handtekeningen: Handtekening[]
  status: string
  toelichting?: string | null
}

export async function generateUitleningPdf(d: UitleningPdfData): Promise<Uint8Array> {
  const { doc, line, veld, witregel, grey } = await nieuwFormulier()
  line('OVEREENKOMST UITLENEN JEUGDSPELER', { size: 14, b: true })
  line(`KVKBF - RCVK item 45 - overeenkomst nr. ${d.nummer}`, { color: grey, size: 9, gap: 20 })

  line('Speler', { b: true, size: 11 })
  veld('Naam', d.speler.naam)
  veld('Adres', d.speler.adres)
  veld('Geboortedatum', d.speler.geboortedatum)
  veld('Leeftijd', d.speler.leeftijd)
  veld('Categorie', d.speler.categorie)
  witregel()

  line('Partijen', { b: true, size: 11 })
  veld('Uitlenende club', d.vanClub)
  veld('Ontvangende club', d.naarClub)
  veld('Ploeg', d.ploeg)
  veld('Geldig voor de competitie', d.competitie)
  witregel()

  line(
    'De uitlenende club leent bovenstaande jeugdspeler uit aan de ontvangende club, voor de duur van de vermelde competitie. De speler blijft lid van de uitlenende club. Deze overeenkomst geldt pas na bevestiging door de federatie.',
    { size: 10 },
  )
  witregel(10)

  line('Handtekeningen', { b: true, size: 11 })
  for (const h of d.handtekeningen) veld(h.rol, h.naam ? `${h.naam} - digitaal ondertekend op ${h.op ?? ''}` : undefined)
  witregel()
  veld('Status', d.status)
  if (d.toelichting) line(d.toelichting, { size: 9, inspring: 10, color: grey })
  return doc.save()
}

export type OpzegbriefData = { speler: { naam: string; adres: string; geboortedatum: string; lidnummer: string; minderjarig: boolean }; club: string; federatie: string }

/** De opzegbrief van een speler: twee bladen, één voor de club en één voor de federatie (decreet 24 juli 1996, art. 3). */
export async function generateOpzegbriefPdf(d: OpzegbriefData): Promise<Uint8Array> {
  const uit = await PDFDocument.create()
  for (const aan of [d.club || '..............................................', d.federatie]) {
    const { doc, line, veld, witregel, grey } = await nieuwFormulier()
    line('AANGETEKEND', { b: true, size: 11, gap: 22 })
    line('Aan', { color: grey, size: 9 })
    line(aan, { size: 11, gap: 26 })
    line('OPZEGGING VAN HET LIDMAATSCHAP', { size: 14, b: true, gap: 22 })
    const stip = '..............................................'
    veld('Naam', d.speler.naam || stip)
    veld('Geboortedatum', d.speler.geboortedatum || stip)
    veld('Adres', d.speler.adres || stip)
    veld('Lidnummer', d.speler.lidnummer || stip)
    veld('Club', d.club || stip)
    witregel()
    line('Ik beëindig mijn lidmaatschap van deze club, volgens artikel 3 van het decreet van 24 juli 1996 over het statuut van de niet-professionele sportbeoefenaar. Dit gaat in op 1 juli.', { size: 11 })
    witregel()
    line('Er mag geen enkele vergoeding gevraagd of betaald worden voor deze overgang (artikel 3, paragraaf 2).', { size: 11 })
    witregel(30)
    veld('Datum', stip)
    witregel(8)
    veld('Handtekening', stip)
    if (d.speler.minderjarig || !d.speler.naam) {
      witregel(8)
      veld('Handtekening ouder of voogd', stip)
    }
    witregel(30)
    line('Verstuur beide brieven aangetekend tussen 1 en 30 juni. De poststempel telt. Bewaar het bewijs van de post.', { size: 9, color: grey })
    const [blad] = await uit.copyPages(doc, [0])
    uit.addPage(blad)
  }
  return uit.save()
}

export type TuchtPdfData = { nummer: number; soort: 'uitnodiging' | 'beslissing'; instantie: string; betrokkene: string; club: string; feiten: string; zitting?: { op: string; plaats: string }; minderjarig?: boolean; beslissing?: { tekst: string; motivering: string; op: string; door: string }; beroepTot?: string | null }

/** De uitnodiging of de gemotiveerde beslissing van een tuchtzaak (RVIO art. 7). */
export async function generateTuchtPdf(d: TuchtPdfData): Promise<Uint8Array> {
  const { doc, line, veld, witregel, grey } = await nieuwFormulier()
  line(d.soort === 'uitnodiging' ? 'UITNODIGING OM GEHOORD TE WORDEN' : 'BESLISSING', { size: 14, b: true })
  line(`KVKBF - ${d.instantie} - zaak nr. ${d.nummer}`, { color: grey, size: 9, gap: 20 })
  veld('Betrokkene', d.betrokkene)
  if (d.club) veld('Club', d.club)
  witregel()
  line('Feiten', { b: true, size: 11 })
  for (const a of d.feiten.split(/\n+/)) line(a, { size: 10, inspring: 10 })
  witregel()
  if (d.soort === 'uitnodiging' && d.zitting) {
    line('Zitting', { b: true, size: 11 })
    veld('Wanneer', d.zitting.op)
    veld('Waar', d.zitting.plaats)
    witregel()
    line('Je mag het dossier inkijken, je verhaal doen, getuigen vragen en je laten bijstaan of vertegenwoordigen door iemand van je keuze.', { size: 10 })
    if (d.minderjarig) line('Wie jonger is dan 18, komt samen met een ouder, voogd of iemand van de club.', { size: 10 })
    line('Kom je niet zonder geldige reden, dan kan je geschorst worden tot je verschijnt.', { size: 10 })
  }
  if (d.soort === 'beslissing' && d.beslissing) {
    line('Beslissing', { b: true, size: 11 })
    line(d.beslissing.tekst, { size: 12, b: true, inspring: 10 })
    witregel()
    line('Motivering', { b: true, size: 11 })
    for (const a of d.beslissing.motivering.split(/\n+/)) line(a, { size: 10, inspring: 10 })
    witregel()
    veld('Beslist op', d.beslissing.op)
    veld('Namens het comité', d.beslissing.door)
    witregel()
    if (d.beroepTot) line(`Niet akkoord? Je kan in beroep gaan tot en met ${d.beroepTot}.`, { size: 10 })
  }
  return doc.save()
}

/** Het brevet van een scheidsrechter (RVIO art. 6.3 en 40). */
export async function generateBrevetPdf(d: { naam: string; nr: string; op: string }): Promise<Uint8Array> {
  const { doc, line, veld, witregel, grey } = await nieuwFormulier()
  line('BREVET SCHEIDSRECHTER KRACHTBAL', { size: 16, b: true })
  line('Koninklijke Vlaamse Krachtbalfederatie vzw', { color: grey, size: 10, gap: 28 })
  line(d.naam, { size: 22, b: true, gap: 26 })
  line('slaagde voor het theoretisch en praktisch examen en legde een gunstige stage af.', { size: 11 })
  witregel()
  if (d.nr) veld('Brevetnummer', d.nr)
  veld('Toegekend op', d.op)
  witregel()
  line('Geldig samen met een vergunning voor het lopende seizoen.', { size: 9, color: grey })
  return doc.save()
}
