import { KrachtbalIcon } from './KrachtbalIcon'
import './merk.css'

/** Het logo: het adres van de site, met een krachtbal als punt. */
export function Merk({ className = '' }: { className?: string }) {
  return (
    <span className={`merk ${className}`.trim()} role="img" aria-label="krachtbal.live">
      <span aria-hidden>krachtbal<KrachtbalIcon kleur="geel" size="0.5em" className="merk-bal" naam="" />live</span>
    </span>
  )
}
