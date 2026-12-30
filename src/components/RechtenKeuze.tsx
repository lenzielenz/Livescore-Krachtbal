'use client'

import { CalendarDays, Euro, Landmark, Lock, Monitor, Newspaper, Users, type LucideIcon } from 'lucide-react'

import { CLUB_RECHTEN, type ClubRecht } from '@/lib/club-rechten'
import './rechten-keuze.css'

export const RECHT_ICOON: Record<ClubRecht, LucideIcon> = { wedstrijden: CalendarDays, leden: Users, geld: Euro, bestuur: Landmark, nieuws: Newspaper, schermen: Monitor }

/** Zes rechten om aan te tikken: voor een club (de federatie) of voor een lid (de clubbeheerder). */
export function RechtenKeuze({ voor, aan, kan, half = [], bezig, onZet }: { voor: string; aan: ClubRecht[]; /** Wat uitgedeeld mag worden; de rest staat op slot. */ kan?: ClubRecht[]; /** Aan bij sommige, niet bij alle (alle clubs samen). */ half?: ClubRecht[]; bezig?: boolean; onZet: (recht: ClubRecht, aan: boolean) => void }) {
  return (
    <div className="rk" role="group" aria-label={`Rechten van ${voor}`}>
      {CLUB_RECHTEN.map((r) => {
        const Icoon = RECHT_ICOON[r.key]
        const slot = kan != null && !kan.includes(r.key)
        const staat = !slot && aan.includes(r.key)
        return (
          <button key={r.key} type="button" aria-pressed={half.includes(r.key) ? 'mixed' : staat} disabled={bezig || slot} title={slot ? 'Je club heeft dit recht niet van de federatie' : undefined} onClick={() => onZet(r.key, !staat)}>
            <Icoon size={20} aria-hidden />
            <span>
              <b>{r.label}</b>
              <small>{slot ? 'Niet van de federatie' : r.wat}</small>
            </span>
            {slot && <Lock size={15} aria-hidden />}
          </button>
        )
      })}
    </div>
  )
}
