import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// De nieuwe U12-competitie (speeldag 14 tot 24, januari tot april 2027), uit "U12_deel2_definitief.xlsx" van de federatie.
//
//   · de 27 ploegen uit U12 A en B verhuizen naar hun nieuwe reeks, met hun spelers, coach en wedstrijden. Nummer 1 is de
//     ploeg uit reeks A, nummer 2 die uit reeks B (Ichtegem en Buggenhout: A is 1, B is 2, de ploeg uit reeks B is 3);
//   · HO Beitem 3 en Grenskracht Menen 3 zijn nieuw;
//   · 151 wedstrijden komen op de kalender. Een vrij weekend is geen wedstrijd.
//
// De stand en de uitgestelde wedstrijden van U12 A en B blijven staan. Vindt deze migratie de ploegen niet (een lege of
// een andere databank), dan doet ze niets.

/** Reeks en naam in de heenronde, reeks en naam nu. */
const PLOEGEN: [string, string, string, string][] = [
  ['U12A', 'Avanti Lissewege', 'U12-1', 'Avanti Lissewege 1'],
  ['U12B', 'Avanti Lissewege', 'U12-3', 'Avanti Lissewege 2'],
  ['U12A', 'KBK Ichtegem A', 'U12-1', 'KBK Ichtegem 1'],
  ['U12A', 'KBK Ichtegem B', 'U12-2', 'KBK Ichtegem 2'],
  ['U12B', 'KBK Ichtegem', 'U12-3', 'KBK Ichtegem 3'],
  ['U12B', 't Botterken Baasrode', 'U12-1', 't Botterken Baasrode'],
  ['U12A', 't Klaverken Buggenhout A', 'U12-1', 't Klaverken Buggenhout 1'],
  ['U12A', 't Klaverken Buggenhout B', 'U12-2', 't Klaverken Buggenhout 2'],
  ['U12B', 't Klaverken Buggenhout', 'U12-2', 't Klaverken Buggenhout 3'],
  ['U12A', 'HO Beitem', 'U12-1', 'HO Beitem 1'],
  ['U12B', 'HO Beitem', 'U12-1', 'HO Beitem 2'],
  ['U12A', 'Krachtbal Snellegem', 'U12-2', 'Krachtbal Snellegem 1'],
  ['U12B', 'Krachtbal Snellegem', 'U12-3', 'Krachtbal Snellegem 2'],
  ['U12A', 'KBC Male', 'U12-2', 'KBC Male 1'],
  ['U12B', 'KBC Male', 'U12-3', 'KBC Male 2'],
  ['U12A', 'D&W Koekelare', 'U12-2', 'D&W Koekelare 1'],
  ['U12B', 'D&W Koekelare', 'U12-3', 'D&W Koekelare 2'],
  ['U12A', 'KBC St. Michiels', 'U12-2', 'KBC St. Michiels 1'],
  ['U12B', 'KBC St. Michiels', 'U12-2', 'KBC St. Michiels 2'],
  ['U12A', 'Grenskracht Menen', 'U12-2', 'Grenskracht Menen 1'],
  ['U12B', 'Grenskracht Menen', 'U12-2', 'Grenskracht Menen 2'],
  ['U12A', 'Sporting Brugge', 'U12-2', 'Sporting Brugge'],
  ['U12B', 'KBC Heist', 'U12-2', 'KBC Heist'],
  ['U12A', 'KBC Aalter', 'U12-3', 'KBC Aalter'],
  ['U12A', 'Atlas Varsenare', 'U12-3', 'Atlas Varsenare'],
  ['U12B', 'KRB Jabbeke', 'U12-3', 'KRB Jabbeke'],
  ['U12B', "Buffalo's Sijsele", 'U12-3', "Buffalo's Sijsele"],
]
/** Nieuwe ploegen: reeks, naam, en een ploeg van dezelfde club. */
const NIEUW: [string, string, string][] = [
  ['U12-3', 'HO Beitem 3', 'HO Beitem'],
  ['U12-3', 'Grenskracht Menen 3', 'Grenskracht Menen'],
]
/** Aftrap (UTC), reeks, thuis, bezoekers. */
const KALENDER: [string, string, string, string][] = [
  ['2027-01-09T09:15Z', 'U12-1', 'Avanti Lissewege 1', 'KBK Ichtegem 1'],
  ['2027-01-09T14:30Z', 'U12-1', 't Botterken Baasrode', 't Klaverken Buggenhout 1'],
  ['2027-01-09T12:00Z', 'U12-1', 'HO Beitem 1', 'HO Beitem 2'],
  ['2027-01-09T09:30Z', 'U12-2', 'Krachtbal Snellegem 1', 't Klaverken Buggenhout 2'],
  ['2027-01-09T08:45Z', 'U12-2', 'KBC Male 1', 't Klaverken Buggenhout 3'],
  ['2027-01-09T15:45Z', 'U12-2', 'D&W Koekelare 1', 'KBC St. Michiels 1'],
  ['2027-01-09T08:45Z', 'U12-2', 'Grenskracht Menen 1', 'KBK Ichtegem 2'],
  ['2027-01-09T08:30Z', 'U12-2', 'KBC St. Michiels 2', 'KBC Heist'],
  ['2027-01-09T09:45Z', 'U12-2', 'Grenskracht Menen 2', 'Sporting Brugge'],
  ['2027-01-09T08:30Z', 'U12-3', 'Krachtbal Snellegem 2', 'KRB Jabbeke'],
  ['2027-01-09T09:45Z', 'U12-3', 'KBC Male 2', "Buffalo's Sijsele"],
  ['2027-01-09T14:45Z', 'U12-3', 'D&W Koekelare 2', 'HO Beitem 3'],
  ['2027-01-09T08:15Z', 'U12-3', 'Avanti Lissewege 2', 'KBK Ichtegem 3'],
  ['2027-01-09T12:45Z', 'U12-3', 'Grenskracht Menen 3', 'Atlas Varsenare'],
  ['2027-01-17T11:45Z', 'U12-1', 'KBK Ichtegem 1', 'HO Beitem 1'],
  ['2027-01-17T09:30Z', 'U12-1', 't Klaverken Buggenhout 1', 'Avanti Lissewege 1'],
  ['2027-01-16T14:00Z', 'U12-1', 'HO Beitem 2', 't Botterken Baasrode'],
  ['2027-01-17T09:30Z', 'U12-2', 't Klaverken Buggenhout 2', 'KBC Male 1'],
  ['2027-01-17T10:30Z', 'U12-2', 't Klaverken Buggenhout 3', 'Krachtbal Snellegem 1'],
  ['2027-01-16T12:30Z', 'U12-2', 'KBC St. Michiels 1', 'KBC St. Michiels 2'],
  ['2027-01-17T11:45Z', 'U12-2', 'KBK Ichtegem 2', 'Grenskracht Menen 2'],
  ['2027-01-16T09:30Z', 'U12-2', 'Sporting Brugge', 'D&W Koekelare 1'],
  ['2027-01-16T14:30Z', 'U12-2', 'KBC Heist', 'Grenskracht Menen 1'],
  ['2027-01-17T10:30Z', 'U12-3', 'KRB Jabbeke', 'KBC Male 2'],
  ['2027-01-16T09:00Z', 'U12-3', "Buffalo's Sijsele", 'Krachtbal Snellegem 2'],
  ['2027-01-17T11:45Z', 'U12-3', 'KBK Ichtegem 3', 'Grenskracht Menen 3'],
  ['2027-01-17T10:30Z', 'U12-3', 'Atlas Varsenare', 'D&W Koekelare 2'],
  ['2027-01-16T14:00Z', 'U12-3', 'KBC Aalter', 'Avanti Lissewege 2'],
  ['2027-01-23T10:15Z', 'U12-1', 'Avanti Lissewege 1', 't Botterken Baasrode'],
  ['2027-01-23T15:00Z', 'U12-1', 'HO Beitem 1', 't Klaverken Buggenhout 1'],
  ['2027-01-23T14:00Z', 'U12-1', 'HO Beitem 2', 'KBK Ichtegem 1'],
  ['2027-01-23T09:00Z', 'U12-2', 'Krachtbal Snellegem 1', 'KBC Male 1'],
  ['2027-01-23T13:45Z', 'U12-2', 'D&W Koekelare 1', 't Klaverken Buggenhout 2'],
  ['2027-01-23T10:00Z', 'U12-2', 'KBC St. Michiels 1', 't Klaverken Buggenhout 3'],
  ['2027-01-24T09:15Z', 'U12-2', 'KBK Ichtegem 2', 'KBC St. Michiels 2'],
  ['2027-01-23T13:00Z', 'U12-2', 'Grenskracht Menen 1', 'Grenskracht Menen 2'],
  ['2027-01-23T14:15Z', 'U12-2', 'KBC Heist', 'Sporting Brugge'],
  ['2027-01-23T08:00Z', 'U12-3', 'Krachtbal Snellegem 2', 'KBC Male 2'],
  ['2027-01-23T14:45Z', 'U12-3', 'D&W Koekelare 2', 'KRB Jabbeke'],
  ['2027-01-23T13:00Z', 'U12-3', 'HO Beitem 3', "Buffalo's Sijsele"],
  ['2027-01-23T11:15Z', 'U12-3', 'Avanti Lissewege 2', 'Grenskracht Menen 3'],
  ['2027-01-23T14:00Z', 'U12-3', 'KBC Aalter', 'Atlas Varsenare'],
  ['2027-01-31T10:30Z', 'U12-1', 't Klaverken Buggenhout 1', 'HO Beitem 2'],
  ['2027-01-30T15:15Z', 'U12-1', 't Botterken Baasrode', 'KBK Ichtegem 1'],
  ['2027-01-30T13:30Z', 'U12-1', 'HO Beitem 1', 'Avanti Lissewege 1'],
  ['2027-01-31T10:30Z', 'U12-2', 't Klaverken Buggenhout 2', 'KBC St. Michiels 1'],
  ['2027-01-31T11:30Z', 'U12-2', 't Klaverken Buggenhout 3', 'KBK Ichtegem 2'],
  ['2027-01-30T08:00Z', 'U12-2', 'KBC Male 1', 'Sporting Brugge'],
  ['2027-01-30T12:30Z', 'U12-2', 'D&W Koekelare 1', 'Krachtbal Snellegem 1'],
  ['2027-01-30T14:00Z', 'U12-2', 'KBC St. Michiels 2', 'Grenskracht Menen 1'],
  ['2027-01-30T10:00Z', 'U12-2', 'Grenskracht Menen 2', 'KBC Heist'],
  ['2027-01-31T10:30Z', 'U12-3', 'KRB Jabbeke', 'HO Beitem 3'],
  ['2027-01-30T09:30Z', 'U12-3', "Buffalo's Sijsele", 'KBK Ichtegem 3'],
  ['2027-01-30T09:45Z', 'U12-3', 'KBC Male 2', 'Atlas Varsenare'],
  ['2027-01-30T13:30Z', 'U12-3', 'D&W Koekelare 2', 'Krachtbal Snellegem 2'],
  ['2027-01-30T11:00Z', 'U12-3', 'Grenskracht Menen 3', 'KBC Aalter'],
  ['2027-02-20T08:30Z', 'U12-1', 'Avanti Lissewege 1', 'HO Beitem 2'],
  ['2027-02-21T09:15Z', 'U12-1', 'KBK Ichtegem 1', 't Klaverken Buggenhout 1'],
  ['2027-02-20T12:15Z', 'U12-1', 't Botterken Baasrode', 'HO Beitem 1'],
  ['2027-02-20T12:30Z', 'U12-2', 'Krachtbal Snellegem 1', 'KBC St. Michiels 1'],
  ['2027-02-21T10:15Z', 'U12-2', 'KBK Ichtegem 2', 't Klaverken Buggenhout 2'],
  ['2027-02-20T08:30Z', 'U12-2', 'Sporting Brugge', 't Klaverken Buggenhout 3'],
  ['2027-02-20T10:45Z', 'U12-2', 'Grenskracht Menen 1', 'KBC Male 1'],
  ['2027-02-20T15:30Z', 'U12-2', 'KBC Heist', 'D&W Koekelare 1'],
  ['2027-02-20T08:45Z', 'U12-2', 'Grenskracht Menen 2', 'KBC St. Michiels 2'],
  ['2027-02-20T13:30Z', 'U12-3', 'Krachtbal Snellegem 2', 'HO Beitem 3'],
  ['2027-02-21T08:15Z', 'U12-3', 'KBK Ichtegem 3', 'KRB Jabbeke'],
  ['2027-02-21T10:45Z', 'U12-3', 'Atlas Varsenare', "Buffalo's Sijsele"],
  ['2027-02-20T09:30Z', 'U12-3', 'Avanti Lissewege 2', 'KBC Male 2'],
  ['2027-02-20T14:00Z', 'U12-3', 'KBC Aalter', 'D&W Koekelare 2'],
  ['2027-02-28T11:45Z', 'U12-1', 'KBK Ichtegem 1', 'Avanti Lissewege 1'],
  ['2027-02-28T09:00Z', 'U12-1', 't Klaverken Buggenhout 1', 't Botterken Baasrode'],
  ['2027-02-27T14:00Z', 'U12-1', 'HO Beitem 2', 'HO Beitem 1'],
  ['2027-02-28T10:15Z', 'U12-2', 't Klaverken Buggenhout 2', 'Sporting Brugge'],
  ['2027-02-28T10:15Z', 'U12-2', 't Klaverken Buggenhout 3', 'Grenskracht Menen 1'],
  ['2027-02-27T08:00Z', 'U12-2', 'KBC Male 1', 'KBC Heist'],
  ['2027-02-27T13:45Z', 'U12-2', 'D&W Koekelare 1', 'KBC St. Michiels 2'],
  ['2027-02-27T11:15Z', 'U12-2', 'KBC St. Michiels 1', 'Grenskracht Menen 2'],
  ['2027-02-28T11:30Z', 'U12-2', 'KBK Ichtegem 2', 'Krachtbal Snellegem 1'],
  ['2027-02-28T10:30Z', 'U12-3', 'KRB Jabbeke', 'Atlas Varsenare'],
  ['2027-02-27T09:45Z', 'U12-3', "Buffalo's Sijsele", 'Avanti Lissewege 2'],
  ['2027-02-27T09:45Z', 'U12-3', 'KBC Male 2', 'KBC Aalter'],
  ['2027-02-27T13:00Z', 'U12-3', 'HO Beitem 3', 'Grenskracht Menen 3'],
  ['2027-02-28T11:45Z', 'U12-3', 'KBK Ichtegem 3', 'Krachtbal Snellegem 2'],
  ['2027-03-06T19:00Z', 'U12-1', 'Avanti Lissewege 1', 't Klaverken Buggenhout 1'],
  ['2027-03-06T11:00Z', 'U12-1', 't Botterken Baasrode', 'HO Beitem 2'],
  ['2027-03-06T13:30Z', 'U12-1', 'HO Beitem 1', 'KBK Ichtegem 1'],
  ['2027-03-06T10:30Z', 'U12-2', 'KBC St. Michiels 1', 'KBK Ichtegem 2'],
  ['2027-03-06T08:30Z', 'U12-2', 'Sporting Brugge', 'Krachtbal Snellegem 1'],
  ['2027-03-06T08:00Z', 'U12-2', 'Grenskracht Menen 1', 't Klaverken Buggenhout 2'],
  ['2027-03-06T15:15Z', 'U12-2', 'KBC Heist', 't Klaverken Buggenhout 3'],
  ['2027-03-06T12:30Z', 'U12-2', 'KBC St. Michiels 2', 'KBC Male 1'],
  ['2027-03-06T09:00Z', 'U12-2', 'Grenskracht Menen 2', 'D&W Koekelare 1'],
  ['2027-03-06T12:30Z', 'U12-3', 'HO Beitem 3', 'KBK Ichtegem 3'],
  ['2027-03-07T09:45Z', 'U12-3', 'Atlas Varsenare', 'Krachtbal Snellegem 2'],
  ['2027-03-06T17:00Z', 'U12-3', 'Avanti Lissewege 2', 'KRB Jabbeke'],
  ['2027-03-06T14:00Z', 'U12-3', 'KBC Aalter', "Buffalo's Sijsele"],
  ['2027-03-06T10:00Z', 'U12-3', 'Grenskracht Menen 3', 'D&W Koekelare 2'],
  ['2027-03-14T11:30Z', 'U12-1', 'KBK Ichtegem 1', 'HO Beitem 2'],
  ['2027-03-14T11:30Z', 'U12-1', 't Klaverken Buggenhout 1', 'HO Beitem 1'],
  ['2027-03-14T10:30Z', 'U12-1', 't Botterken Baasrode', 'Avanti Lissewege 1'],
  ['2027-03-13T09:00Z', 'U12-2', 'Krachtbal Snellegem 1', 'Grenskracht Menen 1'],
  ['2027-03-14T11:30Z', 'U12-2', 't Klaverken Buggenhout 2', 'KBC Heist'],
  ['2027-03-14T12:45Z', 'U12-2', 't Klaverken Buggenhout 3', 'KBC St. Michiels 2'],
  ['2027-03-13T08:00Z', 'U12-2', 'KBC Male 1', 'Grenskracht Menen 2'],
  ['2027-03-14T10:30Z', 'U12-2', 'KBK Ichtegem 2', 'D&W Koekelare 1'],
  ['2027-03-13T09:30Z', 'U12-2', 'Sporting Brugge', 'KBC St. Michiels 1'],
  ['2027-03-13T08:00Z', 'U12-3', 'Krachtbal Snellegem 2', 'Avanti Lissewege 2'],
  ['2027-03-14T10:15Z', 'U12-3', 'KRB Jabbeke', 'KBC Aalter'],
  ['2027-03-13T09:45Z', 'U12-3', 'KBC Male 2', 'Grenskracht Menen 3'],
  ['2027-03-14T08:15Z', 'U12-3', 'KBK Ichtegem 3', 'D&W Koekelare 2'],
  ['2027-03-14T11:45Z', 'U12-3', 'Atlas Varsenare', 'HO Beitem 3'],
  ['2027-03-20T10:15Z', 'U12-1', 'Avanti Lissewege 1', 'HO Beitem 1'],
  ['2027-03-21T10:15Z', 'U12-1', 'KBK Ichtegem 1', 't Botterken Baasrode'],
  ['2027-03-20T12:30Z', 'U12-1', 'HO Beitem 2', 't Klaverken Buggenhout 1'],
  ['2027-03-20T14:15Z', 'U12-2', 'D&W Koekelare 1', 'KBC Male 1'],
  ['2027-03-21T09:15Z', 'U12-2', 'KBK Ichtegem 2', 'Sporting Brugge'],
  ['2027-03-20T09:00Z', 'U12-2', 'Grenskracht Menen 1', 'KBC St. Michiels 1'],
  ['2027-03-20T13:00Z', 'U12-2', 'KBC Heist', 'Krachtbal Snellegem 1'],
  ['2027-03-20T09:45Z', 'U12-2', 'KBC St. Michiels 2', 't Klaverken Buggenhout 2'],
  ['2027-03-20T10:00Z', 'U12-2', 'Grenskracht Menen 2', 't Klaverken Buggenhout 3'],
  ['2027-03-20T15:15Z', 'U12-3', 'D&W Koekelare 2', 'KBC Male 2'],
  ['2027-03-21T08:15Z', 'U12-3', 'KBK Ichtegem 3', 'Atlas Varsenare'],
  ['2027-03-20T11:15Z', 'U12-3', 'Avanti Lissewege 2', 'HO Beitem 3'],
  ['2027-03-20T13:00Z', 'U12-3', 'Krachtbal Snellegem 2', 'KBC Aalter'],
  ['2027-03-20T11:00Z', 'U12-3', 'Grenskracht Menen 3', "Buffalo's Sijsele"],
  ['2027-04-11T10:30Z', 'U12-1', 't Klaverken Buggenhout 1', 'KBK Ichtegem 1'],
  ['2027-04-10T13:30Z', 'U12-1', 'HO Beitem 1', 't Botterken Baasrode'],
  ['2027-04-10T12:30Z', 'U12-1', 'HO Beitem 2', 'Avanti Lissewege 1'],
  ['2027-04-10T08:00Z', 'U12-2', 'Krachtbal Snellegem 1', 'KBC St. Michiels 2'],
  ['2027-04-11T10:30Z', 'U12-2', 't Klaverken Buggenhout 2', 'Grenskracht Menen 2'],
  ['2027-04-11T11:45Z', 'U12-2', 't Klaverken Buggenhout 3', 'D&W Koekelare 1'],
  ['2027-04-10T08:45Z', 'U12-2', 'KBC St. Michiels 1', 'KBC Male 1'],
  ['2027-04-10T07:30Z', 'U12-2', 'Sporting Brugge', 'Grenskracht Menen 1'],
  ['2027-04-10T14:15Z', 'U12-2', 'KBC Heist', 'KBK Ichtegem 2'],
  ['2027-04-11T08:15Z', 'U12-3', 'KRB Jabbeke', 'Grenskracht Menen 3'],
  ['2027-04-10T08:45Z', 'U12-3', "Buffalo's Sijsele", 'D&W Koekelare 2'],
  ['2027-04-10T11:30Z', 'U12-3', 'HO Beitem 3', 'KBC Male 2'],
  ['2027-04-11T08:45Z', 'U12-3', 'Atlas Varsenare', 'Avanti Lissewege 2'],
  ['2027-04-10T13:00Z', 'U12-3', 'KBC Aalter', 'KBK Ichtegem 3'],
  ['2027-04-18T11:45Z', 'U12-2', 't Klaverken Buggenhout 3', 't Klaverken Buggenhout 2'],
  ['2027-04-17T07:45Z', 'U12-2', 'KBC Male 1', 'KBK Ichtegem 2'],
  ['2027-04-17T09:00Z', 'U12-2', 'KBC St. Michiels 1', 'KBC Heist'],
  ['2027-04-17T10:00Z', 'U12-2', 'KBC St. Michiels 2', 'Sporting Brugge'],
  ['2027-04-17T07:30Z', 'U12-2', 'Grenskracht Menen 1', 'D&W Koekelare 1'],
  ['2027-04-17T08:30Z', 'U12-2', 'Grenskracht Menen 2', 'Krachtbal Snellegem 1'],
  ['2027-04-17T08:45Z', 'U12-3', "Buffalo's Sijsele", 'KRB Jabbeke'],
  ['2027-04-17T08:45Z', 'U12-3', 'KBC Male 2', 'KBK Ichtegem 3'],
  ['2027-04-18T07:00Z', 'U12-3', 'HO Beitem 3', 'KBC Aalter'],
  ['2027-04-17T14:45Z', 'U12-3', 'D&W Koekelare 2', 'Avanti Lissewege 2'],
  ['2027-04-17T09:30Z', 'U12-3', 'Grenskracht Menen 3', 'Krachtbal Snellegem 2'],
]

const SEIZOEN = '2026-2027'
const kaal = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export async function up({ db }: MigrateUpArgs): Promise<void> {
  const al = await db.execute(sql`SELECT count(*)::int AS n FROM "matches" WHERE "reeks"::text IN ('U12-1', 'U12-2', 'U12-3')`)
  if (Number(al.rows[0]?.n) > 0) return console.warn('[u12 deel 2] staat er al, niets gedaan')

  const gevonden = await db.execute(sql`
    SELECT t."id", t."name", t."reeks"::text AS "reeks", t."club_id" FROM "teams" t
    WHERE t."analyse_only" IS NOT TRUE AND t."reeks"::text IN ('U12A', 'U12B')
      AND EXISTS (SELECT 1 FROM "matches" m WHERE m."reeks"::text = t."reeks"::text AND m."date" >= '2026-07-01' AND m."date" < '2027-07-01'
                  AND (m."home_team_id" = t."id" OR m."away_team_id" = t."id"))`)
  const rijen = gevonden.rows as { id: number; name: string; reeks: string; club_id: number }[]
  const zoek = (reeks: string, naam: string) => rijen.filter((r) => r.reeks === reeks && kaal(r.name) === kaal(naam))
  const mis = PLOEGEN.filter(([reeks, naam]) => zoek(reeks, naam).length !== 1).map(([reeks, naam]) => `${naam} (${reeks})`)
  if (mis.length) return console.warn(`[u12 deel 2] overgeslagen, niet precies één ploeg voor: ${mis.join(', ')}`)

  const id = new Map<string, number>()
  for (const [oudeReeks, oudeNaam, reeks, naam] of PLOEGEN) {
    const p = zoek(oudeReeks, oudeNaam)[0]!
    await db.execute(sql`UPDATE "teams" SET "name" = ${naam}, "reeks" = ${reeks}::"enum_teams_reeks", "display_title" = ${`${naam} — ${reeks}`},
      "vroeger" = ${`${SEIZOEN}|${oudeReeks}|${oudeNaam}`}, "updated_at" = now() WHERE "id" = ${p.id}`)
    id.set(naam, p.id)
  }
  for (const [reeks, naam, zusje] of NIEUW) {
    const club = zoek('U12A', zusje)[0]!.club_id
    const r = await db.execute(sql`INSERT INTO "teams" ("name", "category", "club_id", "reeks", "display_title", "updated_at", "created_at")
      VALUES (${naam}, 'U12', ${club}, ${reeks}::"enum_teams_reeks", ${`${naam} — ${reeks}`}, now(), now()) RETURNING "id"`)
    id.set(naam, Number(r.rows[0]!.id))
  }
  for (const [aftrap, reeks, thuis, uit] of KALENDER) {
    await db.execute(sql`INSERT INTO "matches" ("title", "home_team_id", "away_team_id", "date", "category", "reeks", "status", "goal_area_depth", "seizoen", "updated_at", "created_at")
      VALUES (${`${thuis} — ${uit}`}, ${id.get(thuis)!}, ${id.get(uit)!}, ${aftrap}, 'U12', ${reeks}::"enum_matches_reeks", 'scheduled', 10, ${SEIZOEN}, now(), now())`)
  }
  console.warn(`[u12 deel 2] ${PLOEGEN.length} ploegen verhuisd, ${NIEUW.length} nieuw, ${KALENDER.length} wedstrijden op de kalender`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Bewust leeg: zodra er een uitslag staat, mag een stap terug die niet wissen.
}
