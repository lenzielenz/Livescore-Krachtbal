'use client'

import { Check, Link2, UserPlus, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { MedischDocument } from '@/components/MedischDocument'
import { QrCode } from '@/components/QrCode'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { HELPT } from '@/lib/helpen'
import type { AgeCategory } from '@/lib/age-categories'
import type { NieuweSpeler } from '@/lib/intake-server'
import type { Aanvraag } from '@/lib/lid-aanvraag'
import type { MeegegevenDocument } from '@/lib/medisch-document'
import { ploegKeuze } from '@/lib/ploegen-verdelen'
import { post } from '@/lib/post'
import type { Kind } from '../leden/leden-types'
import { OuderPaneel } from '../leden/OuderPaneel'
import { type Account, NieuwLid, type Ploeg, type WordtSpeler } from './NieuwLid'
import { Weg } from './Weg'

type Rij = Aanvraag & { categorie: string }
type Open = { soort: 'lid'; account?: Account; lid?: WordtSpeler } | { soort: 'ouder'; account?: Account }

export function NieuweLeden({ clubId, open, startJaar, emailVanaf, spelers, ploegen, koos, kinderen, aanvragen }: { clubId: number; open: boolean; startJaar: number; emailVanaf: number; spelers: NieuweSpeler[]; ploegen: Ploeg[]; /** Kozen zelf jullie club, maar hebben nog geen ledenfiche. */ koos: Account[]; kinderen: Kind[]; aanvragen: Rij[] }) {
  const router = useRouter()
  const basis = useSyncExternalStore(() => () => {}, () => window.location.origin, () => '')
  const link = `${basis}/inschrijven/${clubId}`
  const [keuze, setKeuze] = useState<Record<number, string>>({})
  const [bezig, setBezig] = useState<number | null>(null)
  const [paneel, setPaneel] = useState<Open | null>(null)
  const [weiger, setWeiger] = useState<number | null>(null)
  /** Net goedgekeurd: zijn medisch document staat klaar om mee te geven. */
  const [nieuw, setNieuw] = useState<{ id: number; naam: string; voornaam: string; document: MeegegevenDocument } | null>(null)

  const deel = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Lid worden', url: link })
      else {
        await navigator.clipboard.writeText(link)
        toast('success', 'Link gekopieerd')
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast('error', 'Kopiëren lukte niet')
    }
  }
  const beslis = async (a: Rij, teamId: number | null, later = false) => {
    setBezig(a.id)
    try {
      const r = await post<{ playerId?: number; lidgeld?: boolean; zonderTarief?: boolean; document?: MeegegevenDocument | null }>('/api/club/aanvragen', { id: a.id, teamId, later })
      toast('success', teamId == null ? 'Geweigerd' : r.lidgeld ? `${a.voornaam} is lid, lidgeld staat klaar` : `${a.voornaam} is lid`)
      if (r.playerId && r.document) setNieuw({ id: r.playerId, naam: `${a.voornaam} ${a.achternaam}`, voornaam: a.voornaam, document: r.document })
      if (r.zonderTarief) toast('error', `Nog geen lidgeld: vul een tarief in voor ${a.categorie || 'deze leeftijd'}`)
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(null)
      setWeiger(null)
    }
  }

  return (
    <>
      <div className="lg">
        <button type="button" className="nl-start" onClick={() => setPaneel({ soort: 'lid' })}><UserPlus size={24} aria-hidden /> Nieuw lid</button>
        {nieuw && (
          <FedDialoog titel={`${nieuw.voornaam} is lid`} onClose={() => setNieuw(null)}>
            <div className="nl-klaar">
              <h3>Nu naar de dokter</h3>
              <MedischDocument lid={nieuw.id} naam={nieuw.naam} voornaam={nieuw.voornaam} code={nieuw.document.code} gemaild={nieuw.document.gemaild} />
              <button type="button" onClick={() => setNieuw(null)}>Klaar</button>
            </div>
          </FedDialoog>
        )}
        {aanvragen.length > 0 && <h2 className="lg-h">Online aangemeld</h2>}
        <ul className="lg-lijst">
          {aanvragen.map((a) => {
            // Wie niet speelt, hoort bij om het even welke ploeg; een speler enkel bij die van zijn leeftijd en geslacht.
            const { eerst, hoger } = a.soortLid === 'lid' ? { eerst: ploegen, hoger: [] } : ploegKeuze(ploegen, (a.categorie || null) as AgeCategory | null, a.geslacht)
            // Meer ploegen mogelijk: goedkeuren kan meteen, verdelen doe je later met iedereen samen (/club/ploegen).
            const later = a.soortLid !== 'lid' && eerst.length + hoger.length > 1
            const gekozen = keuze[a.id] ?? (eerst.length === 1 || (a.soortLid === 'lid' && eerst.length) ? String(eerst[0]!.id) : later ? 'later' : '')
            return (
              <li key={a.id} className="lg-kaart">
                <div className="lg-aanvraag">
                  <h2>{a.voornaam} {a.achternaam} <span className="lg-tag">{a.soortLid === 'lid' ? 'speelt niet' : a.categorie}</span></h2>
                  <p>{formatDateBE(a.birthDate)} · {a.geslacht.toUpperCase()} · {a.adres}</p>
                  <p><a href={`tel:${a.telefoon.replace(/[^\d+]/g, '')}`}>{a.telefoon}</a> · <a href={`mailto:${a.ouderEmail || a.email}`}>{a.ouderEmail || a.email}</a></p>
                  {a.ouderNaam && <p>Ouder: {a.ouderNaam} · <a href={`tel:${a.ouderTelefoon.replace(/[^\d+]/g, '')}`}>{a.ouderTelefoon}</a></p>}
                  {(a.helpt.length > 0 || a.opmerking) && <p><Ic>🙋</Ic> {[a.helpt.map((h) => HELPT[h]).join(', '), a.opmerking].filter(Boolean).join(' · ')}</p>}
                </div>
                {weiger === a.id ? (
                  <div className="lg-acties">
                    <button type="button" className="lg-knop nee" disabled={bezig === a.id} onClick={() => beslis(a, null)}>Weiger en wis</button>
                    <button type="button" className="lg-knop" onClick={() => setWeiger(null)}>Terug</button>
                  </div>
                ) : (
                  <div className="lg-acties">
                    <select aria-label={`Ploeg voor ${a.voornaam}`} value={gekozen} onChange={(e) => setKeuze((k) => ({ ...k, [a.id]: e.target.value }))}>
                      {later ? <option value="later">Later verdelen</option> : <option value="">Ploeg…</option>}
                      {[...eerst, ...hoger].map((p) => <option key={p.id} value={p.id}>{p.naam}</option>)}
                    </select>
                    <button type="button" className="lg-knop ja" aria-label={`${a.voornaam} goedkeuren`} disabled={!gekozen || bezig === a.id} onClick={() => (gekozen === 'later' ? beslis(a, eerst[0]!.id, true) : beslis(a, Number(gekozen)))}><Check size={20} strokeWidth={3} aria-hidden /></button>
                    <button type="button" className="lg-knop nee" aria-label={`${a.voornaam} weigeren`} disabled={bezig === a.id} onClick={() => setWeiger(a.id)}><X size={20} strokeWidth={3} aria-hidden /></button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {koos.length > 0 && (
          <>
            <h2 className="lg-h">Kozen jullie club <span>{koos.length}</span></h2>
            <ul className="nl-koos">
              {koos.map((a) => (
                <li key={a.id}>
                  <span><strong>{a.naam}</strong><small>{a.email}</small></span>
                  <button type="button" className="lg-knop" aria-label={`Maak ${a.naam} lid`} onClick={() => setPaneel({ soort: 'lid', account: a })}>Lid</button>
                  <button type="button" className="lg-knop" aria-label={`${a.naam} is een ouder`} onClick={() => setPaneel({ soort: 'ouder', account: a })}>Ouder</button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Weg spelers={spelers} ploegen={ploegen} onVul={(lid) => setPaneel({ soort: 'lid', lid })} />
        {open ? (
          <section className="lg-deel">
            {basis && <QrCode value={link} size={120} />}
            <div>
              <code>{link.replace(/^https?:\/\//, '')}</code>
              <button type="button" className="lg-knop hoofd" onClick={deel}><Link2 size={18} aria-hidden /> Deel link</button>
            </div>
          </section>
        ) : (
          <p className="lg-let">Online inschrijven staat uit. <Link href="/club/lidgeld#instellingen">Zet aan</Link></p>
        )}
      </div>
      {paneel?.soort === 'lid' && <NieuwLid ploegen={ploegen} startJaar={startJaar} emailVanaf={emailVanaf} lid={paneel.lid} account={paneel.account} onOuder={paneel.account ? undefined : () => setPaneel({ soort: 'ouder' })} onSluit={() => setPaneel(null)} />}
      {paneel?.soort === 'ouder' && <OuderPaneel ouder={null} begin={paneel.account} leden={kinderen} onSoort={(s) => s === 'lid' && setPaneel({ ...paneel, soort: 'lid' })} onSluit={() => setPaneel(null)} onBewaard={() => router.refresh()} />}
    </>
  )
}
