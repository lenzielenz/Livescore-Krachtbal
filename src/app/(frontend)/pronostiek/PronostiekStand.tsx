'use client'

import { ChevronDown, Hash, ListOrdered, LoaderPinwheel, Search } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'

import { Avatar } from '@/components/Avatar'
import { rankLeaderboard, type LeaderRow, type RankedRow } from '@/lib/prediction-score'
import '../rangschikking/stand.css'
import './pronostiek.css'

const kaal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const gemiddeld = (r: LeaderRow) => (r.predictions ? (r.points / r.predictions).toLocaleString('nl-BE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–')

/** Zoveel rijen staan er meteen; bij een grotere stand volgen daaronder jij en je buren. */
const TOP = 10

/** De stand van de pronostiek, in dezelfde vorm als het klassement (rangschikking/Stand.tsx). Een tik op een naam klapt
 *  haar cijfers open. */
export function PronostiekStand({
  rijen,
  ik,
  fotos = {},
  draaiers = [],
}: {
  rijen: LeaderRow[]
  ik: number | null
  fotos?: Readonly<Record<number, string | null>>
  /** Wie deze week aan het bonusrad mag. */
  draaiers?: readonly number[]
}) {
  const [beeld, setBeeld] = useState<'stand' | 'cijfers'>('stand')
  const [open, setOpen] = useState<number | null>(null)
  const [alles, setAlles] = useState(false)
  const [zoek, setZoek] = useState('')

  const stand = useMemo(() => rankLeaderboard(rijen), [rijen])
  const q = kaal(zoek.trim())
  const mij = stand.findIndex((r) => r.userId === ik)
  const groot = stand.length > TOP + 3
  const kort = groot && !alles && !q
  const boven = q ? stand.filter((r) => kaal(r.name).includes(q)) : kort ? stand.slice(0, TOP) : stand
  const rondMij = kort && mij >= TOP ? stand.slice(Math.max(TOP, mij - 1), mij + 2) : []

  const rij = (r: RankedRow) => {
    const isOpen = open === r.userId
    return (
      <div key={r.userId} className={`stnd-ploeg${r.userId === ik ? ' eigen-ploeg' : ''}${isOpen ? ' open' : ''}`} role="rowgroup">
        <div className="stnd-rij" role="row">
          <span role="cell">
            <span className={`stnd-plaats${r.rank <= 3 ? ` m${r.rank}` : ''}`}>{r.rank}</span>
          </span>
          <span className="c-logo" aria-hidden>
            <Avatar name={r.name} photoUrl={fotos[r.userId] ?? null} size={28} />
          </span>
          <span role="cell" className="c-naam">
            <button type="button" className="stnd-naam" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.userId)}>
              {r.name}
            </button>
            {draaiers.includes(r.userId) && <LoaderPinwheel size={16} className="pr-draait" role="img" aria-label="Mag deze week aan het bonusrad" />}
          </span>
          <span role="cell" className="c-cijfer">{r.exact}</span>
          <span role="cell" className="c-cijfer">{r.closest}</span>
          <span role="cell" className="c-cijfer c-gem">{gemiddeld(r)}</span>
          <span role="cell" className="c-sp">{r.predictions}</span>
          <span role="cell" className="c-ptn">{r.points}</span>
        </div>
        {isOpen && (
          <div className="stnd-meer" role="row">
            <div role="cell">
              <dl>
                <div><dt>juist</dt><dd>{r.exact}</dd></div>
                <div><dt>dichtst bij</dt><dd>{r.closest}</dd></div>
                <div><dt>voorspeld</dt><dd>{r.predictions}</dd></div>
                <div><dt>per keer</dt><dd>{gemiddeld(r)}</dd></div>
              </dl>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div className={`pr-balk${groot ? ' zoek' : ''}`}>
        <div className="stnd-seg" role="group" aria-label="Wat wil je zien?">
          <button type="button" aria-pressed={beeld === 'stand'} onClick={() => setBeeld('stand')}>
            <ListOrdered size={17} aria-hidden /> Stand
          </button>
          <button type="button" aria-pressed={beeld === 'cijfers'} onClick={() => setBeeld('cijfers')}>
            <Hash size={17} aria-hidden /> Cijfers
          </button>
        </div>
        {groot && (
          <label className="pr-zoek">
            <Search size={17} aria-hidden />
            <input type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Naam" aria-label="Zoek een naam in de stand" />
          </label>
        )}
      </div>

      {boven.length === 0 ? (
        <p className="empty">Niemand gevonden</p>
      ) : (
        <div className="stnd pr-stand" data-beeld={beeld} role="table" aria-label="Stand van de pronostiek">
          <div className="stnd-rij stnd-hoofd" role="row">
            <span role="columnheader" aria-label="Plaats" />
            <span className="c-logo" aria-hidden />
            <span role="columnheader" className="c-naam">Naam</span>
            <span role="columnheader" className="c-cijfer" title="Juiste uitslag">Juist</span>
            <span role="columnheader" className="c-cijfer" title="Het dichtst bij de uitslag">Dichtst</span>
            <span role="columnheader" className="c-cijfer c-gem" title="Punten per voorspelling">Per keer</span>
            <span role="columnheader" className="c-sp" title="Wedstrijden voorspeld">Keer</span>
            <span role="columnheader">Ptn</span>
          </div>
          {boven.map(rij)}
          {rondMij.length > 0 && (
            <Fragment>
              {rondMij[0].userId !== stand[TOP].userId && <div className="pr-gat" aria-hidden>···</div>}
              {rondMij.map(rij)}
            </Fragment>
          )}
          {kort && (
            <button type="button" className="pr-alle" onClick={() => setAlles(true)}>
              Alle {stand.length} <ChevronDown size={18} aria-hidden />
            </button>
          )}
        </div>
      )}
    </>
  )
}
