import Ic from './Ic'
import { leesMelding } from '@/lib/melding-tekst'
import './melding-tekst.css'

/** De tekst van een melding: wedstrijden per dag met het uur vooraan, de rest als gewone zin. `max` = zoveel wedstrijden. */
export function MeldingTekst({ tekst, max = Infinity }: { tekst?: string | null; max?: number }) {
  const alles = leesMelding(tekst)
  if (!alles.length) return null
  const totaal = alles.filter((r) => r.soort === 'wedstrijd').length
  let n = 0
  const toon = alles.filter((r) => (r.soort === 'wedstrijd' ? ++n <= max : r.soort === 'dag' ? n < max : true))
  if (totaal > max) toon.splice(toon.map((r) => r.soort).lastIndexOf('wedstrijd') + 1, 0, { soort: 'zin', tekst: `en nog ${totaal - max}` })
  return (
    <span className="mt">
      {toon.map((r, i) =>
        r.soort === 'wedstrijd' ? (
          <span key={i} className="mt-w">
            <b>{r.uur}</b> <span>{r.tekst}</span>
          </span>
        ) : (
          <span key={i} className={r.soort === 'dag' ? 'mt-dag' : 'mt-zin'}>
            <Ic>{r.tekst}</Ic>
          </span>
        ),
      )}
    </span>
  )
}
