'use client'

import { Minus, Plus } from 'lucide-react'

import { MAX_VELDEN } from '@/lib/velden'
import { useActie } from './use-actie'
import './velden-kiezer.css'

/** Aantal velden van een club, met − en +. Meteen bewaard. */
export function VeldenKiezer({ clubId, velden, naam }: { clubId: number; velden: number; naam?: string }) {
  const [bezig, doe] = useActie('/api/clubs/velden')
  const zet = (n: number) => void doe({ clubId, velden: n })
  return (
    <span className="vk" role="group" aria-label={`Aantal velden${naam ? ` van ${naam}` : ''}`} aria-busy={bezig}>
      <button type="button" aria-label="Veld minder" disabled={bezig || velden <= 1} onClick={() => zet(velden - 1)}><Minus size={16} strokeWidth={3} aria-hidden /></button>
      <span aria-live="polite"><b>{velden}</b> {velden === 1 ? 'veld' : 'velden'}</span>
      <button type="button" aria-label="Veld meer" disabled={bezig || velden >= MAX_VELDEN} onClick={() => zet(velden + 1)}><Plus size={16} strokeWidth={3} aria-hidden /></button>
    </span>
  )
}
