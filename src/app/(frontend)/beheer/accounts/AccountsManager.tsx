'use client'

import { ChevronRight, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { Herstellink } from '@/components/Herstellink'
import { toast } from '@/components/Toaster'
import { rollenMetClub } from '@/lib/clublid'
import { hoogsteRol, ROLFILTERS, ROLGROEPEN, rollenZin, rolRang, wisselRol } from '@/lib/account-rollen'
import type { UserRole } from '@/lib/access'
import { kaal } from '@/lib/leden-lijst'

export type Account = { id: number; naam: string; email: string; rollen: string[]; club: number | null; tornooi: boolean; dossier: number | null; doet: string }
type Keuze = { id: number; naam: string }

/** Zoveel regels tegelijk: zoeken gaat sneller dan scrollen. */
const PER_KEER = 80

export function AccountsManager({ accounts, clubs, dossiers, ik }: { accounts: Account[]; clubs: Keuze[]; dossiers: Keuze[]; ik: number }) {
  const router = useRouter()
  const [zoek, setZoek] = useState('')
  const [rol, setRol] = useState<UserRole | null>(null)
  const [club, setClub] = useState('')
  const [hoeveel, setHoeveel] = useState(PER_KEER)
  const [open, setOpen] = useState<number | null>(null)

  const clubNaam = useMemo(() => new Map(clubs.map((c) => [c.id, c.naam])), [clubs])
  const rijen = useMemo(
    () =>
      accounts
        .map((a) => ({ ...a, zin: [rollenZin(a.rollen), a.doet, a.club != null ? clubNaam.get(a.club) : ''].filter(Boolean).join(' · ') }))
        .map((a) => ({ ...a, zoek: kaal(`${a.naam} ${a.email} ${a.zin}`) }))
        .sort((a, b) => rolRang(a.rollen) - rolRang(b.rollen) || a.naam.localeCompare(b.naam, 'nl')),
    [accounts, clubNaam],
  )
  const tel = (r: UserRole) => (r === 'viewer' ? rijen.filter((a) => hoogsteRol(a.rollen) === 'viewer').length : rijen.filter((a) => a.rollen.includes(r)).length)
  const q = kaal(zoek).split(/\s+/).filter(Boolean)
  const toon = rijen.filter(
    (a) =>
      (!rol || (rol === 'viewer' ? hoogsteRol(a.rollen) === 'viewer' : a.rollen.includes(rol))) &&
      (!club || (club === 'geen' ? a.club == null : String(a.club) === club)) &&
      q.every((d) => a.zoek.includes(d)),
  )
  const huidig = accounts.find((a) => a.id === open)

  return (
    <div className="ll">
      <div className="ll-balk">
        <label className="ll-zoek">
          <Search size={18} aria-hidden />
          <input type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek naam, e-mail of club" aria-label="Zoek een account op naam, e-mail of club" />
        </label>
      </div>
      <div className="ll-filters" role="group" aria-label="Toon enkel">
        {ROLFILTERS.map((f) => ({ ...f, n: tel(f.value) }))
          .filter((f) => f.n > 0 || rol === f.value)
          .map((f) => (
            <button key={f.value} type="button" aria-pressed={rol === f.value} onClick={() => setRol(rol === f.value ? null : f.value)}>
              <b>{f.n}</b>
              <span>{f.meer}</span>
            </button>
          ))}
      </div>
      <div className="ll-functies">
        <select value={club} onChange={(e) => setClub(e.target.value)} aria-label="Club">
          <option value="">Alle clubs</option>
          <option value="geen">Zonder club</option>
          {clubs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.naam}
            </option>
          ))}
        </select>
      </div>

      {toon.length === 0 ? (
        <p className="empty">Geen accounts gevonden.</p>
      ) : (
        <ul className="ll-lijst">
          {toon.slice(0, hoeveel).map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setOpen(a.id)}>
                <span>
                  <b>{a.naam}</b>
                  <small>{a.zin}</small>
                </span>
                <ChevronRight size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {toon.length > hoeveel && (
        <button type="button" className="cl-btn ll-export" onClick={() => setHoeveel((n) => n + PER_KEER)}>
          Toon meer ({toon.length - hoeveel})
        </button>
      )}

      {huidig && <Persoon key={huidig.id} a={huidig} clubs={clubs} dossiers={dossiers} zelf={huidig.id === ik} onSluit={() => setOpen(null)} onBewaard={() => router.refresh()} />}
    </div>
  )
}

function Persoon({ a, clubs, dossiers, zelf, onSluit, onBewaard }: { a: Account; clubs: Keuze[]; dossiers: Keuze[]; zelf: boolean; onSluit: () => void; onBewaard: () => void }) {
  const [rollen, setRollen] = useState(a.rollen)
  const [club, setClub] = useState(a.club != null ? String(a.club) : '')
  const [dossier, setDossier] = useState(a.dossier != null ? String(a.dossier) : '')
  const [tornooi, setTornooi] = useState(a.tornooi)
  const [bezig, setBezig] = useState(false)

  const gelijk = rollen.length === a.rollen.length && rollen.every((r) => a.rollen.includes(r))
  const anders = !gelijk || club !== (a.club != null ? String(a.club) : '') || dossier !== (a.dossier != null ? String(a.dossier) : '') || tornooi !== a.tornooi
  // Een clubrol zonder club geeft geen enkel recht.
  const clubNodig = !club && rollen.some((r) => r === 'club-beheerder' || r === 'club-medewerker')

  const bewaar = async () => {
    if (rollen.includes('admin') && !a.rollen.includes('admin') && !window.confirm(`${a.naam} wordt admin en mag dan alles, ook rollen geven en afnemen. Doorgaan?`)) return
    setBezig(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ userId: a.id, roles: rollen, clubId: club || null, officialId: dossier || null, aantekenRechten: tornooi }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) return toast('error', d.error ?? 'Bewaren mislukt.')
      toast('success', `${a.naam}: ${rollenZin(rollen).toLowerCase()}.`)
      onBewaard()
      onSluit()
    } catch {
      toast('error', 'Geen verbinding. Probeer opnieuw.')
    } finally {
      setBezig(false)
    }
  }

  return (
    <FedDialoog titel={a.naam} onClose={onSluit} breed>
      <div className="lp">
        <p className="lp-mail">{a.email}</p>
        {ROLGROEPEN.map((g) => (
          <section key={g.titel}>
            <h3>{g.titel}</h3>
            <div className="lp-tegels" role="group" aria-label={g.titel}>
              {/* Clublid is geen knop: dat is iedereen met een club. */}
              {g.rollen.filter((r) => r.value !== 'club-lid').map((r) => (
                <button key={r.value} type="button" aria-pressed={rollen.includes(r.value)} disabled={bezig || (zelf && r.value === 'admin')} onClick={() => setRollen(wisselRol(rollen, r.value))}>
                  <b>{r.label}</b>
                  <small>{r.zin}</small>
                </button>
              ))}
              {g.titel === 'Wedstrijden' && (
                <button type="button" aria-pressed={tornooi} disabled={bezig} onClick={() => setTornooi(!tornooi)}>
                  <b>Tornooitafel</b>
                  <small>Tekent tornooien aan</small>
                </button>
              )}
            </div>
            {g.titel === 'Club' && (
              <div className="lp-velden">
                <label className={clubNodig ? 'mist' : undefined}>
                  <span>
                    Lid van
                    {clubNodig && <em>kies een club</em>}
                  </span>
                  <select value={club} disabled={bezig} onChange={(e) => {
                    setClub(e.target.value)
                    setRollen(rollenMetClub(rollen as UserRole[], Boolean(e.target.value)))
                  }}>
                    <option value="">Geen club</option>
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.naam}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {g.titel === 'Wedstrijden' && rollen.includes('scheidsrechter') && (
              <div className="lp-velden">
                <label className={!dossier ? 'mist' : undefined}>
                  <span>
                    Zijn scheidsrechtersdossier
                    {!dossier && <em>nog te kiezen</em>}
                  </span>
                  <select value={dossier} disabled={bezig} onChange={(e) => setDossier(e.target.value)}>
                    <option value="">Kies…</option>
                    {dossiers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.naam}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </section>
        ))}
        <div className="lp-meer">
          <Herstellink userId={a.id} email={a.email} chipClassName="cl-btn" label="Nieuw wachtwoord" />
        </div>
        <footer className="lp-voet">
          <button type="button" className="hoofd" disabled={bezig || !anders || clubNodig} onClick={() => void bewaar()}>
            {bezig ? 'Bezig…' : 'Bewaar'}
          </button>
        </footer>
      </div>
    </FedDialoog>
  )
}
