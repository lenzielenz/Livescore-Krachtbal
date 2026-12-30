import fs from 'fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { isLicht, isThema, THEMA_SCRIPT, THEMA_SLEUTEL } from '@/lib/thema'

const draai = (toestelLicht: boolean) => {
  vi.stubGlobal('matchMedia', () => ({ matches: toestelLicht }))
  new Function(THEMA_SCRIPT)()
}

describe('thema', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.thema
    document.head.innerHTML = '<meta name="theme-color" content="#090a0c">'
  })
  const balk = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content')

  it('is donker zolang je niets kiest, ook op een licht toestel', () => {
    draai(true)
    expect(document.documentElement.dataset.thema).toBeUndefined()
    expect(balk()).toBe('#090a0c')
  })

  it('zet een bewaarde keuze vóór het tekenen', () => {
    localStorage.setItem(THEMA_SLEUTEL, 'licht')
    draai(false)
    expect(document.documentElement.dataset.thema).toBe('licht')
    expect(balk()).toBe('#eef1f5')
  })

  it('auto volgt het toestel', () => {
    localStorage.setItem(THEMA_SLEUTEL, 'auto')
    draai(false)
    expect(document.documentElement.dataset.thema).toBe('auto')
    expect(balk()).toBe('#090a0c')
    draai(true)
    expect(balk()).toBe('#eef1f5')
    expect([isLicht('auto', true), isLicht('auto', false), isLicht('donker', true), isLicht('licht', false)]).toEqual([true, false, false, true])
  })

  it('negeert onzin in de opslag', () => {
    localStorage.setItem(THEMA_SLEUTEL, '"><script>')
    draai(true)
    expect(document.documentElement.dataset.thema).toBeUndefined()
    expect(isThema('paars')).toBe(false)
  })

  it('elke kleur in de tokens heeft een lichte en een donkere waarde', () => {
    const css = fs.readFileSync('src/app/(frontend)/styles.css', 'utf8')
    const blok = css.slice(css.indexOf(':root,\n.kt-screen'), css.indexOf('}', css.indexOf(':root,\n.kt-screen')))
    const fout = [...blok.matchAll(/--([\w-]+): ([^;]*#[0-9a-f]{3,8}[^;]*);/g)].filter((m) => !m[2].includes('light-dark(')).map((m) => m[1])
    expect(fout).toEqual([])
    expect(blok).toContain('--bg:')
  })
})
