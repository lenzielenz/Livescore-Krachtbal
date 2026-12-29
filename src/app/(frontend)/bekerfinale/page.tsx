import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { hasFunctionGrant } from '@/lib/function-grants'
import { getPayloadClient } from '@/lib/payload-client'
import { VERANTWOORDELIJKE_OPTIONS, type Verantwoordelijke } from '@/lib/bekerfinale-checklist'
import '../wedstrijdblad.css'
import { formatDateBE } from '@/lib/datetime'

export const dynamic = 'force-dynamic'

type Taak = { taak?: string; verantwoordelijke?: string | null; gedaan?: boolean | null; opmerking?: string | null }

const verantwLabel = (v: string | null | undefined) =>
  VERANTWOORDELIJKE_OPTIONS.find((o) => o.value === v)?.label ?? 'Overig'

// Federatie/admin, of een expliciete toekenning voor 'bekerfinale' (zie lib/function-grants.ts): de
// organisatie-/takenlijst van de bekerfinale.
export default async function BekerfinalePage() {
  const me = await getAuthUser()
  const payload = await getPayloadClient()
  const granted = await hasFunctionGrant(payload, (me as { id?: number } | null)?.id, 'bekerfinale')
  if (!isFederationLevel(me) && !granted) {
    return (
      <>
        <SiteHeader active="federatie" />
        <div className="site">
          <h1 className="page-title">Bekerfinales — organisatie</h1>
          <p className="wb-intro">
            Enkel de federatie/admin kan de bekerfinale-organisatie bekijken.{' '}
            <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link>
          </p>
        </div>
      </>
    )
  }
  const finals = await payload
    .find({ collection: 'cupfinals', sort: '-datum', limit: 50, depth: 0 })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
      <h1 className="page-title">Bekerfinales — organisatie</h1>

      {finals.docs.length === 0 ? (
        <p className="wb-intro">
          Nog geen bekerfinale aangemaakt. Maak er een aan in het <Link href="/admin">beheer</Link>; de
          standaard takenlijst (OC / Federatie / SRC) wordt automatisch ingevuld.
        </p>
      ) : (
        finals.docs.map((f) => {
          const taken = (f.checklist ?? []) as Taak[]
          const klaar = taken.filter((t) => t.gedaan).length
          const groepen = VERANTWOORDELIJKE_OPTIONS.map((o) => o.value as Verantwoordelijke)
          return (
            <section key={String(f.id)} className="wb-card" style={{ marginBottom: 16 }}>
              <h2>{String(f.titel)}</h2>
              <p className="wb-sub">
                {f.datum ? formatDateBE(new Date(f.datum as string)) : 'datum n.t.b.'}
                {f.locatie ? ` · ${f.locatie}` : ''} · {klaar}/{taken.length} taken klaar
              </p>
              {groepen.map((g) => {
                const items = taken.filter((t) => (t.verantwoordelijke ?? 'OC') === g)
                if (items.length === 0) return null
                return (
                  <div key={g} style={{ marginTop: 10 }}>
                    <strong style={{ fontSize: '0.85rem' }}>{verantwLabel(g)}</strong>
                    <ul className="wb-rows" style={{ marginTop: 4 }}>
                      {items.map((t, i) => (
                        <li key={i} className="wb-row" style={{ cursor: 'default', opacity: t.gedaan ? 0.55 : 1 }}>
                          <span className="nm"><Ic>{t.gedaan ? '✅' : '⬜'}</Ic> {t.taak}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </section>
          )
        })
      )}
      </div>
    </>
  )
}
