import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Sta dev-toegang toe vanaf het lokale netwerk (bv. tablet bij het veld).
  // Zonder dit blokkeert Next 16 in dev de client-runtime bij een niet-localhost origin,
  // waardoor de pagina niet hydrateert en knoppen niet reageren.
  allowedDevOrigins: ['192.168.0.65'],
  // ffmpeg-static levert een binaire ffmpeg (webm→mp4 voor replay-clips); niet mee bundelen,
  // anders klopt het pad naar de binary niet meer.
  serverExternalPackages: ['ffmpeg-static'],
  // Het virtueel stadion bestaat niet meer (2026-12-22): oude links en bladwijzers komen op de startpagina uit.
  // De QR-codes op het medisch attest staan in hoofdletters (lib/medische-kaart-code.ts): /K/<code> is /k/<code>, en de
  // onderste code op het blad eindigt op /2. Vóór de pagina's: de opvangpagina "bestaat niet" zou ze anders nemen. Next
  // kijkt hier niet naar hoofdletters, dus /k/<code> gaat gewoon naar zichzelf.
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/K/:code', destination: '/k/:code' },
        { source: '/K/:code/2', destination: '/k/:code' },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
  async redirects() {
    return [
      // De QR op een blanco attest: van een club (/B/12) of van niemand (/B/0).
      { source: '/B/:club(\\d{1,9})', destination: '/attest?club=:club', permanent: false },
      { source: '/B/:club(\\d{1,9})/2', destination: '/attest?club=:club', permanent: false },
      { source: '/virtueel', destination: '/', permanent: false },
      { source: '/virtueel/:pad*', destination: '/', permanent: false },
      // Analyse en training worden niet meer gebruikt (2026-12-30). De schermen staan dicht, de gegevens blijven bewaard.
      { source: '/analyse/import', destination: '/beheer/import', permanent: false },
      { source: '/analyse', destination: '/', permanent: false },
      { source: '/analyse/:pad*', destination: '/', permanent: false },
      // Het supporterpaspoort bestond uit "Ik ben erbij"; die knop is weg (2026-12-30).
      { source: '/profiel/paspoort', destination: '/profiel/badges', permanent: false },
      { source: '/beheer/training', destination: '/', permanent: false },
      { source: '/beheer/training/:pad*', destination: '/', permanent: false },
    ]
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
