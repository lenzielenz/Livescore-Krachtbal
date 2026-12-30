import type { Indeling } from '@/lib/indeling'
import type { ClubRecht } from '@/lib/club-rechten'
import type { PloegKeuze } from '@/lib/functie-zin'
import type { VPloeg } from '@/lib/ploegen-verdelen'
import type { RegistratieInput } from '@/lib/registratie'

/** Een ploeg om uit te kiezen, met voor welke leeftijd en wie ze is. */
export type LidPloeg = PloegKeuze & Pick<VPloeg, 'cat' | 'voor'>

export type ClubLid = {
  id: number
  teamId: number
  /** In de poule of vlinder: dan zegt `teamId` niets over waar hij speelt. */
  indeling: Indeling
  naam: string
  voornaam: string
  achternaam: string
  birthDate: string
  geslacht: string
  soortLid: string
  /** Nog lid: wordt speler zodra zijn gegevens er zijn. */
  wordtSpeler: boolean
  shirtNumber: number
  medischeKeuringOp: string
  attestUrl: string | null
  registratieStatus: string
  afkeurReden: string
  vergunningsstatus: string
  medischAttest: boolean
  actief: boolean
  email: string
  /** Account gekoppeld aan dit dossier (eigen login), of null. */
  login: { id: number; email: string } | null
  /** Wat hij in de club doet: op zijn account, of klaargezet zolang hij er geen heeft (lib/lid-functies.ts). */
  functies: string[]
  functieTeams: number[]
  /** Wat hij in de club mag beheren, op dezelfde manier. Null: de clubbeheerder zelf, die alles mag. */
  rechten: ClubRecht[] | null
  /** E-mailadres van een ouder (jeugd) en diens account, dat het dossier van het kind ziet. */
  ouderEmail: string
  ouder2Email: string
  ouder: { id: number; email: string } | null
  /** Vastspelen: hoe vaak hoger gespeeld, of vast in een hogere reeks (lib/competitieregels.ts). */
  knipjes: string | null
  /** Volledig en nog niet bij de federatie (ingevuld door de lijst). */
  kanIndienen?: boolean
}

/** Wat genoeg is om een kind te kiezen (OuderKind.tsx). */
export type Kind = Pick<ClubLid, 'id' | 'naam' | 'birthDate'>

export const registratieVan = (l: ClubLid): RegistratieInput => ({
  voornaam: l.voornaam,
  achternaam: l.achternaam,
  birthDate: l.birthDate,
  geslacht: l.geslacht,
  soortLid: l.soortLid,
  wordtSpeler: l.wordtSpeler,
  ouderEmail: l.ouderEmail,
  medischeKeuringOp: l.medischeKeuringOp,
  email: l.email,
  heeftAttest: Boolean(l.attestUrl),
  registratieStatus: l.registratieStatus,
  vergunningsstatus: l.vergunningsstatus,
  medischAttest: l.medischAttest,
  actief: l.actief,
})
