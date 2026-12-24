'use client'

import { useEffect, useState } from 'react'

import { kijkmodusCookieAan, zetKijkmodus } from '@/lib/sessie-client'
import './site-header.css'

/** Staat "bekijk als supporter" aan? Pas na het mounten gelezen: op de server is die cookie er niet. */
export function useKijkmodus(): boolean {
  const [aan, setAan] = useState(false)
  useEffect(() => {
    setAan(kijkmodusCookieAan())
  }, [])
  return aan
}

// Vaste balk onderaan zolang een beheerder de site als supporter bekijkt. In kijkmodus zijn alle
// beheer-ingangen verborgen, dus de weg terug moet altijd zichtbaar zijn: op de gewone site én in het
// platform. Altijd BUITEN een header met backdrop-filter, anders klinkt hij daaraan vast.
export function KijkmodusBalk() {
  if (!useKijkmodus()) return null
  return (
    <div className="sh-kijkmodus" role="status">
      <span className="sh-kijkmodus-txt">👁 Je bekijkt de site als supporter — zo ziet een vers lid ze.</span>
      <button type="button" className="sh-kijkmodus-btn" onClick={() => zetKijkmodus(false)}>
        Terug naar beheer
      </button>
    </div>
  )
}
