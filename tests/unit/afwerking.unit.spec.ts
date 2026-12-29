import fs from 'fs'
import path from 'path'

import { describe, expect, it } from 'vitest'

import { ICONEN } from '@/lib/iconen'

// Bewaakt docs/AFWERKING.md: knoppen en afwerking blijven overal dezelfde.
const BUITEN = /virtueel|pronostiek\/rad|\(payload\)/

function bestanden(map: string, eind: string): string[] {
  return fs.readdirSync(map, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(map, e.name)
    return e.isDirectory() ? bestanden(p, eind) : p.endsWith(eind) && !BUITEN.test(p) ? [p] : []
  })
}
const css = bestanden('src', '.css').map((p) => ({ p, s: fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }))
const tsx = bestanden('src', '.tsx').map((p) => ({ p, s: fs.readFileSync(p, 'utf8') }))

const KNOP = /(^|[\s,.-])[\w-]*(btn|knop)(?![a-z])[\w-]*(\.[\w-]+)*(:hover[^\s,]*)?\s*$/
function knopregels() {
  return css.flatMap(({ p, s }) =>
    [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].split(',').every((sel) => KNOP.test(sel)))
      .map((m) => ({ waar: `${p}: ${m[1].trim()}`, sel: m[1], inhoud: m[2] })),
  )
}

describe('afwerking', () => {
  it('geen verloop of gloed op een knop', () => {
    const fout = knopregels().filter(({ inhoud }) => /(linear|conic)-gradient\(/.test(inhoud) || /box-shadow:[^;]*\b(1\d|[2-9]\d)px[^;]*(accent|pop|home|away)/.test(inhoud))
    expect(fout.map((f) => f.waar)).toEqual([])
  })

  it('niets wipt op als je erover gaat', () => {
    const fout = css.flatMap(({ p, s }) => [...s.matchAll(/([^{}]*:hover[^{}]*)\{[^{}]*transform:\s*translate(Y|X)?\(-?\dpx/g)].map((m) => `${p}: ${m[1].trim()}`))
    expect(fout).toEqual([])
  })

  it('geen kapitalen via de stijl (de eerste letter van een datum mag)', () => {
    const fout = css.flatMap(({ p, s }) => [...s.matchAll(/([^{}]+)\{[^{}]*text-transform:\s*uppercase/g)].filter((m) => !/first-letter/.test(m[1])).map((m) => `${p}: ${m[1].trim()}`))
    expect(fout).toEqual([])
  })

  it('geen pijltje achter een knop of link', () => {
    const fout = tsx.filter(({ p }) => !/components\/admin|ontwerp\//.test(p)).flatMap(({ p, s }) => [...s.matchAll(/([^\n]*)→\s*<\/(Link|a|button)>/g)].map((m) => `${p}: ${m[1].trim()}`))
    expect(fout).toEqual([])
  })

  it('elke knopfamilie haalt haar kleur uit knoppen.css', () => {
    const gedeeld = fs.readFileSync('src/components/knoppen.css', 'utf8')
    const families = [...gedeeld.matchAll(/\.([\w-]*(?:btn|knop))\b/g)].map((m) => m[1])
    const fout = knopregels().filter(({ waar, sel, inhoud }) => !waar.includes('knoppen.css') && families.some((f) => sel.trim() === `.${f}`) && /(^|[;\s])(background|border-radius|font-weight|font):/.test(inhoud))
    expect(fout.map((f) => f.waar)).toEqual([])
  })

  // Losse kleuren die er al stonden (op een vol vlak, of op een scherm dat altijd donker is). Dit getal mag
  // enkel zakken: een nieuwe tekstkleur is een token of light-dark(licht, donker), anders is ze in één van
  // de twee thema's onleesbaar.
  it('geen nieuwe losse tekstkleur', () => {
    const n = css.reduce((t, { s }) => t + [...s.matchAll(/(?:^|[\s;{])color:\s*#[0-9a-fA-F]{3,8}\b/g)].length, 0)
    expect(n).toBeLessThanOrEqual(295)
  })

  it('elk icoon in de tabel staat in het lettertype', () => {
    const tabel = JSON.parse(fs.readFileSync('scripts/iconen.json', 'utf8')) as Record<string, string>
    expect(Object.keys(ICONEN)).toEqual(Object.keys(tabel))
  })
})
