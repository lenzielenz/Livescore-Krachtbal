'use client'

import { Printer, Send } from 'lucide-react'

import { QrCode } from '@/components/QrCode'
import { documentTitel, documentUrl, drukAf, stuurDoor } from '@/lib/pdf-delen'
import './medisch-document.css'

/**
 * Het medisch document van een nieuw lid, met zijn eigen QR-code: het komt meteen mee als iemand ingeschreven is. Doorsturen
 * naar het lid of de ouder, of afdrukken en meegeven. `code`: van de server (lib/medische-kaart-code.ts).
 */
export function MedischDocument({ lid, naam, voornaam, code, gemaild }: { lid: number; naam: string; voornaam: string; code: string; /** Het adres waar het al naartoe ging. */ gemaild?: string | null }) {
  const url = documentUrl(lid)
  return (
    <div className="md">
      <button type="button" className="md-blad" onClick={() => drukAf(url)} aria-label={`Medisch document van ${naam} openen`}>
        <span>
          <small>Medisch attest</small>
          <strong>{naam}</strong>
          <em>{code}</em>
        </span>
        <QrCode value={`${window.location.origin.toUpperCase()}/K/${code}`} size={96} />
      </button>
      {gemaild && <p className="md-mail">Gemaild naar {gemaild}</p>}
      <div className="md-knoppen">
        <button type="button" className={gemaild ? '' : 'hoofd'} onClick={() => void stuurDoor(url, documentTitel(voornaam))}>
          <Send size={20} aria-hidden /> Stuur door
        </button>
        <button type="button" onClick={() => drukAf(url)}>
          <Printer size={20} aria-hidden /> Druk af
        </button>
      </div>
    </div>
  )
}
