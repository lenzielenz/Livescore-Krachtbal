'use client'

import Ic from '@/components/Ic'

export function SheetActions({ matchId }: { matchId: number }) {
  return (
    <div className="sheet-actions no-print">
      <button onClick={() => window.print()}><Ic>🖨</Ic> Afdrukken / PDF</button>
      <a href={`/api/match/${matchId}/export`} download>
        <Ic>⬇</Ic> JSON-export
      </a>
    </div>
  )
}
