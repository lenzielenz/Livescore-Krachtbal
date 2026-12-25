'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { wisselRol } from '@/components/DemoRolWissel'

export function CodeInvoer() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [fout, setFout] = useState<string | null>(null)
  return (
    <form
      className="dr-code"
      onSubmit={async (e) => {
        e.preventDefault()
        const res = await fetch('/api/demoruimte/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
        if (!res.ok) return setFout('Die code klopt niet.')
        router.refresh()
      }}
    >
      <p>Geef de toegangscode van de demoruimte.</p>
      <input type="password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} aria-label="Toegangscode" />
      <button type="submit" className="dr-knop">
        Binnen
      </button>
      {fout && <p className="dr-fout">{fout}</p>}
    </form>
  )
}

// Met DEMO_BEHEERCODE (proefomgeving) vraagt wissen een tweede code: enkel de beheerder wist het werk van iedereen.
function BeheerCode({ waarde, zet }: { waarde: string; zet: (v: string) => void }) {
  return <input type="password" className="dr-beheercode" value={waarde} onChange={(e) => zet(e.target.value)} placeholder="Beheercode" aria-label="Beheercode van de proefomgeving" autoComplete="off" />
}

export function Klaarzetten({ klaar, beheer = false }: { klaar: boolean; beheer?: boolean }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [code, setCode] = useState('')
  const [verslag, setVerslag] = useState<{ ok: boolean; stappen: string[]; fout?: string; duurMs: number } | null>(null)
  return (
    <div className="dr-klaar">
      {beheer && <BeheerCode waarde={code} zet={setCode} />}
      <button
        type="button"
        className="dr-knop"
        disabled={bezig}
        onClick={async () => {
          if (beheer && !code.trim()) return setVerslag({ ok: false, stappen: [], fout: 'Geef eerst de beheercode.', duurMs: 0 })
          if (klaar && !window.confirm(beheer ? 'Alles in de proefomgeving wissen en opnieuw klaarzetten? Het werk van iedereen die hier test, verdwijnt.' : 'Alles in de demo wissen en opnieuw klaarzetten? Wat je tijdens een vorige demo deed, verdwijnt.')) return
          setBezig(true)
          setVerslag(null)
          try {
            const res = await fetch('/api/demoruimte/klaarzetten', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beheercode: code }) })
            setVerslag((await res.json().catch(() => ({ ok: false, stappen: [], fout: 'Onverwacht antwoord.', duurMs: 0 }))) as never)
            router.refresh()
          } catch {
            setVerslag({ ok: false, stappen: [], fout: 'Geen verbinding.', duurMs: 0 })
          } finally {
            setBezig(false)
          }
        }}
      >
        <Ic>{bezig ? '⏳ Bezig met klaarzetten… (± 1 minuut)' : klaar ? '↻ Opnieuw klaarzetten' : '▶ Demo klaarzetten'}</Ic>
      </button>
      {verslag && (
        <div className={verslag.ok ? 'dr-verslag' : 'dr-verslag dr-fout'} role="status">
          <strong><Ic>{verslag.ok ? `✅ Klaar in ${Math.round(verslag.duurMs / 1000)} s` : `⚠️ ${verslag.fout}`}</Ic></strong>
          <ul>
            {verslag.stappen.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// Enkel het referendum opnieuw klaarzetten (stemmen en uitslag weg, verse open ronde), zonder de
// rest van de demo te wissen: om het stemmen of de bekendmaking nog eens te tonen.
export function ReferendumReset({ beheer = false }: { beheer?: boolean }) {
  const router = useRouter()
  const [bezig, setBezig] = useState(false)
  const [code, setCode] = useState('')
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string } | null>(null)
  return (
    <div className="dr-reset">
      {beheer && <BeheerCode waarde={code} zet={setCode} />}
      <button
        type="button"
        className="dr-knop dr-knop-klein"
        disabled={bezig}
        onClick={async () => {
          if (beheer && !code.trim()) return setMelding({ ok: false, tekst: 'Geef eerst de beheercode.' })
          if (!window.confirm('Het referendum resetten? Alle stemmen en de bekendgemaakte uitslag van dit seizoen verdwijnen.')) return
          setBezig(true)
          setMelding(null)
          try {
            const res = await fetch('/api/demoruimte/referendum', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beheercode: code }) })
            const j = (await res.json().catch(() => ({}))) as { ok?: boolean; melding?: string; error?: string }
            setMelding({ ok: Boolean(j.ok), tekst: j.ok ? String(j.melding ?? 'Gereset.') : String(j.error ?? 'Resetten mislukt.') })
            router.refresh()
          } catch {
            setMelding({ ok: false, tekst: 'Geen verbinding.' })
          } finally {
            setBezig(false)
          }
        }}
      >
        <Ic>{bezig ? '⏳ Bezig…' : '↻ Referendum resetten'}</Ic>
      </button>
      {melding && (
        <span className={melding.ok ? 'dr-reset-ok' : 'dr-reset-fout'} role="status">
          <Ic>{melding.ok ? '✅ ' : '⚠️ '}</Ic>
          {melding.tekst}
        </span>
      )}
    </div>
  )
}

export function RolKiezer({ huidig, rollen }: { huidig: string | null; rollen: { sleutel: string; label: string; naam: string; icoon: string; start: string }[] }) {
  const [bezig, setBezig] = useState<string | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const kies = async (sleutel: string, start: string) => {
    setBezig(sleutel)
    setFout(null)
    const f = await wisselRol(sleutel, start)
    if (f) {
      setFout(f)
      setBezig(null)
    }
  }
  return (
    <>
      <div className="dr-rollen">
        {rollen.map((r) => (
          <button key={r.sleutel} type="button" className={`dr-rol ${huidig === r.sleutel ? 'aan' : ''}`} disabled={bezig != null} onClick={() => void kies(r.sleutel, r.start)}>
            <span className="dr-rol-icoon"><Ic>{r.icoon}</Ic></span>
            <span className="dr-rol-label">{r.label}</span>
            <span className="dr-rol-naam">{bezig === r.sleutel ? 'Even…' : r.naam}</span>
          </button>
        ))}
        <button type="button" className={`dr-rol ${huidig === 'publiek' ? 'aan' : ''}`} disabled={bezig != null} onClick={() => void kies('publiek', '/')}>
          <span className="dr-rol-icoon"><Ic>👤</Ic></span>
          <span className="dr-rol-label">Niet ingelogd</span>
          <span className="dr-rol-naam">bezoeker</span>
        </button>
      </div>
      {fout && <p className="dr-fout">{fout}</p>}
    </>
  )
}
