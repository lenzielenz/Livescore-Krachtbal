import { describe, expect, it, vi } from 'vitest'

import { createKortGeheugen } from '@/lib/kort-geheugen'

describe('kort geheugen', () => {
  it('laadt één keer binnen de termijn, en daarna opnieuw', async () => {
    let t = 0
    const m = createKortGeheugen<number>({ ttlMs: 100, max: 5, nu: () => t })
    const laad = vi.fn(async () => laad.mock.calls.length)
    expect(await m.haal('a', laad)).toBe(1)
    t = 99
    expect(await m.haal('a', laad)).toBe(1)
    t = 100
    expect(await m.haal('a', laad)).toBe(2)
  })

  it('dertig aanvragen tegelijk = één lading', async () => {
    const m = createKortGeheugen<string>({ ttlMs: 100, max: 5 })
    const laad = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5))
      return 'x'
    })
    expect(new Set(await Promise.all(Array.from({ length: 30 }, () => m.haal('a', laad))))).toEqual(new Set(['x']))
    expect(laad).toHaveBeenCalledTimes(1)
  })

  it('verschillende sleutels: nooit meer ladingen tegelijk dan toegelaten, en een begrensd geheugen', async () => {
    const m = createKortGeheugen<number>({ ttlMs: 1000, max: 4, gelijktijdig: 2 })
    let bezig = 0
    let piek = 0
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        m.haal(String(i), async () => {
          piek = Math.max(piek, ++bezig)
          await new Promise((r) => setTimeout(r, 1))
          bezig--
          return i
        }),
      ),
    )
    expect(piek).toBe(2)
    expect(m.aantal).toBe(4)
  })

  it('een fout of een afgekeurd antwoord wordt niet onthouden', async () => {
    const m = createKortGeheugen<number[]>({ ttlMs: 1000, max: 5, bewaar: (l) => l.length > 0 })
    await expect(m.haal('a', async () => Promise.reject(new Error('databank weg')))).rejects.toThrow('databank weg')
    expect(await m.haal('a', async () => [])).toEqual([])
    expect(await m.haal('a', async () => [1])).toEqual([1])
  })
})
