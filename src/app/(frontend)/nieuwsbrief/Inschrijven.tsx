'use client'

import { MailCheck, Send } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'

export function Inschrijven({ keuzes, mijn, vast }: { keuzes: { club: number; naam: string }[]; mijn: string; vast: boolean }) {
  const [email, setEmail] = useState(mijn)
  const [club, setClub] = useState(keuzes[0]!.club)
  const [bezig, setBezig] = useState(false)
  const [klaar, setKlaar] = useState<'mail' | 'ja' | null>(null)
  return (
    <div className="nb-in">
      {klaar ? (
        <p className="nb-klaar" role="status">
          <MailCheck size={40} aria-hidden />
          {klaar === 'ja' ? 'Je bent ingeschreven.' : 'Kijk in je mailbox en bevestig.'}
        </p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setBezig(true)
            try {
              const r = await post<{ klaar: boolean }>('/api/nieuwsbrief', { email, club })
              setKlaar(r.klaar ? 'ja' : 'mail')
            } catch (err) {
              toast('error', (err as Error).message)
            }
            setBezig(false)
          }}
        >
          <input type="email" required autoComplete="email" placeholder="Je e-mailadres" aria-label="Je e-mailadres" value={email} readOnly={vast} onChange={(e) => setEmail(e.target.value)} />
          {keuzes.length > 1 && (
            <select aria-label="Welke nieuwsbrief" value={club} onChange={(e) => setClub(Number(e.target.value))}>
              {keuzes.map((k) => (
                <option key={k.club} value={k.club}>
                  {k.naam}
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="nb-groot" disabled={bezig}>
            <Send size={19} aria-hidden />
            Schrijf me in
          </button>
          <p className="nb-klein">Gratis. Uitschrijven kan met één tik, onderaan elke mail.</p>
        </form>
      )}
    </div>
  )
}
