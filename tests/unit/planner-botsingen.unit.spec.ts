import { describe, expect, it } from 'vitest'

import { botsingen, type BotsWedstrijd } from '@/lib/planner-botsingen'

const ploeg = (id: number, club = id) => ({ id, naam: `P${id}`, club, clubNaam: `C${club}` })
const w = (id: number, thuis: number, uit: number, x: Partial<BotsWedstrijd> = {}): BotsWedstrijd => ({ id, datum: `2027-01-09T1${id}:00:00Z`, weekend: '2027-01-09', afgelast: false, thuis: ploeg(thuis), uit: ploeg(uit), ...x })
const geen = new Map<string, never>()

describe('botsingen in de planning', () => {
  it('een ploeg die twee keer speelt, is één botsing met beide wedstrijden', () => {
    expect(botsingen([w(2, 3, 1), w(1, 1, 2), w(3, 4, 5)], geen, geen)).toEqual([{ sleutel: 'ploeg|1|2027-01-09', weekend: '2027-01-09', titel: 'P1 speelt 2×', hard: true, wedstrijden: [1, 2] }])
  })
  it('dezelfde wedstrijd twee keer op hetzelfde uur is één dubbel, ook als beide ploegen erin zitten', () => {
    const op = { datum: '2027-01-09T15:00:00Z' }
    expect(botsingen([w(1, 1, 2, op), w(2, 1, 2, op)], geen, geen).map((b) => [b.titel, b.wedstrijden])).toEqual([['P1 – P2 staat er twee keer', [1, 2]]])
  })
  it('een ander weekend of een afgelaste wedstrijd botst niet', () => {
    expect(botsingen([w(1, 1, 2), w(2, 1, 3, { weekend: '2027-01-16' }), w(3, 1, 4, { afgelast: true })], geen, geen)).toEqual([])
  })
  it('een terrein dat niet vrij is en een vrij weekend, harde eerst', () => {
    const l = botsingen([w(1, 1, 2), w(2, 1, 3, { weekend: '2027-01-16' }), w(3, 5, 6, { weekend: '2027-01-16' })], new Map([['1|2027-01-09', { hard: false, reden: 'tornooi' }]]), new Map([['2027-01-16', { reden: 'carnaval' }]]))
    expect(l.map((b) => [b.titel, b.hard, b.wedstrijden])).toEqual([
      ['Geen competitie: carnaval', true, [2, 3]],
      ['Terrein C1 niet vrij: tornooi', false, [1]],
    ])
  })
})
