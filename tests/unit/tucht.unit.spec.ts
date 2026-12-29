import { describe, expect, it } from 'vitest'

import { type Besluit, beroepTot, besluitTekst, faseVan, geldigBesluit, gemisteWeekends, geschorstOp, isZwaar, leesBesluit, nieuweRonde, opgeschort, type Ronde } from '@/lib/tucht'

const nu = new Date('2027-01-11T10:00:00Z') // maandag
const besluit = (o: Partial<Besluit> = {}): Besluit => ({ op: nu.toISOString(), door: 'x', motivering: 'Omdat het zo is.', sanctie: 'schorsing', schorsing: { soort: 'speeldagen', aantal: 2, vanaf: '2027-01-12' }, ...o })
const ronde = (o: Partial<Ronde> = {}): Ronde => ({ ...nieuweRonde('comite', 'nsc', '2027-01-04T10:00:00Z'), ...o })
const zit = (verschenen: 'ja' | 'gewettigd' | 'nee' | null) => ({ op: '2027-01-20T19:00:00Z', plaats: 'Brugge', uitgenodigd: '2027-01-05T10:00:00Z', verschenen })
// Zijn ploeg speelt op 16/1, 17/1 (beker), 23/1, 6/2.
const dagen = ['2027-01-09', '2027-01-16', '2027-01-17', '2027-01-23', '2027-02-06']

describe('schorsing in speeldagen', () => {
  it('telt weekends waarin zijn ploeg speelt, vanaf de ingangsdatum', () => {
    expect(gemisteWeekends(dagen, { vanaf: '2027-01-12' }, 2)).toEqual(['2027-01-16', '2027-01-23'])
    const r = [ronde({ besluit: besluit() })]
    expect(geschorstOp(r, '2027-01-11', dagen)).toBeNull()
    expect(geschorstOp(r, '2027-01-16', dagen)).toBe('Geschorst: nog 2 speeldagen')
    // Zondag van hetzelfde weekend is dezelfde speeldag.
    expect(geschorstOp(r, '2027-01-17', dagen)).toBe('Geschorst: nog 2 speeldagen')
    expect(geschorstOp(r, '2027-01-23', dagen)).toBe('Geschorst: nog 1 speeldag')
    // Een vrij weekend telt niet: op 30/1 speelt zijn ploeg niet, maar de twee zijn al om.
    expect(geschorstOp(r, '2027-01-30', dagen)).toBeNull()
    expect(geschorstOp(r, '2027-01-30', ['2027-01-16'])).toBe('Geschorst: nog 1 speeldag')
  })
  it('tot een datum, tot verschijnen, en uitgesloten', () => {
    const d = (s: Besluit['schorsing']) => [ronde({ besluit: besluit({ schorsing: s }) })]
    expect(geschorstOp(d({ soort: 'datum', vanaf: '2027-01-12', tot: '2027-02-01' }), '2027-02-01', [])).toContain('tot en met')
    expect(geschorstOp(d({ soort: 'datum', vanaf: '2027-01-12', tot: '2027-02-01' }), '2027-02-02', [])).toBeNull()
    expect(geschorstOp(d({ soort: 'verschijnen', vanaf: '2027-01-12' }), '2029-01-01', [])).toBe('Geschorst tot verschijnen')
    expect(geschorstOp([ronde({ besluit: besluit({ sanctie: 'uitsluiting', schorsing: undefined }) })], '2030-01-01', [])).toContain('Uitgesloten')
    expect(geschorstOp([ronde({ besluit: besluit({ sanctie: 'blaam', schorsing: undefined }) })], '2027-01-16', dagen)).toBeNull()
    expect(geschorstOp([ronde({ tussentijds: { vanaf: '2027-01-12' } })], '2027-01-16', [])).toBe('Geschorst tot verschijnen')
  })
})

describe('beroep (RVIO art. 19)', () => {
  it('schort een korte schorsing op, een van drie maanden of meer niet', () => {
    const beroep = nieuweRonde('beroep', 'beroep', nu.toISOString())
    const kort = [ronde({ besluit: besluit() }), beroep]
    expect([opgeschort(kort), geldigBesluit(kort), geschorstOp(kort, '2027-01-16', dagen)]).toEqual([true, null, null])
    const lang = besluit({ schorsing: { soort: 'datum', vanaf: '2027-01-12', tot: '2027-04-12' } })
    expect(isZwaar(lang)).toBe(true)
    expect(isZwaar(besluit({ schorsing: { soort: 'datum', vanaf: '2027-01-12', tot: '2027-03-01' } }))).toBe(false)
    expect(geschorstOp([ronde({ besluit: lang }), beroep], '2027-01-16', dagen)).toContain('Geschorst tot')
  })
  it('vernietigd: niets geldt nog; verminderd: het nieuwe besluit telt', () => {
    const b = (o: Partial<Besluit>) => [ronde({ besluit: besluit() }), { ...nieuweRonde('beroep', 'beroep', nu.toISOString()), besluit: besluit(o) }]
    expect(geldigBesluit(b({ uitkomst: 'vernietigd', sanctie: 'geen', schorsing: undefined }))).toBeNull()
    expect(geldigBesluit(b({ uitkomst: 'verminderd', schorsing: { soort: 'speeldagen', aantal: 1, vanaf: '2027-02-01' } }))?.schorsing?.aantal).toBe(1)
  })
  it('termijn: vijf werkdagen, in de beker drie; cassatie is definitief', () => {
    const r = [ronde({ besluit: besluit() })]
    expect(beroepTot(r, false)!.toISOString().slice(0, 10)).toBe('2027-01-18')
    expect(beroepTot(r, true)!.toISOString().slice(0, 10)).toBe('2027-01-14')
    expect(beroepTot([{ ...r[0]!, instantie: 'cassatie' }], false)).toBeNull()
    expect(beroepTot([ronde({ besluit: besluit({ sanctie: 'geen', schorsing: undefined }) })], false)).toBeNull()
  })
})

describe('de volgende stap', () => {
  it('eerst uitnodigen, dan horen; na twee keer wegblijven mag het zonder', () => {
    const f = (z: ReturnType<typeof zit>[], b: Besluit | null = null) => faseVan([ronde({ zittingen: z, besluit: b })], false, nu)
    expect([f([]), f([zit(null)]), f([zit('ja')]), f([zit('gewettigd')]), f([zit('nee')]), f([zit('nee'), zit('nee')])]).toEqual(['uitnodigen', 'zitting', 'beslissen', 'uitnodigen', 'uitnodigen', 'beslissen'])
    expect(f([zit('ja')], besluit())).toBe('termijn')
    expect(faseVan([ronde({ besluit: besluit() })], false, new Date('2027-02-01T10:00:00Z'))).toBe('klaar')
  })
})

describe('een besluit lezen', () => {
  const m = { motivering: 'Slagen aan een tegenspeler.' }
  const c = ronde()
  const b = nieuweRonde('beroep', 'beroep', nu.toISOString())
  it('vraagt een motivering en een geldige duur', () => {
    expect(leesBesluit({ sanctie: 'blaam' }, c, null, 'x', nu).ok).toBe(false)
    expect(leesBesluit({ ...m, sanctie: 'schorsing', schorsing: { soort: 'speeldagen', aantal: 0 } }, c, null, 'x', nu).ok).toBe(false)
    expect(leesBesluit({ ...m, sanctie: 'schorsing', schorsing: { soort: 'datum', tot: '2031-01-01' } }, c, null, 'x', nu).ok).toBe(false)
    const r = leesBesluit({ ...m, sanctie: 'schorsing', schorsing: { soort: 'speeldagen', aantal: 3, voorwaardelijk: '1 speeldag, 1 jaar' } }, c, null, 'x', nu)
    expect(r.ok && r.besluit.schorsing).toEqual({ soort: 'speeldagen', aantal: 3, vanaf: '2027-01-12', voorwaardelijk: '1 speeldag, 1 jaar' })
    expect(r.ok && besluitTekst(r.besluit)).toBe('3 speeldagen geschorst, voorwaardelijk 1 speeldag, 1 jaar')
  })
  it('bevestigen neemt de straf over: wat uitgezeten is telt, de weken van het beroep niet; cassatie stuurt niet terug', () => {
    const later = new Date('2027-02-01T10:00:00Z')
    const wacht = { ...b, start: '2027-01-18T09:00:00Z' }
    const r = leesBesluit({ ...m, uitkomst: 'bevestigd' }, wacht, besluit(), 'y', later)
    expect(r.ok && r.besluit).toMatchObject({ uitkomst: 'bevestigd', sanctie: 'schorsing', schorsing: { aantal: 2, vanaf: '2027-01-12', pauzes: [{ van: '2027-01-18', tot: '2027-02-01' }] }, door: 'y' })
    // Het weekend van 16/1 zat hij uit; 23/1 viel in het beroep; op 6/2 mist hij zijn tweede.
    const rs = [ronde({ besluit: besluit() }), { ...wacht, besluit: r.ok ? r.besluit : null }]
    expect([geschorstOp(rs, '2027-02-06', dagen), geschorstOp(rs, '2027-02-13', [...dagen, '2027-02-13'])]).toEqual(['Geschorst: nog 1 speeldag', null])
    const d = leesBesluit({ ...m, uitkomst: 'bevestigd' }, wacht, besluit({ schorsing: { soort: 'datum', vanaf: '2027-01-12', tot: '2027-01-31' } }), 'y', later)
    expect(d.ok && d.besluit.schorsing!.tot).toBe('2027-02-15')
    expect(leesBesluit({ ...m, uitkomst: 'terug' }, { ...b, instantie: 'cassatie' }, besluit(), 'y', later).ok).toBe(false)
  })
})
