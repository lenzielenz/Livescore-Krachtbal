import type { Payload, Where } from 'payload'

import { withLock } from './async-mutex'
import { dateStrBE } from './datetime'
import { withDbLock } from './db-lock'
import { leesHelpt, leesNota, type Helpt } from './helpen'
import { ficheUit, geldigeTelefoon } from './ledenfiche'
import { instellingen, lidgeldMaken, type Fout } from './lidgeld-server'
import { clubStaf, meldEenmalig, relId } from './meldingen'
import { emailVerplicht, geldigEmail, leeftijd } from './registratie'
import { emailVanaf, lidOpslaan } from './registratie-server'
import { isDag } from './sr-beschikbaarheid'

// Online lid worden (/inschrijven/[club]): iemand vult zelf zijn gegevens in, de club kiest een ploeg en
// keurt goed. Pas dan bestaat het lid. De aanvraag zelf verdwijnt zodra ze behandeld is: wat nodig is staat
// dan bij het lid, en van een geweigerde aanvraag bewaren we niets.

export type Aanvraag = {
  id: number
  soortLid: 'speler' | 'lid'
  voornaam: string
  achternaam: string
  birthDate: string
  geslacht: 'm' | 'v'
  email: string
  ouderEmail: string
  telefoon: string
  adres: string
  ouderNaam: string
  ouderTelefoon: string
  ouder2Email: string
  helpt: Helpt[]
  opmerking: string
}

const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const kort = (v: unknown, n = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** Controleert het formulier. Een minderjarige heeft altijd een ouder nodig. */
export function leesAanvraag(v: Record<string, unknown>, nu = new Date()): { ok: true; data: Omit<Aanvraag, 'id' | 'adres'> & { straat: string; postcode: string; gemeente: string; toestemmingFoto: boolean } } | Fout {
  const voornaam = kort(v.voornaam, 60)
  const achternaam = kort(v.achternaam, 60)
  if (!voornaam || !achternaam) return fout(400, 'Vul voornaam en naam in.')
  const birthDate = kort(v.birthDate, 10)
  // 31 februari bestaat niet: zonder deze controle schuift de rekenmachine ze stil door naar maart.
  const jaar = isDag(birthDate) ? leeftijd(birthDate, nu) : null
  if (jaar == null || jaar < 3 || jaar > 100 || birthDate >= dateStrBE(nu)) return fout(400, 'Controleer de geboortedatum.')
  if (v.geslacht !== 'm' && v.geslacht !== 'v') return fout(400, 'Kies m of v.')
  const email = kort(v.email, 120).toLowerCase()
  const ouderEmail = kort(v.ouderEmail, 120).toLowerCase()
  if (email && !geldigEmail(email)) return fout(400, 'Dat e-mailadres klopt niet.')
  if (ouderEmail && !geldigEmail(ouderEmail)) return fout(400, 'Het e-mailadres van de ouder klopt niet.')
  const ouder2Email = kort(v.ouder2Email, 120).toLowerCase()
  if (ouder2Email && !geldigEmail(ouder2Email)) return fout(400, 'Het e-mailadres van de tweede ouder klopt niet.')
  const ouderTelefoon = kort(v.ouderTelefoon, 25)
  if (ouderTelefoon && !geldigeTelefoon(ouderTelefoon)) return fout(400, 'Het telefoonnummer van de ouder klopt niet.')
  if (jaar < 18 && (!kort(v.ouderNaam) || !ouderTelefoon)) return fout(400, 'Vul naam en telefoon van een ouder in.')
  if (jaar < 18 && !ouderEmail) return fout(400, 'Vul het e-mailadres van een ouder in.')
  if (jaar >= 18 && !email) return fout(400, 'Vul je e-mailadres in.')
  const f = ficheUit({ telefoon: kort(v.telefoon, 25) || ouderTelefoon, straat: kort(v.straat, 100), postcode: kort(v.postcode, 10), gemeente: kort(v.gemeente, 60) })
  if (!f.ok) return fout(400, f.error)
  const { telefoon, straat, postcode, gemeente } = f.fiche
  if (!telefoon || !straat || !postcode || !gemeente) return fout(400, 'Vul adres en telefoon in.')
  if (v.akkoord !== true) return fout(400, 'Vink aan dat de club je gegevens mag gebruiken.')
  return {
    ok: true,
    data: { soortLid: v.soortLid === 'lid' ? 'lid' : 'speler', voornaam, achternaam, birthDate, geslacht: v.geslacht, email, ouderEmail, telefoon, straat, postcode, gemeente, toestemmingFoto: v.toestemmingFoto === true, ouderNaam: jaar < 18 ? kort(v.ouderNaam) : '', ouderTelefoon: jaar < 18 ? ouderTelefoon : '', ouder2Email: jaar < 18 ? ouder2Email : '', helpt: leesHelpt(v.helpt), opmerking: leesNota(v.opmerking) },
  }
}

export async function aanvraagIndienen(payload: Payload, club: number, v: Record<string, unknown>): Promise<{ ok: true } | Fout> {
  if (!(await instellingen(payload, club)).open) return fout(404, 'Deze club neemt online geen inschrijvingen aan.')
  const r = leesAanvraag(v)
  if (!r.ok) return r
  // Zonder dit e-mailadres kan de club de aanvraag later niet goedkeuren: dan meteen vragen.
  const vanaf = await emailVanaf(payload)
  if (!r.data.email && emailVerplicht(r.data.birthDate, vanaf)) return fout(400, `Vanaf ${vanaf} jaar is een eigen e-mailadres nodig.`)
  // Twee keer exact hetzelfde verstuurd: één aanvraag. Met andere gegevens komt er een tweede bij: iedereen
  // kan dit formulier invullen, dus een nieuwe versie overschrijft nooit wat er al ligt.
  const zelfde: Where = { and: [{ club: { equals: club } }, ...Object.entries(r.data).filter(([k]) => k !== 'helpt').map(([k, waarde]) => ({ [k]: { equals: waarde } }))] }
  const [al, wachtend] = await Promise.all([
    payload.count({ collection: 'lid-aanvragen', where: zelfde, overrideAccess: true }),
    payload.count({ collection: 'lid-aanvragen', where: { club: { equals: club } }, overrideAccess: true }),
  ])
  if (al.totalDocs) return { ok: true }
  if (wachtend.totalDocs >= 300) return fout(429, 'Er wachten te veel aanvragen. Neem contact op met de club.')
  await payload.create({ collection: 'lid-aanvragen', data: { club, ...r.data }, overrideAccess: true })
  await meldEenmalig(payload, await clubStaf(payload, club, 'leden'), { titel: '🙋 Nieuwe inschrijving', tekst: 'Kies een ploeg en keur goed.', url: '/club/nieuwe-leden', sleutel: `lid-aanvraag|${club}|${dateStrBE()}` }).catch(() => 0)
  return { ok: true }
}

export async function aanvragenVan(payload: Payload, club: number): Promise<Aanvraag[]> {
  const res = await payload.find({ collection: 'lid-aanvragen', where: { club: { equals: club } }, sort: 'createdAt', depth: 0, limit: 500, overrideAccess: true })
  return res.docs.map((d) => ({
    id: Number(d.id),
    soortLid: d.soortLid === 'lid' ? 'lid' : 'speler',
    voornaam: d.voornaam,
    achternaam: d.achternaam,
    birthDate: d.birthDate,
    geslacht: d.geslacht,
    email: d.email ?? '',
    ouderEmail: d.ouderEmail ?? '',
    telefoon: d.telefoon ?? '',
    ouderNaam: d.ouderNaam ?? '',
    ouderTelefoon: d.ouderTelefoon ?? '',
    ouder2Email: d.ouder2Email ?? '',
    helpt: leesHelpt(d.helpt),
    opmerking: d.opmerking ?? '',
    adres: [d.straat, [d.postcode, d.gemeente].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  }))
}

/** Goedkeuren: het lid komt in de ploeg (of met `later` in de poule), de ouder krijgt een login en het lidgeld staat klaar. */
export async function aanvraagBehandelen(payload: Payload, club: number, id: number, teamId: number | null, later = false): Promise<{ ok: true; playerId?: number; lidgeld?: boolean; zonderTarief?: boolean } | Fout> {
  // Eén tegelijk: twee keer goedkeuren mag nooit twee leden geven.
  const r = await withLock(`lid-aanvraag:${id}`, () => withDbLock(payload, 'lidAanvraag', id, () => verwerk(payload, club, id, teamId, later)))
  if (!r.ok || r.playerId == null) return r
  const geld = await lidgeldMaken(payload, club, [r.playerId])
  return { ...r, lidgeld: 'gemaakt' in geld && geld.gemaakt > 0, zonderTarief: 'zonderTarief' in geld && geld.zonderTarief.length > 0 }
}

async function verwerk(payload: Payload, club: number, id: number, teamId: number | null, later: boolean): Promise<{ ok: true; playerId?: number } | Fout> {
  const a = await payload.findByID({ collection: 'lid-aanvragen', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!a || relId(a.club) !== club) return fout(404, 'Aanvraag niet gevonden.')
  if (teamId == null) {
    await payload.delete({ collection: 'lid-aanvragen', id, overrideAccess: true })
    return { ok: true }
  }
  const lid = await lidOpslaan(payload, club, { teamId, indeling: later && a.soortLid !== 'lid' ? 'poule' : 'ploeg', voornaam: a.voornaam, achternaam: a.achternaam, birthDate: a.birthDate, geslacht: a.geslacht, email: a.email, ouderEmail: a.ouderEmail, ouder2Email: a.ouder2Email, soortLid: a.soortLid ?? 'speler' })
  if (!lid.ok) return lid
  await payload.update({
    collection: 'players',
    id: lid.id,
    data: { straat: a.straat, postcode: a.postcode, gemeente: a.gemeente, telefoon: a.telefoon, toestemmingFoto: a.toestemmingFoto === true, toestemmingOp: a.createdAt, noodcontactNaam: a.ouderNaam || null, noodcontactTelefoon: a.ouderTelefoon || null, helpt: leesHelpt(a.helpt).length ? leesHelpt(a.helpt) : null, helptNota: a.opmerking || null },
    overrideAccess: true,
  })
  await payload.delete({ collection: 'lid-aanvragen', id, overrideAccess: true })
  return { ok: true, playerId: lid.id }
}
