import { describe, expect, it } from 'vitest'

import { verdiensten, type TeBetalen } from '@/lib/sr-verdienste'

const thuis = { vervoer: 'auto' as const, lat: 51.2, lng: 3.2 }
// Precies 10 km naar het noorden: 10 / 111,19 graden.
const terrein = { lat: 51.2 + 10 / 111.195, lng: 3.2 }
const w = (id: number, x: Partial<TeBetalen> = {}): TeBetalen => ({ id, dag: '2027-01-09', club: 1, terrein, ...x })

describe('wat krijgt een scheidsrechter voor een wedstrijd', () => {
  it('13 euro plus de kilometers heen en terug', () => {
    expect(verdiensten([w(1)], thuis, 0.5).get(1)).toEqual({ bedrag: 26, km: 26, geschat: true, kmOnbekend: false })
  })
  it('twee na elkaar op hetzelfde terrein: één keer rijden', () => {
    const v = verdiensten([w(1), w(2), w(3, { club: 2 }), w(4, { dag: '2027-01-10' })], thuis, 0.5)
    expect([1, 2, 3, 4].map((id) => v.get(id)!.km)).toEqual([26, 0, 26, 26])
  })
  it('vrije wedstrijden: enkel wat hij al fluit, bespaart de rit', () => {
    const v = verdiensten([w(5), w(6), w(7, { club: 2 }), w(8, { club: 2 })], thuis, 0.5, [w(1)])
    expect([5, 6, 7, 8].map((id) => v.get(id)!.km)).toEqual([0, 0, 26, 26])
  })
  it('met de fiets of te voet geen kilometers; zonder adres zijn ze onbekend', () => {
    expect(verdiensten([w(1)], { ...thuis, vervoer: 'fiets' }, 0.5).get(1)).toEqual({ bedrag: 13, km: 0, geschat: true, kmOnbekend: false })
    expect(verdiensten([w(1)], { vervoer: null, lat: null, lng: null }, 0.5).get(1)).toEqual({ bedrag: 13, km: 0, geschat: true, kmOnbekend: true })
  })
  it('na de wedstrijd telt wat op het blad staat', () => {
    expect(verdiensten([w(1, { km: 40 })], thuis, 0.5).get(1)).toEqual({ bedrag: 33, km: 40, geschat: false, kmOnbekend: false })
  })
})
