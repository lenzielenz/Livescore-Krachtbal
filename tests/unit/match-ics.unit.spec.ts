import { describe, it, expect } from 'vitest'

import { agendaReeks, buildMatchIcs, buildMultiMatchIcs, icsEscape, icsFilename, icsFilenameFor, matchTitel, toIcsUtc } from '@/lib/match-ics'

describe('toIcsUtc', () => {
  it('formatteert als YYYYMMDDTHHMMSSZ in UTC', () => {
    expect(toIcsUtc(new Date('2026-06-17T18:30:00Z'))).toBe('20260617T183000Z')
  })
})

describe('icsEscape', () => {
  it('escapet komma, puntkomma, backslash en nieuwe regel', () => {
    expect(icsEscape('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne')
  })
})

describe('buildMatchIcs', () => {
  const ics = buildMatchIcs({
    id: 42,
    home: 'KBC St. Michiels',
    away: 'KBC Male',
    reeks: '1ste Nationale Dames',
    startIso: '2026-06-17T18:30:00Z',
    location: 'Sporthal, Brugge',
    url: 'https://livescore.example/match/42',
    stampIso: '2026-06-14T10:00:00Z',
  })

  it('bevat een geldig VEVENT met start, eind (+2u) en titel', () => {
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('UID:krachtbal-match-42@krachtbal-live')
    expect(ics).toContain('DTSTART:20260617T183000Z')
    expect(ics).toContain('DTEND:20260617T203000Z') // +120 min
    expect(ics).toContain('END:VCALENDAR')
  })
  it('escapet de komma in de locatie', () => {
    expect(ics).toContain('LOCATION:Sporthal\\, Brugge')
  })
  it('gebruikt CRLF-regeleindes', () => {
    expect(ics.includes('\r\n')).toBe(true)
  })
  it('respecteert een eigen duur', () => {
    const short = buildMatchIcs({ id: 1, home: 'A', away: 'B', startIso: '2026-06-17T18:00:00Z', durationMin: 90 })
    expect(short).toContain('DTEND:20260617T193000Z')
  })
})

describe('titel in de agenda', () => {
  it('begint met de reeks en laat het woord krachtbal weg', () => {
    expect(matchTitel('KBC St. Michiels 2', 'Sporting Brugge', 'U12-2')).toBe('U12-2: KBC St. Michiels 2 – Sporting Brugge')
    const ics = buildMatchIcs({ id: 1, home: 'A', away: 'B', reeks: 'U12-2', startIso: '2027-04-17T10:00:00Z' })
    expect(ics).toContain('SUMMARY:U12-2: A – B\r\n')
    expect(ics).not.toContain('Krachtbal:')
  })
  it('toont enkel de affiche zonder reeks', () => {
    expect(matchTitel('A', 'B')).toBe('A – B')
  })
  it('noemt bij een beker en een testwedstrijd ook de reeks', () => {
    expect(agendaReeks({ reeks: 'U12-2' })).toBe('U12-2')
    expect(agendaReeks({ reeks: 'beker', bekerCode: 'BU12' })).toBe('Beker U12')
    expect(agendaReeks({ reeks: 'beker' })).toBe('Beker')
    expect(agendaReeks({ reeks: 'andere', testVoor: 'LH' })).toBe('Testwedstrijd Landelijke Heren')
    expect(agendaReeks({})).toBeNull()
  })
})

describe('icsFilename', () => {
  it('maakt een veilige bestandsnaam', () => {
    expect(icsFilename('KBC St. Michiels', 'KBC Male')).toBe('krachtbal-kbc-st-michiels-vs-kbc-male.ics')
  })
})

describe('icsFilenameFor', () => {
  it('maakt een veilige bestandsnaam voor een team-/clubagenda', () => {
    expect(icsFilenameFor('KBC St. Michiels')).toBe('krachtbal-agenda-kbc-st-michiels.ics')
  })
  it('valt terug op "seizoen" bij een lege naam', () => {
    expect(icsFilenameFor('')).toBe('krachtbal-agenda-seizoen.ics')
  })
})

describe('buildMultiMatchIcs', () => {
  const events = [
    { id: 1, home: 'A', away: 'B', startIso: '2026-09-12T18:00:00Z', reeks: '1NAH' },
    { id: 2, home: 'C', away: 'A', startIso: '2026-09-19T18:00:00Z', reeks: '1NAH' },
  ]

  it('bevat één VCALENDAR met een VEVENT per wedstrijd', () => {
    const ics = buildMultiMatchIcs('Mijn agenda', events)
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(ics).toContain('UID:krachtbal-match-1@krachtbal-live')
    expect(ics).toContain('UID:krachtbal-match-2@krachtbal-live')
    expect(ics).toContain('X-WR-CALNAME:Mijn agenda')
  })

  it('ontdubbelt wedstrijden met dezelfde id (bv. club met meerdere ploegen tegen elkaar)', () => {
    const ics = buildMultiMatchIcs(null, [...events, events[0]])
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2)
  })

  it('laat de kalendernaam weg zonder naam', () => {
    const ics = buildMultiMatchIcs(null, events)
    expect(ics).not.toContain('X-WR-CALNAME')
  })

  it('bouwt een geldig kalenderbestand bij nul wedstrijden', () => {
    const ics = buildMultiMatchIcs('Leeg', [])
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('END:VCALENDAR')
    expect(ics).not.toContain('BEGIN:VEVENT')
  })
})

describe('meldingen (VALARM)', () => {
  const basis = {
    id: 7,
    home: 'Sint-Michiels',
    away: 'Beveren',
    startIso: '2026-03-07T14:00:00.000Z',
    stampIso: '2026-03-01T10:00:00.000Z',
  }

  it('zet standaard een melding daags ervoor én een uur ervoor', () => {
    const ics = buildMatchIcs(basis)
    expect(ics).toContain('BEGIN:VALARM')
    expect(ics).toContain('TRIGGER:-PT1440M')
    expect(ics).toContain('TRIGGER:-PT60M')
    expect(ics).toContain('ACTION:DISPLAY')
    // De melding hoort binnen het event te staan, niet erbuiten.
    expect(ics.indexOf('BEGIN:VALARM')).toBeGreaterThan(ics.indexOf('BEGIN:VEVENT'))
    expect(ics.indexOf('END:VALARM')).toBeLessThan(ics.indexOf('END:VEVENT'))
  })

  it('respecteert eigen meldingen', () => {
    const ics = buildMatchIcs({ ...basis, alarmsMin: [15] })
    expect(ics).toContain('TRIGGER:-PT15M')
    expect(ics).not.toContain('TRIGGER:-PT1440M')
  })

  it('laat de melding weg met een lege lijst', () => {
    expect(buildMatchIcs({ ...basis, alarmsMin: [] })).not.toContain('VALARM')
  })

  it('negeert onzinnige waarden en ontdubbelt', () => {
    const ics = buildMatchIcs({ ...basis, alarmsMin: [60, 60, 0, -30, Number.NaN] })
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1)
    expect(ics).toContain('TRIGGER:-PT60M')
  })

  it('zet de meldingen ook in een agenda met meerdere wedstrijden', () => {
    const ics = buildMultiMatchIcs('Mijn ploeg', [basis, { ...basis, id: 8, startIso: '2026-03-14T14:00:00.000Z' }])
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4) // 2 wedstrijden × 2 meldingen
  })
})

describe('googleCalendarUrl', () => {
  it('bouwt een ingevulde template-link', async () => {
    const { googleCalendarUrl } = await import('@/lib/google-calendar')
    const url = googleCalendarUrl({
      title: 'Sint-Michiels – Beveren',
      startIso: '2026-03-07T14:00:00.000Z',
      location: 'Sportpark, Brugge',
      details: 'Landelijke Heren',
    })
    expect(url).toContain('https://calendar.google.com/calendar/render?')
    expect(url).toContain('action=TEMPLATE')
    expect(url).toContain('dates=20260307T140000Z%2F20260307T160000Z')
    // Spaties komen als '+' in een querystring — uitlezen via URLSearchParams, niet als tekst.
    const p = new URL(url).searchParams
    expect(p.get('text')).toBe('Sint-Michiels – Beveren')
    expect(p.get('location')).toBe('Sportpark, Brugge')
    expect(p.get('details')).toBe('Landelijke Heren')
  })

  it('volgt een afwijkende duur', async () => {
    const { googleCalendarUrl } = await import('@/lib/google-calendar')
    const url = googleCalendarUrl({ title: 'X', startIso: '2026-03-07T14:00:00.000Z', durationMin: 90 })
    expect(url).toContain('dates=20260307T140000Z%2F20260307T153000Z')
  })

  it('geeft een lege string bij een onbruikbare datum', async () => {
    const { googleCalendarUrl } = await import('@/lib/google-calendar')
    expect(googleCalendarUrl({ title: 'X', startIso: 'geen-datum' })).toBe('')
  })
})
