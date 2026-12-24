import { describe, expect, it } from 'vitest'

import { laatsteWint } from '@/lib/laatste-wint'

const rust = () => new Promise((r) => setTimeout(r, 5))

describe('laatsteWint', () => {
  it('één aanvraag tegelijk per sleutel; tussenliggende keuzes vallen weg', async () => {
    const klaar: (() => void)[] = []
    const verstuurd: string[] = []
    const zet = laatsteWint<string | null>((k, v) => new Promise((r) => { verstuurd.push(`${k}:${v}`); klaar.push(r) }), () => {})
    void zet('a', 'ja', null)
    void zet('a', 'nee', 'ja')
    void zet('a', null, 'nee')
    void zet('b', 'ja', null)
    expect(verstuurd).toEqual(['a:ja', 'b:ja'])
    klaar[0]()
    await rust()
    expect(verstuurd).toEqual(['a:ja', 'b:ja', 'a:null'])
  })

  it('mislukt de laatste, dan komt terug wat echt bewaard is', async () => {
    const terug: unknown[] = []
    const zet = laatsteWint<string | null>(async (_k, v) => { await rust(); if (v === 'nee') throw new Error('weg') }, (k, v, f) => terug.push([k, v, f.message]))
    void zet('a', 'ja', null)
    await zet('a', 'nee', 'ja')
    await new Promise((r) => setTimeout(r, 40))
    expect(terug).toEqual([['a', 'ja', 'weg']])
  })
})
