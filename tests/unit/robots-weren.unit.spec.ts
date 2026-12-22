import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'

import { isGeweerdeRobot } from '@/lib/robots-weren'
import { middleware } from '@/middleware'

const META = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-externalagent/1.1)'
const vraag = (pad: string, ua: string) => middleware(new NextRequest(`https://krachtbal.live${pad}`, { headers: { 'user-agent': ua } }))

describe('robots weren', () => {
  it('weert de zware robots, maar laat ze robots.txt lezen', () => {
    expect(vraag('/match/1', META).status).toBe(403)
    expect(vraag('/', 'Mozilla/5.0 (compatible; SERankingBacklinksBot/1.0)').status).toBe(403)
    expect(vraag('/robots.txt', META).status).toBe(200)
  })

  it('laat bezoekers, zoekmachines en linkvoorbeelden door', () => {
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/27.2 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'WhatsApp/2.26',
      '',
      null,
    ])
      expect(isGeweerdeRobot(ua)).toBe(false)
  })
})
