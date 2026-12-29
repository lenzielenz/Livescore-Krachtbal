'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { loginNaarEmail, TESTER_ROLLEN, type TesterRol } from '@/lib/demoruimte/rollen'
import { clearNavAuth } from '@/lib/nav-auth-cache'
import Ic from '@/components/Ic'

// Eigen account in de proefomgeving (lib/demoruimte/testers.ts): naam, loginnaam, wachtwoord, rol en club.
// Wie zijn club niet ziet staan, maakt ze aan (met een heren- en damesploeg). Na het aanmaken ben je meteen
// ingelogd; later log je in met je loginnaam op /inloggen.

export type ClubKeuze = { id: number; naam: string; ploegen: { id: number; naam: string }[] }
export type TesterLijstRij = {
  id: number
  naam: string
  login: string
  rol: string
  club: string | null
}

const NIEUW = 'nieuw'

const voorstel = (naam: string, club: string) => {
  const voornaam = naam.trim().split(/\s+/)[0] ?? ''
  const c =
    club
      .replace(/^(KBC|KC|KBK|KV|KBV)\s+/i, '')
      .replace(/\s+(KBC|KC|KBK)$/i, '')
      .split(/\s+/)[0] ?? ''
  return (loginNaarEmail([voornaam, c].filter(Boolean).join('.')) ?? '').split('@')[0]
}

export function EigenAccount({ clubs }: { clubs: ClubKeuze[] }) {
  const [naam, setNaam] = useState('')
  const [login, setLogin] = useState('')
  const [loginAangepast, setLoginAangepast] = useState(false)
  const [wachtwoord, setWachtwoord] = useState('')
  const [rol, setRol] = useState<TesterRol>('clubbeheerder')
  const [club, setClub] = useState<string>('')
  const [nieuweClub, setNieuweClub] = useState('')
  const [plaats, setPlaats] = useState('')
  const [ploeg, setPloeg] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const [klaar, setKlaar] = useState<{ login: string; start: string } | null>(null)

  const rolInfo = TESTER_ROLLEN.find((r) => r.sleutel === rol)!
  const gekozenClub = clubs.find((c) => String(c.id) === club) ?? null
  const clubNaam = club === NIEUW ? nieuweClub : (gekozenClub?.naam ?? '')
  const loginWaarde = loginAangepast
    ? login
    : voorstel(naam, rolInfo.club ? clubNaam : rolInfo.sleutel)
  const ploegen = useMemo(() => gekozenClub?.ploegen ?? [], [gekozenClub])

  if (klaar) {
    return (
      <div className="dr-eigen-klaar" role="status">
        <strong><Ic>✅</Ic> Je account staat klaar.</strong>
        <p>
          Je loginnaam is <code>{klaar.login.split('@')[0]}</code> — onthoud hem samen met je
          wachtwoord. Je kan altijd opnieuw inloggen via <a href="/inloggen">Inloggen</a>; alles wat
          je doet, blijft bewaard.
        </p>
        <a className="dr-knop dr-knop-link" href={klaar.start}>
          Naar mijn werkplek
        </a>
      </div>
    )
  }

  return (
    <form
      className="dr-eigen"
      onSubmit={async (e) => {
        e.preventDefault()
        setBezig(true)
        setFout(null)
        try {
          const res = await fetch('/api/demoruimte/testers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              naam,
              loginnaam: loginWaarde,
              wachtwoord,
              rol,
              club: club === NIEUW ? null : club || null,
              nieuweClub: club === NIEUW ? { naam: nieuweClub, plaats } : null,
              ploeg: ploeg || null,
            }),
          })
          const j = (await res.json().catch(() => ({}))) as {
            ok?: boolean
            login?: string
            start?: string
            error?: string
          }
          if (!res.ok || !j.ok) return setFout(j.error ?? 'Het account maken lukte niet.')
          clearNavAuth()
          setKlaar({ login: String(j.login), start: String(j.start ?? '/') })
        } catch {
          setFout('Geen verbinding.')
        } finally {
          setBezig(false)
        }
      }}
    >
      <div className="dr-eigen-rollen" role="radiogroup" aria-label="Je rol">
        {TESTER_ROLLEN.map((r) => (
          <label key={r.sleutel} className={`dr-eigen-rol ${rol === r.sleutel ? 'aan' : ''}`}>
            <input
              type="radio"
              name="rol"
              value={r.sleutel}
              checked={rol === r.sleutel}
              onChange={() => setRol(r.sleutel)}
            />
            <strong>{r.label}</strong>
            <span>{r.uitleg}</span>
          </label>
        ))}
      </div>

      <div className="dr-eigen-velden">
        <label>
          Je naam
          <input
            value={naam}
            onChange={(e) => setNaam(e.target.value)}
            required
            minLength={2}
            maxLength={60}
            autoComplete="name"
            placeholder="Voornaam Achternaam"
          />
        </label>

        {rolInfo.club && (
          <label>
            Je club
            <select
              value={club}
              onChange={(e) => {
                setClub(e.target.value)
                setPloeg('')
              }}
              required
            >
              <option value="">— kies je club —</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.naam}
                </option>
              ))}
              <option value={NIEUW}>➕ Mijn club staat er niet bij</option>
            </select>
          </label>
        )}
        {rolInfo.club && club === NIEUW && (
          <>
            <label>
              Naam van je club
              <input
                value={nieuweClub}
                onChange={(e) => setNieuweClub(e.target.value)}
                required
                minLength={3}
                maxLength={60}
                placeholder="bv. KBC Roeselare"
              />
            </label>
            <label>
              Gemeente
              <input
                value={plaats}
                onChange={(e) => setPlaats(e.target.value)}
                maxLength={60}
                placeholder="bv. Roeselare"
              />
            </label>
          </>
        )}
        {rolInfo.ploeg && club !== NIEUW && (
          <label>
            Je ploeg
            <select
              value={ploeg}
              onChange={(e) => setPloeg(e.target.value)}
              required
              disabled={!gekozenClub}
            >
              <option value="">{gekozenClub ? '— kies de ploeg —' : 'kies eerst je club'}</option>
              {ploegen.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.naam}
                </option>
              ))}
            </select>
          </label>
        )}

        <label>
          Loginnaam
          <input
            value={loginWaarde}
            onChange={(e) => {
              setLogin(e.target.value)
              setLoginAangepast(true)
            }}
            required
            minLength={3}
            maxLength={40}
            autoComplete="username"
            placeholder="bv. jan.sintmichiels"
            spellCheck={false}
          />
        </label>
        <label>
          Wachtwoord
          <input
            type="password"
            value={wachtwoord}
            onChange={(e) => setWachtwoord(e.target.value)}
            required
            minLength={8}
            maxLength={100}
            autoComplete="new-password"
            placeholder="minstens 8 tekens"
          />
        </label>
      </div>
      {rolInfo.ploeg && club === NIEUW && (
        <p className="dr-eigen-tip">
          Je nieuwe club krijgt een heren- en een damesploeg; je coacht of traint eerst de
          herenploeg.
        </p>
      )}
      <p className="dr-eigen-tip">
        Gebruik hier geen wachtwoord dat je elders gebruikt. Er gaan geen mails uit: je loginnaam is
        geen e-mailadres.
      </p>
      <button type="submit" className="dr-knop" disabled={bezig}>
        {bezig ? 'Even…' : 'Maak mijn account'}
      </button>
      {fout && <p className="dr-fout">{fout}</p>}
    </form>
  )
}

export function TesterLijst({ testers, beheer }: { testers: TesterLijstRij[]; beheer: boolean }) {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [fout, setFout] = useState<string | null>(null)
  if (testers.length === 0) return <p className="dr-voet">Nog niemand heeft een eigen account.</p>
  return (
    <div className="dr-testers">
      <table>
        <thead>
          <tr>
            <th>Naam</th>
            <th>Loginnaam</th>
            <th>Rol</th>
            <th>Club</th>
            <th aria-label="Weghalen" />
          </tr>
        </thead>
        <tbody>
          {testers.map((t) => (
            <tr key={t.id}>
              <td>{t.naam}</td>
              <td>
                <code>{t.login}</code>
              </td>
              <td>{t.rol}</td>
              <td>{t.club ?? '—'}</td>
              {
                <td>
                  <button
                    type="button"
                    className="dr-weg"
                    onClick={async () => {
                      if (beheer && !code.trim()) return setFout('Geef eerst de beheercode.')
                      if (
                        !window.confirm(
                          `Het account van ${t.naam} (${t.login}) weghalen? Wat die persoon deed, blijft staan.`,
                        )
                      )
                        return
                      const res = await fetch('/api/demoruimte/testers', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: t.id, beheercode: code }),
                      })
                      const j = (await res.json().catch(() => ({}))) as { error?: string }
                      if (!res.ok) return setFout(j.error ?? 'Weghalen lukte niet.')
                      setFout(null)
                      router.refresh()
                    }}
                  >
                    Weghalen
                  </button>
                </td>
              }
            </tr>
          ))}
        </tbody>
      </table>
      {(beheer || fout) && (
        <div className="dr-reset">
          {beheer && (
            <input
              type="password"
              className="dr-beheercode"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Beheercode"
              aria-label="Beheercode om accounts weg te halen"
              autoComplete="off"
            />
          )}
          {fout && <span className="dr-reset-fout">{fout}</span>}
        </div>
      )}
    </div>
  )
}
