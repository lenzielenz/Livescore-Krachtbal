import type { MatchState } from '@/lib/match-engine'
import { testNaam, testRoster, vanTestId } from '@/lib/testspelers'
import { fmtClock } from '@/lib/use-live-clock'

/** Wat er met de testspelers gebeurde: punten per speler, wie er staat, en elk doelpunt en elke wissel. */
export function TestVerloop({ state }: { state: MatchState }) {
  const t = state.test
  if (!t) return null
  const punten = (side: 'home' | 'away', nr: number) => t.verloop.reduce((n, r) => n + (r.soort === 'doel' && r.side === side && r.nr === nr ? (r.punten ?? 0) : 0), 0)
  return (
    <section className="ssk-test" aria-label="Testspelers">
      <div className="ssk-test-ploegen">
        {(['home', 'away'] as const).map((side) => (
          <div key={side} className={`ssk-test-ploeg ${side}`}>
            <b>{state.teams[side].name}</b>
            <ul>
              {testRoster(1, 2)
                .filter((p) => vanTestId(p.id)!.side === side)
                .map((p) => (
                  <li key={p.id} className={t.veld[side].includes(p.id) ? 'veld' : ''}>
                    <i>{p.shirtNumber}</i>
                    <span>
                      {p.name}
                      {t.kapitein[side] === p.id && ' 👑'}
                    </span>
                    <strong>{punten(side, p.shirtNumber)}</strong>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      {t.verloop.length > 0 && (
        <ol>
          {[...t.verloop].reverse().map((r) => (
            <li key={`${r.soort}${r.side}${r.ts}${r.nr ?? r.uit}`} className={r.side}>
              <time>
                H{r.half} {fmtClock(r.clock)}
              </time>
              {r.soort === 'doel' ? (
                <span>
                  <b>+{r.punten}</b> {testNaam(r.side, r.nr!)}
                </span>
              ) : (
                <span>
                  <b>⇄</b> {testNaam(r.side, r.uit!)} → {testNaam(r.side, r.in!)}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
