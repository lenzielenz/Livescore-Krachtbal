import type { Payload } from 'payload'

import { userClubId } from './access'
import { withLock } from './async-mutex'
import { dateStrBE } from './datetime'
import { withDbLock } from './db-lock'
import { relId } from './meldingen'
import { ploegenVan, type Uitkomst } from './wie-komt'

// Het materiaal van een club: wat er is, en wie wat meekreeg. Voor de clubstaf en wie een ploeg leidt.

export type Uitgeleend = { playerId: number; naam: string; aantal: number; sinds: string }
export type Materiaal = { id: number; naam: string; aantal: number; uit: Uitgeleend[] }

const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })
const leesUit = (v: unknown): Uitgeleend[] => (Array.isArray(v) ? (v as Uitgeleend[]) : [])
export const uitTotaal = (m: Pick<Materiaal, 'uit'>): number => m.uit.reduce((t, u) => t + u.aantal, 0)

/** De club waarvan deze gebruiker het materiaal beheert, of null. */
export async function materiaalClub(payload: Payload, user: unknown): Promise<number | null> {
  return (await ploegenVan(payload, user)).length ? relId(userClubId(user)) : null
}

export async function materiaalVan(payload: Payload, club: number): Promise<Materiaal[]> {
  const res = await payload.find({ collection: 'club-materiaal', where: { club: { equals: club } }, sort: 'naam', depth: 0, limit: 1000, pagination: false, overrideAccess: true })
  return res.docs.map((d) => ({ id: Number(d.id), naam: d.naam, aantal: d.aantal, uit: leesUit(d.uit) }))
}

export type MateriaalActie =
  | { actie: 'bewaar'; id: number | null; naam: string; aantal: number }
  | { actie: 'weg'; id: number }
  | { actie: 'leen' | 'terug'; id: number; playerId: number; aantal: number }

export async function materiaalDoen(payload: Payload, club: number, a: MateriaalActie): Promise<Uitkomst> {
  return withLock(`materiaal:${club}`, () =>
    withDbLock(payload, 'materiaal', club, async () => {
      const m = a.id == null ? null : ((await materiaalVan(payload, club)).find((x) => x.id === a.id) ?? null)
      if (a.id != null && !m) return fout(404, 'Materiaal niet gevonden.')
      if (a.actie === 'weg') {
        if (uitTotaal(m!)) return fout(409, 'Er is nog iets uitgeleend.')
        await payload.delete({ collection: 'club-materiaal', id: m!.id, overrideAccess: true })
        return { ok: true }
      }
      if (!Number.isInteger(a.aantal) || a.aantal < 1 || a.aantal > 9999) return fout(400, 'Vul een aantal in.')
      if (a.actie === 'bewaar') {
        const naam = a.naam.replace(/\s+/g, ' ').trim().slice(0, 80)
        if (!naam) return fout(400, 'Vul een naam in.')
        if (m && a.aantal < uitTotaal(m)) return fout(409, `Er zijn er ${uitTotaal(m)} uitgeleend.`)
        if (m) await payload.update({ collection: 'club-materiaal', id: m.id, data: { naam, aantal: a.aantal }, overrideAccess: true })
        else await payload.create({ collection: 'club-materiaal', data: { club, naam, aantal: a.aantal, uit: [] }, overrideAccess: true })
        return { ok: true }
      }
      const al = m!.uit.find((u) => u.playerId === a.playerId)
      const rest = m!.uit.filter((u) => u.playerId !== a.playerId)
      let uit: Uitgeleend[]
      if (a.actie === 'leen') {
        if (uitTotaal(m!) + a.aantal > m!.aantal) return fout(409, 'Zoveel zijn er niet meer.')
        const p = await payload.findByID({ collection: 'players', id: a.playerId, depth: 1, disableErrors: true, overrideAccess: true })
        const team = p?.team && typeof p.team === 'object' ? p.team : null
        if (!p || relId(team?.club) !== club) return fout(404, 'Speler niet gevonden in jouw club.')
        uit = [...rest, { playerId: a.playerId, naam: String(p.name ?? ''), aantal: (al?.aantal ?? 0) + a.aantal, sinds: al?.sinds ?? dateStrBE() }]
      } else {
        // Ook als de speler intussen weg is uit de club: wat terugkomt, komt terug.
        if (!al || al.aantal < a.aantal) return fout(409, 'Zoveel heeft deze speler niet.')
        uit = al.aantal === a.aantal ? rest : [...rest, { ...al, aantal: al.aantal - a.aantal }]
      }
      await payload.update({ collection: 'club-materiaal', id: m!.id, data: { uit }, overrideAccess: true })
      return { ok: true }
    }),
  )
}
