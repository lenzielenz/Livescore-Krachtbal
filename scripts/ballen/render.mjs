// Rendert alle ballen uit het 3D-model (krachtbal.js): `node scripts/ballen/render.mjs`. Nodig: Chrome.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const basis = path.resolve(import.meta.dirname, '../..')
const require = createRequire(path.join(basis, 'package.json'))
const { chromium } = require('@playwright/test')
const sharp = require('sharp')

/** Kleur van het leder en van de opdruk. De eerste vier zijn de kleuren per reeks, de andere de gewichten in de winkel. */
const BALLEN = {
  geel: ['#d9a51f', '#6b3200'],
  wit: ['#eef0ee', '#3b4048'],
  rood: ['#d5322d', '#4a0806'],
  blauw: ['#2a6fd0', '#071d44'],
  oranje: ['#ee8a24', '#5c2600'],
  roze: ['#f0988c', '#6d1a14'],
  lichtblauw: ['#8db7f2', '#12366e'],
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' }
const server = createServer((vraag, antwoord) => {
  try {
    const pad = path.join(basis, decodeURIComponent(new URL(vraag.url, 'http://x').pathname))
    if (!pad.startsWith(basis)) throw new Error('buiten de map')
    const inhoud = readFileSync(pad)
    antwoord.writeHead(200, { 'content-type': TYPES[path.extname(pad)] ?? 'application/octet-stream' }).end(inhoud)
  } catch {
    antwoord.writeHead(404).end()
  }
}).listen(0, '127.0.0.1')
await new Promise((klaar) => server.once('listening', klaar))

const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } })
p.on('pageerror', (e) => console.error(e.message))
await p.goto(`http://127.0.0.1:${server.address().port}/scripts/ballen/index.html`)
await p.waitForFunction(() => window.KLAAR, null, { timeout: 60000 })
const beeld = async (naam, stand, maat) => {
  await p.evaluate(([k, t, s]) => window.teken(k, t, s), [...BALLEN[naam], stand])
  const png = await p.locator('#c').screenshot({ omitBackground: true })
  return sharp(await sharp(png).trim().toBuffer()).resize(maat, maat, { fit: 'contain', background: '#00000000' }).webp({ quality: 88, alphaQuality: 95 }).toBuffer()
}
const uit = path.join(basis, 'public/ballen')
mkdirSync(uit, { recursive: true })
for (const naam of Object.keys(BALLEN)) {
  writeFileSync(path.join(uit, `${naam}.webp`), await beeld(naam, 'klein', 128))
  writeFileSync(path.join(uit, `${naam}-groot.webp`), await beeld(naam, 'groot', 512))
}
// De Story-affiche wordt in de browser op een canvas getekend; zo'n SVG mag geen externe bestanden laden.
const data = async (stand, maat) => `data:image/webp;base64,${(await beeld('geel', stand, maat)).toString('base64')}`
writeFileSync(
  path.join(basis, 'src/lib/gouden-krachtbal.ts'),
  `// Gemaakt door scripts/ballen/render.mjs, niet met de hand aanpassen. De krachtbal als data-URI: de Story-SVG wordt in
// de browser op een canvas getekend (svg-to-png.ts), en een SVG-als-afbeelding mag geen externe bestanden laden.
/** Groot, met KRACHTBAL op de schelp (640 × 640). */
export const GOUDEN_KRACHTBAL = '${await data('groot', 640)}'
/** Als icoon (112 × 112). */
export const KRACHTBAL_KLEIN = '${await data('klein', 112)}'
`,
)
if (process.argv[2]) for (const stand of ['voor', 'groot', 'klein']) writeFileSync(`${process.argv[2]}/${stand}.webp`, await beeld('geel', stand, 640))
await b.close()
server.close()
console.log('✓', Object.keys(BALLEN).length * 2, 'ballen in public/ballen')
