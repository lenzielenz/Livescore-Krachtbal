import { zxingWasm } from '@/lib/medische-kaart-scan'

// De QR-lezer (ZXing, WebAssembly) voor de camera in de browser (components/AttestCamera.tsx): hetzelfde bestand als de
// server gebruikt, van onze eigen site. De versie staat in de link, dus de browser mag het voor altijd bewaren.
export async function GET() {
  return new Response(await zxingWasm(), {
    headers: { 'Content-Type': 'application/wasm', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}
