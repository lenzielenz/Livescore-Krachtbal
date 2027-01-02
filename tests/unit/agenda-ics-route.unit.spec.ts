import { afterEach, describe, expect, it, vi } from 'vitest'

const wedstrijd = {
  id: 23612,
  date: '2027-04-17T10:00:00.000Z',
  reeks: 'U12-2',
  homeTeam: { name: 'KBC St. Michiels 2', club: { accommodatie: 'Xaverianenstraat 15, 8200 Sint-Michiels' } },
  awayTeam: { name: 'Sporting Brugge' },
}
vi.mock('@/lib/payload-client', () => ({ getPayloadClient: async () => ({ find: async () => ({ docs: [wedstrijd] }) }) }))

import { GET } from '@/app/api/agenda/ics/route'

// Lange regels zijn gevouwen (RFC 5545); terug aan elkaar voor we zoeken.
const haal = async () =>
  (
    await (
      await GET(
        // Zo komt een verzoek achter de Railway-proxy binnen: intern adres, echte host in de headers.
        new Request('https://localhost:8080/api/agenda/ics?matches=23612', {
          headers: { 'x-forwarded-host': 'livescore.example', 'x-forwarded-proto': 'https' },
        }),
      )
    ).text()
  ).replace(/\r\n /g, '')

describe('/api/agenda/ics', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('zet de reeks vooraan en linkt naar het publieke adres, niet naar localhost', async () => {
    vi.stubEnv('PUBLIC_SERVER_URL', '')
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', '')
    const ics = await haal()
    expect(ics).toContain('SUMMARY:U12-2: KBC St. Michiels 2 – Sporting Brugge')
    expect(ics).toContain('Live volgen: https://livescore.example/match/23612')
    expect(ics).not.toContain('localhost')
  })

  it('volgt het ingestelde adres van de site', async () => {
    vi.stubEnv('PUBLIC_SERVER_URL', 'https://krachtbal.live')
    expect(await haal()).toContain('URL:https://krachtbal.live/match/23612')
  })
})
