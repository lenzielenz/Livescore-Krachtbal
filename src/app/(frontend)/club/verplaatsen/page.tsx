import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { relId } from '@/lib/meldingen'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { verplaatsingen } from '@/lib/verplaatsing'
import { Verplaatsen, type Wedstrijd } from './Verplaatsen'
import './verplaatsen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Wedstrijd verplaatsen — krachtbal.live' }

// De club tikt een wedstrijd aan, kiest een nieuw moment en ziet hier wat de federatie beslist. De regels
// staan in lib/verplaatsing.ts.
export default async function VerplaatsenPage({ searchParams }: { searchParams: Promise<{ match?: string }> }) {
  const club = clubMet(await getAuthUser(), 'wedstrijden')
  const payload = await getPayloadClient()
  if (club == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site"><h1 className="page-title">Wedstrijd verplaatsen</h1><p className="empty">Enkel voor de staf van een club.</p></div>
      </>
    )
  }
  const [res, aanvragen] = await Promise.all([
    payload.find({
      collection: 'matches',
      where: {
        and: [
          { or: [{ 'homeTeam.club': { equals: club } }, { 'awayTeam.club': { equals: club } }] },
          { status: { equals: 'scheduled' } },
          { analyseOnly: { not_equals: true } },
          { isDemo: { not_equals: true } },
          { date: { greater_than: new Date().toISOString() } },
        ],
      },
      select: { date: true, homeTeam: true, awayTeam: true, reeks: true },
      sort: 'date',
      depth: 1,
      limit: 300,
      overrideAccess: true,
    }),
    verplaatsingen(payload, { or: [{ aanvrager: { equals: club } }, { tegenpartij: { equals: club } }] }, 100),
  ])
  const ploeg = (v: unknown) => (v && typeof v === 'object' ? (v as { name?: unknown; club?: unknown }) : null)
  const wedstrijden: Wedstrijd[] = res.docs.map((m) => ({
    id: Number(m.id),
    datum: String(m.date),
    thuis: String(ploeg(m.homeTeam)?.name ?? '?'),
    uit: String(ploeg(m.awayTeam)?.name ?? '?'),
    isThuis: relId(ploeg(m.homeTeam)?.club) === club,
    reeks: reeksNaam(m.reeks),
  }))
  const start = Number((await searchParams).match)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Wedstrijd verplaatsen</h1>
        <Verplaatsen club={club} wedstrijden={wedstrijden} aanvragen={aanvragen.filter((a) => a.status !== 'ingetrokken').slice(0, 12)} start={wedstrijden.some((w) => w.id === start) ? start : null} />
      </div>
    </>
  )
}
