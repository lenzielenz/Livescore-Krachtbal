// Het ledenbestand van de federatie in één keer inlezen (/beheer/ledenbestand). Hier de regels, puur en
// getest: welke kolom is wat, en wat betekent één rij. De databank staat in lib/ledenbestand-server.ts.
//
// De federatie gebruikt nu een ander platform; hoe haar uitvoer eruitziet, weten we niet op voorhand. Dus
// herkennen we de kolommen aan hun titel, en als die niets zegt aan wat erin staat. De gebruiker kan elke
// kolom nog zelf aanduiden voor er iets gebeurt.

export const LB_VELDEN = [
  'naam', 'voornaam', 'achternaam', 'geboortedatum', 'geslacht', 'club', 'ploeg', 'nummer', 'soort', 'email', 'telefoon', 'straat', 'huisnummer', 'postcode', 'gemeente', 'nationaliteit', 'ouderEmail', 'keuring', 'lidSinds',
] as const
export type LbVeld = (typeof LB_VELDEN)[number]
export type LbKolommen = Partial<Record<LbVeld, number>>

export const LB_LABEL: Record<LbVeld, string> = {
  naam: 'Volledige naam', voornaam: 'Voornaam', achternaam: 'Naam', geboortedatum: 'Geboortedatum', geslacht: 'Geslacht', club: 'Club', ploeg: 'Ploeg', nummer: 'Lidnummer', soort: 'Soort lid',
  email: 'E-mail', telefoon: 'Telefoon', straat: 'Straat', huisnummer: 'Huisnummer', postcode: 'Postcode', gemeente: 'Gemeente', nationaliteit: 'Nationaliteit', ouderEmail: 'E-mail ouder', keuring: 'Medische keuring', lidSinds: 'Lid sinds',
}

const plat = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const kaal = (s: unknown) => plat(s).replace(/[^a-z0-9]/g, '')

/** Titels per veld, van meest naar minst precies. Eén keer raak = die kolom is bezet. */
const TITELS: [LbVeld, RegExp][] = [
  ['ouderEmail', /^(emailouder|ouderemail|mailouder|emailouder1|emailvader|emailmoeder|mailouders|emailouders)/],
  ['email', /^(email|emailadres|mail|mailadres|epost)/],
  ['voornaam', /^(voornaam|firstname|prenom|roepnaam)$/],
  ['achternaam', /^(achternaam|familienaam|lastname|nomdefamille|surname)$/],
  ['geboortedatum', /^(geboortedatum|geboren|gebdatum|geboorte|datumgeboorte|birthdate|dateofbirth|geboortedag|gebdat)/],
  ['geslacht', /^(geslacht|gender|sexe|mv|sekse)$/],
  ['club', /^(club|vereniging|clubnaam|naamclub|clubs)$/],
  ['ploeg', /^(ploeg|team|ploegnaam|teamnaam|reeks|elftal|groep)$/],
  ['nummer', /^(lidnummer|vergunningsnummer|vergunning|vergunningnr|lidnr|aansluitingsnummer|nummerlid|licentie|licentienummer|licentienr|federatienummer|stamnummer|lidmaatschapsnummer|kaartnummer)$/],
  ['soort', /^(soort|soortlid|type|typelid|lidtype|functie|statuut|categorielid)$/],
  ['telefoon', /^(telefoon|tel|gsm|telefoonnummer|gsmnummer|mobiel|telefoonnr|gsmnr)/],
  ['huisnummer', /^(huisnummer|huisnr|nr|nummer)$/],
  ['straat', /^(straat|adres|straatennummer|straatnaam|address)/],
  ['postcode', /^(postcode|postnummer|zip|pc)$/],
  ['gemeente', /^(gemeente|woonplaats|stad|plaats|city)$/],
  ['nationaliteit', /^(nationaliteit|nationality)$/],
  ['keuring', /^(keuring|medischekeuring|medischattest|datumkeuring|keuringsdatum|attest|medisch|medischekaart|datummedischattest)/],
  ['lidSinds', /^(lidsinds|aansluitdatum|aansluitingsdatum|ingeschrevenop|inschrijvingsdatum|aangeslotenop|startdatum)$/],
  ['naam', /^(naam|volledigenaam|naamvoornaam|voornaamnaam|naamenvoornaam|lid|name|fullname|speler)$/],
]

/** jjjj-mm-dd, of null. Verstaat ook dd/mm/jjjj, dd-mm-jj en een tijdstip erachter. */
export function leesDatum(v: unknown): string | null {
  const s = String(v ?? '').trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  let [j, mnd, d] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]
  if (!m) {
    m = /^(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{4}|\d{2})\b/.exec(s)
    if (!m) return null
    ;[d, mnd, j] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (j < 100) j += j > 30 ? 1900 : 2000
  }
  const t = new Date(Date.UTC(j, mnd - 1, d))
  if (j < 1900 || t.getUTCFullYear() !== j || t.getUTCMonth() !== mnd - 1 || t.getUTCDate() !== d) return null
  return t.toISOString().slice(0, 10)
}

export function leesGeslacht(v: unknown): 'm' | 'v' | null {
  const s = kaal(v)
  if (/^(m|man|jongen|heer|mannelijk|male|h)$/.test(s)) return 'm'
  if (/^(v|vrouw|meisje|dame|vrouwelijk|female|f|d|w)$/.test(s)) return 'v'
  return null
}
/** Speler of gewoon lid. Leeg of onbekend = speler: dat is wat de meeste leden zijn. */
export function leesSoort(v: unknown): 'speler' | 'lid' {
  const s = plat(v).trim()
  if (/\b(niet|non)[ -]?(spelend|speler|actief)/.test(s)) return 'lid'
  if (/\bspele(r|nd)/.test(s)) return 'speler'
  return /\b(bestuur|gewoon|trainer|coach|scheidsrechter|official|vrijwillig|steunend|erelid|ere-?lid|afgevaardigde|sympathisant)/.test(s) || s === 'lid' ? 'lid' : 'speler'
}
const isMail = (v: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? '').trim())

/** Herkent de titelrij (hoogstens de tiende rij) en welke kolom wat is. */
export function herkenKolommen(rijen: string[][], clubs: string[] = []): { titelrij: number; kolommen: LbKolommen } {
  let titelrij = -1
  let beste: LbKolommen = {}
  for (let i = 0; i < Math.min(10, rijen.length); i++) {
    const k: LbKolommen = {}
    const bezet = new Set<number>()
    for (const [veld, re] of TITELS) {
      if (k[veld] != null) continue
      const c = rijen[i]!.findIndex((cel, n) => !bezet.has(n) && re.test(kaal(cel)))
      if (c >= 0) {
        k[veld] = c
        bezet.add(c)
      }
    }
    if (Object.keys(k).length > Object.keys(beste).length) {
      beste = k
      titelrij = i
    }
  }
  if (Object.keys(beste).length < 2) {
    beste = {}
    titelrij = -1
  }
  // "Naam" naast "Voornaam" is de familienaam.
  if (beste.naam != null && beste.voornaam != null && beste.achternaam == null) {
    beste.achternaam = beste.naam
    delete beste.naam
  }
  // Wat de titel niet zei, zegt de inhoud.
  const data = rijen.slice(titelrij + 1, titelrij + 201)
  const breedte = Math.max(0, ...rijen.slice(0, 50).map((r) => r.length))
  const vrij = () => Array.from({ length: breedte }, (_, c) => c).filter((c) => !Object.values(beste).includes(c))
  const kernen = new Set(clubs.map(kaal))
  const zoek = (veld: LbVeld, raak: (v: string) => boolean, deel: number) => {
    if (beste[veld] != null) return
    for (const c of vrij()) {
      const gevuld = data.map((r) => String(r[c] ?? '').trim()).filter(Boolean)
      if (gevuld.length && gevuld.filter(raak).length / gevuld.length >= deel) {
        beste[veld] = c
        return
      }
    }
  }
  zoek('email', isMail, 0.7)
  zoek('geboortedatum', (v) => leesDatum(v) != null, 0.8)
  zoek('geslacht', (v) => leesGeslacht(v) != null, 0.9)
  zoek('club', (v) => kernen.has(kaal(v)), 0.4)
  zoek('postcode', (v) => /^[1-9]\d{3}$/.test(v), 0.9)
  return { titelrij, kolommen: beste }
}

export type LbRij = {
  /** Rijnummer in het bestand, 1-gebaseerd. */
  nr: number
  voornaam: string
  achternaam: string
  geboortedatum: string | null
  geslacht: 'm' | 'v' | null
  club: string
  ploeg: string
  nummer: string
  soort: 'speler' | 'lid'
  email: string
  telefoon: string
  straat: string
  postcode: string
  gemeente: string
  nationaliteit: string
  ouderEmail: string
  keuring: string | null
  lidSinds: string | null
  /** Waarom deze rij niet ingelezen kan worden. */
  fout: string | null
}

/** "DE SMET Jan" of "Jan De Smet": hoofdletters vooraan zijn de familienaam; anders is het eerste woord de voornaam. */
export function splitsNaam(volledig: string): { voornaam: string; achternaam: string } {
  const s = volledig.replace(/\s+/g, ' ').trim()
  if (s.includes(',')) {
    const [a, v] = s.split(',')
    return { voornaam: (v ?? '').trim(), achternaam: a!.trim() }
  }
  const w = s.split(' ')
  const hoofd = w.findIndex((x) => x !== x.toUpperCase() || x.length < 2)
  if (hoofd > 0 && w[0]!.length > 1) return { voornaam: w.slice(hoofd).join(' '), achternaam: w.slice(0, hoofd).join(' ') }
  return { voornaam: w[0] ?? '', achternaam: w.slice(1).join(' ') }
}

/** VAN DEN BERGH → Van den Bergh; een naam die al hoofd- en kleine letters heeft, blijft zoals ze is. */
export function netteNaam(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  if (!t || (t !== t.toUpperCase() && t !== t.toLowerCase())) return t
  const klein = new Set(['den', 'der', 'de', 'ter', 'ten'])
  return t.toLowerCase().split(' ').map((w, i) => (i > 0 && klein.has(w) ? w : w.replace(/(^|[-'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()))).join(' ')
}

export function leesRijen(rijen: string[][], titelrij: number, k: LbKolommen, vasteClub = ''): LbRij[] {
  const cel = (r: string[], v: LbVeld) => (k[v] == null ? '' : String(r[k[v]!] ?? '').replace(/\s+/g, ' ').trim())
  return rijen
    .map((r, i) => ({ r, nr: i + 1 }))
    .slice(titelrij + 1)
    .filter(({ r }) => r.some((c) => String(c ?? '').trim()))
    .map(({ r, nr }) => {
      const heel = cel(r, 'naam')
      const uitHeel = heel ? splitsNaam(heel) : { voornaam: '', achternaam: '' }
      const voornaam = netteNaam(cel(r, 'voornaam') || uitHeel.voornaam).slice(0, 60)
      const achternaam = netteNaam(cel(r, 'achternaam') || uitHeel.achternaam).slice(0, 60)
      const gb = cel(r, 'geboortedatum')
      const geboortedatum = leesDatum(gb)
      const mail = cel(r, 'email').toLowerCase()
      const ouder = cel(r, 'ouderEmail').toLowerCase()
      const pc = cel(r, 'postcode').replace(/^B-?/i, '')
      const uit: LbRij = {
        nr,
        voornaam,
        achternaam,
        geboortedatum,
        geslacht: leesGeslacht(cel(r, 'geslacht')),
        club: cel(r, 'club') || vasteClub,
        ploeg: cel(r, 'ploeg'),
        nummer: cel(r, 'nummer').slice(0, 40),
        soort: leesSoort(cel(r, 'soort')),
        email: isMail(mail) ? mail : '',
        telefoon: cel(r, 'telefoon').slice(0, 25),
        straat: [cel(r, 'straat'), cel(r, 'huisnummer')].filter(Boolean).join(' ').slice(0, 120),
        postcode: pc.slice(0, 10),
        gemeente: netteNaam(cel(r, 'gemeente')).slice(0, 80),
        nationaliteit: cel(r, 'nationaliteit').slice(0, 40),
        ouderEmail: isMail(ouder) ? ouder : '',
        keuring: leesDatum(cel(r, 'keuring')),
        lidSinds: leesDatum(cel(r, 'lidSinds')),
        fout: null,
      }
      uit.fout = !voornaam || !achternaam ? 'Naam onvolledig' : gb && !geboortedatum ? `Geboortedatum "${gb}" klopt niet` : !uit.club ? 'Geen club' : null
      return uit
    })
}

/** Sleutel van een persoon: alle woorden van de naam, volgorde en accenten maken niet uit. */
export const persoonSleutel = (naam: string): string => plat(naam).split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ')

export type LbBestaand = { id: number; naam: string; geboortedatum: string | null; nummer: string; clubId: number | null }
/** 'club' = de club is nog niet gekozen; 'fout' = de rij zelf is onleesbaar of overgeslagen. */
export type LbSoort = 'nieuw' | 'bestaat' | 'andereClub' | 'club' | 'dubbel' | 'fout'

export type LbIndex = { perNummer: Map<string, LbBestaand>; perNaam: Map<string, LbBestaand[]> }
export function indexeer(lijst: LbBestaand[]): LbIndex {
  const perNummer = new Map<string, LbBestaand>()
  const perNaam = new Map<string, LbBestaand[]>()
  for (const b of lijst) {
    if (b.nummer) perNummer.set(kaal(b.nummer), b)
    const k = persoonSleutel(b.naam)
    perNaam.set(k, [...(perNaam.get(k) ?? []), b])
  }
  return { perNummer, perNaam }
}

/**
 * Wie is dit? Op lidnummer, anders op naam met dezelfde geboortedatum. Een naamgenoot zonder geboortedatum
 * telt enkel in dezelfde club: twee mensen die toevallig zo heten, mogen nooit één lid worden.
 */
export function zoekBestaand(r: LbRij, clubId: number | null, ix: LbIndex): LbBestaand | null {
  const opNummer = r.nummer ? ix.perNummer.get(kaal(r.nummer)) : undefined
  // Een nummer kan verkeerd overgetypt zijn: de naam moet minstens een woord gemeen hebben.
  if (opNummer && persoonSleutel(opNummer.naam).split(' ').some((w) => persoonSleutel(`${r.voornaam} ${r.achternaam}`).split(' ').includes(w))) return opNummer
  const naam = ix.perNaam.get(persoonSleutel(`${r.voornaam} ${r.achternaam}`)) ?? []
  const zelfde = naam.find((b) => r.geboortedatum && b.geboortedatum === r.geboortedatum)
  if (zelfde) return zelfde
  const inClub = naam.filter((b) => clubId != null && b.clubId === clubId && (!b.geboortedatum || !r.geboortedatum))
  return inClub.length === 1 ? inClub[0]! : null
}
