'use client'

import { BookmarkPlus, BookmarkCheck, CalendarPlus } from 'lucide-react'
import { useEffect, useState } from 'react'

import { FAV_MATCHES_KEY, leesBewaard, wisselBewaard, type BewaardeWedstrijd } from '@/lib/fav-matches'

// Een wedstrijd die pas over weken gespeeld wordt, heeft geen scorebord nodig. Wat je dan wil, is ze onthouden en in je
// agenda zetten: één rij kleine knoppen.
//
// Het lijstje staat lokaal in je browser — geen account nodig. Je vindt het terug op "Wanneer spelen we?" (/zoeken), met
// één agenda-bestand voor alles wat je bewaarde.
export function ToekomstigeWedstrijd({ wedstrijd, googleUrl }: { wedstrijd: BewaardeWedstrijd; googleUrl: string }) {
  const [bewaard, setBewaard] = useState(false)

  // Pas ná het opstarten lezen: op de server bestaat localStorage niet.
  useEffect(() => {
    try {
      setBewaard(leesBewaard(localStorage.getItem(FAV_MATCHES_KEY)).some((w) => w.id === wedstrijd.id))
    } catch {
      /* privémodus of geblokkeerde opslag: dan werkt bewaren gewoon niet */
    }
  }, [wedstrijd.id])

  const wissel = () => {
    try {
      const volgend = wisselBewaard(leesBewaard(localStorage.getItem(FAV_MATCHES_KEY)), wedstrijd)
      localStorage.setItem(FAV_MATCHES_KEY, JSON.stringify(volgend))
      setBewaard(volgend.some((w) => w.id === wedstrijd.id))
    } catch {
      /* stil falen is hier beter dan een foutmelding over browseropslag */
    }
  }

  return (
    <div className="match-toekomst">
      <button type="button" onClick={wissel} aria-pressed={bewaard}>{bewaard ? <BookmarkCheck size={17} aria-hidden /> : <BookmarkPlus size={17} aria-hidden />} {bewaard ? 'Bewaard' : 'Bewaar'}</button>
      {googleUrl && <a href={googleUrl} target="_blank" rel="noopener noreferrer"><CalendarPlus size={17} aria-hidden /> Google</a>}
      <a href={`/api/match/${wedstrijd.id}/ics`}><CalendarPlus size={17} aria-hidden /> {googleUrl ? 'Andere agenda' : 'In je agenda'}</a>
    </div>
  )
}
