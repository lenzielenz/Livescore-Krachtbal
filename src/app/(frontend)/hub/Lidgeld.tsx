import QRCode from 'qrcode'

import { formatDateBE } from '@/lib/datetime'
import { ibanTekst } from '@/lib/lidgeld'
import type { MijnLidgeld } from '@/lib/lidgeld-server'
import { epcQrTekst } from '@/lib/submit/pdf-factuur'
import { formatEuro } from '@/lib/vergoeding'

/** Wat ik of mijn kind nog moet betalen: tik open voor de betaal-QR. */
export async function Lidgeld({ lijst }: { lijst: MijnLidgeld[] }) {
  const met = await Promise.all(
    lijst.map(async (l) => {
      const bedrag = l.beeld.volgende?.open ?? l.beeld.open
      const epc = epcQrTekst({ naam: l.rekeninghouder, iban: l.iban, bic: '', bedrag, ogm: l.ogm })
      return { ...l, bedrag, qr: epc ? await QRCode.toDataURL(epc, { errorCorrectionLevel: 'M', margin: 1, width: 320 }) : null }
    }),
  )
  return (
    <section className="hub-sec">
      <h2 className="hub-h2">Lidgeld</h2>
      <div className="hl">
        {met.map((l) => (
          <details key={l.id} className={l.beeld.stand}>
            <summary>
              <span><strong>{l.naam}</strong><small>{l.beeld.volgende ? `vóór ${formatDateBE(`${l.beeld.volgende.vervaldag}T12:00:00Z`, { day: 'numeric', month: 'long' })}` : l.club}</small></span>
              <b>{formatEuro(l.bedrag)}</b>
            </summary>
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.qr && <img src={l.qr} alt="Betaal-QR voor je bankapp" width={160} height={160} />}
              <dl>
                <dt>Rekening</dt><dd>{ibanTekst(l.iban)}</dd>
                <dt>Naam</dt><dd>{l.rekeninghouder}</dd>
                <dt>Mededeling</dt><dd>{l.ogm}</dd>
                {l.beeld.toeslag > 0 && (<><dt>Toeslag, te laat</dt><dd>{formatEuro(l.beeld.toeslag)}</dd></>)}
                {l.beeld.open !== l.bedrag && (<><dt>Nog open</dt><dd>{formatEuro(l.beeld.open)}</dd></>)}
              </dl>
            </div>
          </details>
        ))}
      </div>
    </section>
  )
}
