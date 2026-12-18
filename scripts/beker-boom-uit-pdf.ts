// De bekerbomen van de federatie omzetten naar src/data/beker-boom-<seizoen>.json.
//
//   pnpm exec tsx scripts/beker-boom-uit-pdf.ts 2026-2027            # haalt de PDF's van krachtbal.be
//   pnpm exec tsx scripts/beker-boom-uit-pdf.ts 2026-2027 ./pdfs      # of uit een map (BHH.pdf, BHD.pdf, …)
//
// Nodig: `pdftotext` (poppler-utils; brew install poppler / apt install poppler-utils).
// Eén keer per seizoen, na de loting: de boom zelf ligt dan vast. Wie in welke ronde speelt en
// wanneer, komt daarna uit de bekerwedstrijden in livescore (lib/beker-boom.ts leidt het af).
// Opnieuw draaien mag gerust; het bestand wordt overschreven.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BEKERS } from '../src/lib/beker'
import { parseBoomBbox } from '../src/lib/beker-boom-pdf'

async function main() {
  const seizoen = process.argv[2]
  const map = process.argv[3]
  if (!seizoen || !/^\d{4}-\d{4}$/.test(seizoen)) {
    console.error('Gebruik: tsx scripts/beker-boom-uit-pdf.ts <seizoen bv. 2026-2027> [map-met-pdfs]')
    process.exit(1)
  }
  const tmp = mkdtempSync(join(tmpdir(), 'beker-boom-'))
  const bekers: Record<string, ReturnType<typeof parseBoomBbox>> = {}
  for (const b of BEKERS) {
    let pdf = map ? join(map, `${b.code}.pdf`) : ''
    if (!map || !existsSync(pdf)) {
      const url = `https://www.krachtbal.be/${encodeURIComponent(b.pdf)}`
      const res = await fetch(url)
      if (!res.ok) {
        console.warn(`⚠ ${b.code}: ${url} gaf ${res.status} — overgeslagen`)
        continue
      }
      pdf = join(tmp, `${b.code}.pdf`)
      writeFileSync(pdf, Buffer.from(await res.arrayBuffer()))
    }
    const bbox = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8' })
    const boom = parseBoomBbox(bbox)
    const ploegen = boom.rondes[0]?.vakken.flatMap((v) => [v.thuis, v.uit]).filter(Boolean).length ?? 0
    console.log(`${b.code}: ${boom.rondes.map((r) => `${r.ronde}×${r.vakken.length}`).join(' ')} · ${ploegen} ploegen`)
    bekers[b.code] = boom
  }
  const uit = join('src', 'data', `beker-boom-${seizoen}.json`)
  writeFileSync(uit, JSON.stringify({ seizoen, bron: 'https://www.krachtbal.be/bekercompetitie.php', bekers }, null, 1) + '\n')
  console.log(`✓ ${uit}`)
}

void main()
