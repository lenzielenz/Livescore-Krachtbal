import { type TestData, testNaam, testVerloop } from '@/lib/testspelers'
import { fmtClock } from '@/lib/klok-tekst'
import './test-verloop.css'

/** Wat er met de testspelers gebeurde: punten per speler, wie er staat, en elk doelpunt en elke wissel. */
export function TestVerloop({ data, thuis, uit }: { data: TestData; thuis: string; uit: string }) {
  const verloop = testVerloop(data)
  return (
    <section className="ssk-test" aria-label="Testspelers">
      <div className="ssk-test-ploegen">
        {(['home', 'away'] as const).map((side) => (
          <div key={side} className={`ssk-test-ploeg ${side}`}>
            <b>{side === 'home' ? thuis : uit}</b>
            <ul>
              {data.stand[side].spelers.map((s) => (
                <li key={s.k} className={data.stand[side].veld.includes(s.k) ? 'veld' : ''}>
                  <i>{s.nr}</i>
                  <span>
                    {testNaam(s)}
                    {data.stand[side].kapitein === s.k && ' (C)'}
                  </span>
                  <strong>{data.doelen.reduce((n, g) => n + (g.side === side && g.k === s.k ? g.punten : 0), 0)}</strong>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {verloop.length > 0 && (
        <ol>
          {[...verloop].reverse().map((r, i) => (
            <li key={i} className={r.side}>
              <time>
                H{r.half} {fmtClock(r.clock)}
              </time>
              <span>
                <b>{r.soort === 'doel' ? `+${r.punten}` : '⇄'}</b> {r.tekst}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
