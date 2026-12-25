'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'

import { loginNaarEmail } from '@/lib/demoruimte/rollen'
import { clearNavAuth } from '@/lib/nav-auth-cache'
import { isDemoOmgeving } from '@/lib/omgeving'

// Gebrande frontend-login: logt in via Payload's REST-auth en stuurt door naar
// Mijn Krachtbal, voor elk account hetzelfde venster (supporter, club, scheidsrechter, federatie).
export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // Optionele terugkeerbestemming (?next=/…). Enkel interne paden toelaten — nooit een externe
  // URL — zodat de login niet als open redirect misbruikt kan worden.
  const nextRaw = searchParams.get('next')
  const nextPath = nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/hub'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // In de proefomgeving loggen testers in met hun loginnaam (zonder @): die hoort bij …@proef.krachtbal.be.
  const proef = isDemoOmgeving()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/users/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: proef && !email.includes('@') ? (loginNaarEmail(email) ?? email) : email, password }),
      })
      if (res.ok) {
        // Verse rol-staat afdwingen zodat de navigatie meteen de juiste menu-items toont.
        clearNavAuth()
        router.refresh()
        router.push(nextPath)
      } else {
        setError('Inloggen mislukt — controleer je e-mail en wachtwoord.')
      }
    } catch {
      setError('Er ging iets mis — probeer opnieuw.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <label className="login-label">
        {proef ? 'Loginnaam of e-mail' : 'E-mail'}
        <input
          className="login-input"
          type={proef ? 'text' : 'email'}
          autoComplete="username"
          placeholder={proef ? 'bv. jan.sintmichiels' : 'naam@voorbeeld.be'}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label className="login-label">
        Wachtwoord
        <input className="login-input" type="password" autoComplete="current-password" placeholder="Je wachtwoord" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <button type="submit" className="login-btn" disabled={busy}>
        {busy ? 'Bezig…' : 'Inloggen'}
      </button>
      {error && <p className="login-error">{error}</p>}
      <p className="login-foot">
        <Link href="/wachtwoord-vergeten">Wachtwoord vergeten?</Link>
      </p>
      <p className="login-foot">
        {proef ? (
          <>
            Nog geen testaccount? <Link href="/demoruimte#eigen-account">Maak je eigen account</Link>
          </>
        ) : (
          <>
            Nog geen account? <Link href="/registreren">Registreren</Link>
          </>
        )}
      </p>
    </form>
  )
}
