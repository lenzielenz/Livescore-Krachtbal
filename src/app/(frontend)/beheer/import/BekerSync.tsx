'use client'

import { useState } from 'react'
import Ic from '@/components/Ic'

type Rapport = {
  ok?: boolean
  commit?: boolean
  url?: string
  gelezen?: number
  aangemaakt?: number
  verplaatst?: number
  ongewijzigd?: number
  uitslagen?: number
  zelfAangetekend?: string[]
  onbekend?: string[]
  nieuwePloegen?: string[]
  voorbeelden?: string[]
  fouten?: string[]
  error?: string
}

// De bekerloting van krachtbal.be/bekercompetitie.php op de kalender zetten. Eerst een
// voorbeschouwing; pas na "Overnemen" wordt er iets aangemaakt (zie lib/beker-toepassen.ts).
export function BekerSync() {
  const [busy, setBusy] = useState(false)
  const [rapport, setRapport] = useState<Rapport | null>(null)

  const run = async (commit: boolean) => {
    setBusy(true)
    try {
      const res = await fetch('/api/beker/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ commit }),
      })
      setRapport(await res.json())
    } catch (e) {
      setRapport({ error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const lijst = (titel: string, items: string[] | undefined, hint?: string, open = false) =>
    items && items.length > 0 ? (
      <details className="imp-det" open={open}>
        <summary>
          {titel}: {items.length}
        </summary>
        <ul>{items.map((s, i) => <li key={i}>{s}</li>)}</ul>
        {hint && <p className="imp-hint">{hint}</p>}
      </details>
    ) : null

  return (
    <div className="imp">
      <div className="imp-actions">
        <button type="button" className="sk-btn" disabled={busy} onClick={() => void run(false)}>
          <Ic>{busy ? 'Bezig…' : '👁 Loting ophalen en tonen (niets opslaan)'}</Ic>
        </button>
        <button type="button" className="sk-btn primary" disabled={busy} onClick={() => void run(true)}>
          <Ic>{busy ? 'Bezig…' : '🏆 Bekerwedstrijden overnemen'}</Ic>
        </button>
      </div>

      {rapport &&
        (rapport.error ? (
          <p className="wb-msg">{rapport.error}</p>
        ) : (
          <div className="imp-report">
            <div className="rep-cards">
              <div className="rep-card"><span className="rep-num">{rapport.gelezen ?? 0}</span><span className="rep-lbl">Op de site</span></div>
              <div className="rep-card"><span className="rep-num">{rapport.aangemaakt ?? 0}</span><span className="rep-lbl">{rapport.commit ? 'Aangemaakt' : 'Nieuw'}</span></div>
              <div className="rep-card"><span className="rep-num">{rapport.verplaatst ?? 0}</span><span className="rep-lbl">Verplaatst</span></div>
              <div className="rep-card"><span className="rep-num">{rapport.uitslagen ?? 0}</span><span className="rep-lbl">Uitslagen</span></div>
              <div className="rep-card"><span className="rep-num">{rapport.ongewijzigd ?? 0}</span><span className="rep-lbl">Al gelijk</span></div>
            </div>
            <p className="imp-note">
              <Ic>{rapport.commit
                ? `✓ Bekerkalender bijgewerkt van ${rapport.url ?? 'krachtbal.be'}.`
                : 'Voorbeeld — er is nog niets opgeslagen. Controleer hieronder en klik "Bekerwedstrijden overnemen".'}</Ic>
            </p>
            {lijst('Wedstrijden', rapport.voorbeelden, undefined, true)}
            {lijst(
              '? Niet gelukt',
              rapport.onbekend,
              'Deze wedstrijden konden niet aangemaakt worden; de reden staat erbij.',
              true,
            )}
            {lijst(
              rapport.commit ? '＋ Nieuwe bekerploeg aangemaakt' : '＋ Nieuwe bekerploeg (wordt aangemaakt)',
              rapport.nieuwePloegen,
              'Bestond niet in livescore. Ze staat in de reeks "beker" en telt dus in geen rangschikking mee.',
              true,
            )}
            {lijst('↷ Zelf aangetekend — uitslag niet aangeraakt', rapport.zelfAangetekend)}
            {lijst('Fouten', rapport.fouten)}
          </div>
        ))}
    </div>
  )
}
