import { describe, expect, it } from 'vitest'

import { korteNamen } from '@/lib/korte-namen'

describe('korteNamen', () => {
  it('de voornaam volstaat, tot er twee hetzelfde heten', () => {
    expect(korteNamen(['Anna Maes', 'Bram', '  Cas  De Smet '])).toEqual(['Anna', 'Bram', 'Cas'])
    expect(korteNamen(['Noor Dekens', 'noor Vermeulen', 'Bram Dekens'])).toEqual(['Noor D.', 'noor V.', 'Bram'])
    expect(korteNamen(['Noor Dekens', 'Noor Dujardin', 'Noor Li', 'Noor'])).toEqual(['Noor De.', 'Noor Du.', 'Noor L.', 'Noor'])
    expect(korteNamen(['Noor Li', 'Noor Lo'])).toEqual(['Noor Li', 'Noor Lo'])
  })
  it('zelfde naam of leeg: geen fout', () => {
    expect(korteNamen(['Noor Maes', 'Noor Maes', ''])).toEqual(['Noor Maes', 'Noor Maes', ''])
  })
})
