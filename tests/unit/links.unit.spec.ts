import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Elke vaste link in de code moet naar een bestaande bladzijde gaan. Zo stond er lang een link naar /clubs zonder dat
// die bladzijde bestond.
const APP = join(process.cwd(), 'src/app')
const wortels = readdirSync(APP).filter((d) => d.startsWith('(')).map((d) => join(APP, d)).concat(APP)

function bestaat(pad: string): boolean {
  if (existsSync(join(process.cwd(), 'public', pad))) return true
  const zoek = (map: string, delen: string[]): boolean => {
    if (!existsSync(map)) return false
    if (!delen.length) return ['page.tsx', 'route.ts', 'route.tsx'].some((f) => existsSync(join(map, f))) || readdirSync(map).some((d) => d.startsWith('[[...'))
    const [eerste, ...rest] = delen
    const mappen = readdirSync(map, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    return mappen.some((d) => d.startsWith('[[...') || d.startsWith('[...') || ((d === eerste || d.startsWith('[')) && zoek(join(map, d), rest)))
  }
  const delen = pad.split('/').filter(Boolean)
  return wortels.some((w) => zoek(w, delen))
}

describe('links', () => {
  it('elke vaste link in de code gaat naar een bestaande bladzijde', () => {
    const bestanden = execSync('git ls-files -co --exclude-standard src').toString().split('\n').filter((f) => /\.tsx?$/.test(f) && !f.includes('payload-types') && !f.includes('migrations') && existsSync(f))
    const fout = new Set<string>()
    for (const f of bestanden)
      // In het dashboard is elke tekst die met / begint een link; elders enkel achter href, url, redirect of push.
      for (const m of readFileSync(f, 'utf8').matchAll(/lib\/dashboard\.ts$/.test(f) ? /['`](\/[a-z0-9/_-]*)(?=['`?#])/g : /(?:href(?:=|:\s*)\{?|url:\s*|redirect\(|push\()["'`](\/[a-z0-9/_-]*)(?=["'`?#])/g)) if (!bestaat(m[1]!)) fout.add(`${m[1]} in ${f}`)
    expect([...fout]).toEqual([])
  })
})
