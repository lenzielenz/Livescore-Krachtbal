'use client'

import Ic from '@/components/Ic'
import { useEffect, useRef, useState } from 'react'

// Schaalt de boom zodat hij in zijn GEHEEL op het scherm past (breedte én hoogte), gecentreerd —
// voor de schermvullende weergave en een screenshot zonder iets errond. De knoppen verdwijnen
// vanzelf na een paar seconden; een tik toont ze opnieuw.
export function FitScherm({
  children,
  knoppen,
}: {
  children: React.ReactNode
  knoppen: React.ReactNode
}) {
  const vakRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const [schaal, setSchaal] = useState(1)
  const [zichtbaar, setZichtbaar] = useState(true)

  useEffect(() => {
    const meet = () => {
      const vak = vakRef.current
      const inner = innerRef.current
      if (!vak || !inner) return
      const s = Math.min(vak.clientWidth / inner.scrollWidth, vak.clientHeight / inner.scrollHeight)
      setSchaal(Math.min(s, 1.6))
    }
    meet()
    const ro = new ResizeObserver(meet)
    if (vakRef.current) ro.observe(vakRef.current)
    if (innerRef.current) ro.observe(innerRef.current)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!zichtbaar) return
    const t = setTimeout(() => setZichtbaar(false), 3500)
    return () => clearTimeout(t)
  }, [zichtbaar])

  return (
    <div className="bkb-fit" ref={vakRef} onClick={() => setZichtbaar(true)}>
      <div
        className="bkb-fit-inner"
        ref={innerRef}
        style={{ transform: `translate(-50%, -50%) scale(${schaal})` }}
      >
        {children}
      </div>
      <div className={`bkb-scherm-knoppen${zichtbaar ? '' : ' weg'}`}>{knoppen}</div>
    </div>
  )
}

export function VolledigSchermKnop() {
  return (
    <button
      type="button"
      className="bkb-knop"
      onClick={(e) => {
        e.stopPropagation()
        if (document.fullscreenElement) void document.exitFullscreen()
        else void document.documentElement.requestFullscreen?.().catch(() => {})
      }}
    >
      <Ic>⛶</Ic> Volledig scherm
    </button>
  )
}
