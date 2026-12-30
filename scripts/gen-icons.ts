// Genereert de app-iconen: de krachtbal (scripts/ballen) op donkerblauw. Eén keer draaien wanneer de bal wijzigt:
// `pnpm tsx scripts/gen-icons.ts`. iOS wil een PNG (apple-touch-icon) en Android een maskable PNG, met de bal binnen
// de veilige cirkel.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'

const basis = process.cwd()
const pub = path.join(basis, 'public')
const bal = path.join(pub, 'ballen/geel-groot.webp')

const grond = (hoek: number, binnen = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs><radialGradient id="grond" cx="50%" cy="38%" r="75%"><stop offset="0%" stop-color="#1d3f73"/><stop offset="100%" stop-color="#0b1220"/></radialGradient></defs><rect width="512" height="512" rx="${hoek}" fill="url(#grond)"/>${binnen}</svg>`

/** `deel` = hoeveel van het vlak de bal inneemt. */
async function icoon(deel: number, hoek: number, maat: number): Promise<Buffer> {
  const px = Math.round(512 * deel)
  const laag = await sharp(bal).resize(px, px).png().toBuffer()
  const vol = await sharp(Buffer.from(grond(hoek))).composite([{ input: laag, gravity: 'centre' }]).png().toBuffer()
  return sharp(vol).resize(maat, maat).png().toBuffer()
}

async function main() {
  const klein = (await sharp(readFileSync(bal)).resize(256, 256).webp({ quality: 85 }).toBuffer()).toString('base64')
  writeFileSync(path.join(pub, 'icon.svg'), grond(112, `<image x="62" y="62" width="388" height="388" href="data:image/webp;base64,${klein}"/>`))
  writeFileSync(path.join(pub, 'icon-192.png'), await icoon(0.76, 112, 192))
  writeFileSync(path.join(pub, 'icon-512.png'), await icoon(0.76, 112, 512))
  // Volle vlakken: iOS en Android ronden zelf de hoeken af.
  writeFileSync(path.join(pub, 'apple-icon-180.png'), await icoon(0.76, 0, 180))
  writeFileSync(path.join(pub, 'icon-maskable-512.png'), await icoon(0.6, 0, 512))
  // De Android-apps: enkel de bal, op de achtergrondkleur van de app (veilige zone: het middelste 61 %).
  const android = await sharp(bal).resize(296, 296).extend({ top: 108, bottom: 108, left: 108, right: 108, background: '#00000000' }).png().toBuffer()
  writeFileSync(path.join(basis, 'android-app/app/src/main/res/drawable-nodpi/ic_launcher_fg.png'), android)
  console.log('✓ iconen')
}

void main()
