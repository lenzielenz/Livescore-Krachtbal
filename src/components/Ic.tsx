import { Children, Fragment, type ReactNode } from 'react'

import { ICONEN } from '@/lib/iconen'

import { KrachtbalIcon } from './KrachtbalIcon'

// Tekent de tekens die we als icoon gebruiken (📋 ⚖️ ✓ …) als lijniconen in de kleur van de tekst.
// Zonder dit kiest elk toestel zijn eigen gekleurde emoji: anders op iPhone, Android en Windows, en
// nooit in onze kleuren. In de code blijft het teken gewoon staan, dus ook meldingen, mails en
// pdf's (waar geen lettertype van ons meegaat) houden een leesbaar teken.
//
// Eén uitzondering: 🏐 is bij ons geen volleybal maar de echte krachtbal (KrachtbalIcon).
//
// Niet voor wat iemand zelf typt of kiest (berichten, reacties), en niet voor kleuren met een
// betekenis: een gele kaart blijft geel, een gouden medaille goud.

const TEKENS = new RegExp(`(${Object.keys(ICONEN).join('|')})\\ufe0f?`, 'gu')

function teken(tekst: string): ReactNode {
  const stukken = tekst.split(TEKENS)
  if (stukken.length === 1) return tekst
  return stukken.map((stuk, i) =>
    stuk === '🏐' ? <KrachtbalIcon key={i} kleur="geel" className="ic-bal" /> : i % 2 ? <i key={i} className="ic" role="img" aria-label={stuk} data-i={ICONEN[stuk]} /> : stuk ? <Fragment key={i}>{stuk}</Fragment> : null,
  )
}

export default function Ic({ children }: { children?: ReactNode }) {
  return <>{Children.map(children, (kind) => (typeof kind === 'string' ? teken(kind) : kind))}</>
}
