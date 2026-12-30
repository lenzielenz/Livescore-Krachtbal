import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { userClubId } from '@/lib/access'
import { magInClub } from '@/lib/club-rechten'
import { getAuthUser } from '@/lib/auth-user'
import { formatDateBE, formatDateTimeBE } from '@/lib/datetime'
import { inschrijvingVanClub, laatsteRonde, rondeOpen } from '@/lib/inschrijving'
import { getPayloadClient } from '@/lib/payload-client'
import { REEKS_OPTIONS } from '@/lib/reeksen'
import { InschrijvingFormulier } from './InschrijvingFormulier'
import './inschrijving.css'

export const dynamic = 'force-dynamic'

// Ploegen inschrijven voor het nieuwe seizoen, met de voorkeuren van de club (lib/inschrijving.ts).
export default async function InschrijvingPage() {
  const me = await getAuthUser()
  const clubId = userClubId(me)
  if (!(magInClub(me, 'bestuur') && clubId != null)) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site site-breed">
          <h1 className="page-title">Inschrijving ploegen</h1>
          <p className="empty">
            Enkel de staf van een club schrijft ploegen in. {!me && <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link>}
          </p>
        </div>
      </>
    )
  }
  const payload = await getPayloadClient()
  const ronde = await laatsteRonde(payload)
  if (!ronde) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site site-breed">
          <h1 className="page-title">Inschrijving ploegen</h1>
          <p className="empty">Nog niet open. Je krijgt een melding.</p>
        </div>
      </>
    )
  }
  const ins = await inschrijvingVanClub(payload, ronde.id, Number(clubId))
  const open = rondeOpen(ronde) && ins.status !== 'verwerkt'
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title"><Ic>📝</Ic> Inschrijving {ronde.seizoen}</h1>
        <p className="acc-page-intro">
          {open ? (
            <>
              Kan tot <strong>{formatDateTimeBE(ronde.deadline)}</strong>
            </>
          ) : ins.status === 'verwerkt' ? (
            <>Verwerkt door de federatie.</>
          ) : (
            <>Gesloten sinds {formatDateTimeBE(ronde.deadline)}</>
          )}{' '}
          Speelweekends van {formatDateBE(ronde.eersteWeekend)} tot {formatDateBE(ronde.laatsteWeekend)}.
        </p>
        {ronde.toelichting && <p className="ins-toelichting">{ronde.toelichting}</p>}
        <InschrijvingFormulier
          ronde={ronde.id}
          status={ins.status}
          ingediendOp={ins.ingediendOp}
          open={open}
          reeksen={REEKS_OPTIONS.filter((r) => !['recreatief', 'beker', 'andere'].includes(r.value)).map((r) => ({ value: r.value, label: r.label }))}
          begin={{ ploegen: ins.ploegen, aantalVelden: ins.aantalVelden, onbeschikbaar: ins.onbeschikbaar, wensen: ins.wensen }}
          eersteWeekend={ronde.eersteWeekend}
          laatsteWeekend={ronde.laatsteWeekend}
        />
      </div>
    </>
  )
}
