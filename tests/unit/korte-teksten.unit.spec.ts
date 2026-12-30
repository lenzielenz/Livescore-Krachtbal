// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// Elke pagina leidt zichzelf: geen uitleg van drie regels boven een scherm (docs/AFWERKING.md §Tekst). Een stuk tekst in de
// schermen is hoogstens 110 tekens. Hieronder staan de bestanden waar tekst het werk zelf is, of een waarschuwing volledig moet zijn.
const MAX = 110
const MAG = [
  'app/(frontend)/privacy/', // juridisch
  'app/(frontend)/account-verwijderen/', // wat verdwijnt en wat blijft
  'app/(frontend)/profiel/AccountVerwijderen.tsx',
  'app/(frontend)/scheidsrechter/[matchId]/VoorbehoudPaneel.tsx', // termijn en kosten
  'app/(frontend)/nieuws/', // artikels
  'app/(frontend)/demo/',
  'app/(frontend)/demoruimte/',
  'app/(frontend)/ontwerp/',
  'app/(frontend)/offline/', // zonder verbinding: hier moet alles staan
  'app/(frontend)/info/page.tsx', // een menu, geen zin
  'components/admin/',
]
const TAGS = new Set(['p', 'li', 'small', 'span', 'div', 'summary', 'label', 'em', 'td'])
const INLINE = new Set(['strong', 'b', 'em', 'i', 'a', 'Link', 'Ic', 'code', 'span', 'small', 'br'])
const SRC = path.resolve(__dirname, '../../src')

const bestanden = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? bestanden(path.join(d, f.name)) : f.name.endsWith('.tsx') ? [path.join(d, f.name)] : []))

function tekst(n: ts.Node): string {
  if (ts.isJsxText(n)) return n.text.replace(/\s+/g, ' ')
  if (ts.isJsxExpression(n)) return n.expression && ts.isStringLiteralLike(n.expression) ? n.expression.text : ''
  return ts.isJsxElement(n) ? n.children.map(tekst).join('') : ''
}

function lang(bestand: string): string[] {
  const bron = ts.createSourceFile(bestand, fs.readFileSync(bestand, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const uit: string[] = []
  const loop = (n: ts.Node) => {
    if (ts.isJsxElement(n) && TAGS.has(n.openingElement.tagName.getText()) && n.children.every((c) => !ts.isJsxElement(c) || INLINE.has(c.openingElement.tagName.getText()))) {
      const t = tekst(n).trim()
      if (t.length > MAX) {
        uit.push(`${path.relative(SRC, bestand)}:${bron.getLineAndCharacterOfPosition(n.getStart()).line + 1} (${t.length}) ${t.slice(0, 80)}…`)
        return
      }
    }
    ts.forEachChild(n, loop)
  }
  loop(bron)
  return uit
}

describe('korte teksten', () => {
  it(`geen stuk tekst van meer dan ${MAX} tekens in de schermen`, () => {
    const alle = ['app', 'components'].flatMap((d) => bestanden(path.join(SRC, d))).filter((f) => !MAG.some((m) => path.relative(SRC, f).startsWith(m)))
    expect(alle.length).toBeGreaterThan(200)
    expect(alle.flatMap(lang)).toEqual([])
  })
})
