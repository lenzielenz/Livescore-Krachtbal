'use client'

import { Camera as CameraIcoon, FileUp, Lightbulb, RotateCcw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { ClubKeuze } from '@/lib/club-keuzes'
import { ATTEST_ACCEPT, fotoKlaar } from '@/lib/foto-klaar'
import Ic from '@/components/Ic'
import { AttestCamera } from './AttestCamera'

// Het medisch attest bezorgen — met of zonder login (de algemene link /attest, de QR-link /k/<code>, Mijn profiel).
// Twee knoppen: een foto nemen (AttestCamera helpt en neemt ze zelf) of een bestand kiezen. Daarna leest de server de
// QR-codes en de vakjes (lib/medische-kaart-scan.ts) en staat er meteen hoe het zit. Loopt er iets mis, dan is de knop om
// het recht te zetten telkens de grootste.

type Status = 'goedgekeurd' | 'nakijken' | 'afgekeurd' | 'club'
type Uitkomst =
  | { ok: true; status: Status; naam: string; reden: string | null; seizoen: string | null; meldingen: string[]; club?: string; samen?: { naam: string; status: Status }[]; overgeslagen?: number }
  | { ok: false; fout: string }
  | { ok: false; nodig: 'gegevens'; blanco: boolean; club: { id: number; naam: string } | null }

type Fase = 'kiezen' | 'camera' | 'bezig' | 'geenqr' | 'code' | 'gegevens' | 'klaar'
const LEEG = { naam: '', geboortedatum: '', clubId: '', email: '' }

export function AttestBezorgen({ code, naam, clubs = [], club }: { code?: string; naam?: string; clubs?: ClubKeuze[]; /** De club van de link of van wie inlogde: staat al aan. */ club?: number }) {
  const router = useRouter()
  const [fase, setFase] = useState<Fase>('kiezen')
  const [bestand, setBestand] = useState<File | null>(null)
  const [voorbeeld, setVoorbeeld] = useState<string | null>(null)
  const [uitkomst, setUitkomst] = useState<Uitkomst | null>(null)
  /** De club die op het blanco blad zelf staat (uit de QR): dan hoeft niemand ze te kiezen. */
  const [opBlad, setOpBlad] = useState<{ id: number; naam: string } | null>(null)
  const [gegevens, setGegevens] = useState({ ...LEEG, clubId: club ? String(club) : '' })
  const [getypt, setGetypt] = useState('')
  const kiezer = useRef<HTMLInputElement>(null)
  const toestel = useRef<HTMLInputElement>(null)
  const metCamera = useRef(false)

  useEffect(() => () => void (voorbeeld && URL.revokeObjectURL(voorbeeld)), [voorbeeld])

  const versturen = useCallback(
    async (rauw: File, extra?: Record<string, string>) => {
      setFase('bezig')
      const f = await fotoKlaar(rauw)
      setBestand(f)
      setVoorbeeld((oud) => {
        if (oud) URL.revokeObjectURL(oud)
        return f.type.startsWith('image/') ? URL.createObjectURL(f) : null
      })
      const fd = new FormData()
      fd.set('bestand', f)
      if (code) fd.set('code', code)
      for (const [k, v] of Object.entries(extra ?? {})) if (v) fd.set(k, v)
      let u: Uitkomst
      try {
        const res = await fetch('/api/attest', { method: 'POST', body: fd, credentials: 'include' })
        u = (await res.json().catch(() => ({ ok: false, fout: 'Er liep iets mis. Probeer opnieuw.' }))) as Uitkomst
      } catch {
        u = { ok: false, fout: 'Geen internet. Probeer opnieuw.' }
      }
      if (!u.ok && 'nodig' in u) {
        setOpBlad(u.club)
        // Geen enkele QR gezien: meestal een mislukte foto. Enkel wie zegt dat er geen op staat, vult de naam in.
        setFase(u.blanco ? 'gegevens' : 'geenqr')
        return
      }
      setUitkomst(u)
      setFase('klaar')
      if (u.ok) router.refresh()
    },
    [code, router],
  )

  const opnieuw = () => {
    setUitkomst(null)
    setBestand(null)
    setOpBlad(null)
    setGetypt('')
    setGegevens({ ...LEEG, clubId: club ? String(club) : '' })
    setFase('kiezen')
  }
  /** Nog eens op dezelfde manier: wie een scan koos, wil geen camera. */
  const nogEens = () => (metCamera.current ? setFase('camera') : kiezer.current?.click())
  const gekozen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    metCamera.current = e.target === toestel.current
    void versturen(f)
  }

  return (
    <div className="ab">
      {/* Altijd in de pagina: ook de camera en de foutmeldingen openen ze. */}
      <input ref={kiezer} type="file" hidden accept={ATTEST_ACCEPT} onChange={gekozen} aria-label="Bestand kiezen" />
      <input ref={toestel} type="file" hidden accept="image/*" capture="environment" onChange={gekozen} aria-label="Foto nemen" />

      {fase === 'kiezen' && (
        <div className="ab-keuze">
          <button type="button" className="ab-tegel ab-tegel-hoofd" onClick={() => setFase('camera')}>
            <CameraIcoon size={34} aria-hidden />
            <strong>Neem een foto</strong>
          </button>
          <button type="button" className="ab-tegel" onClick={() => kiezer.current?.click()}>
            <FileUp size={30} aria-hidden />
            <strong>Kies een bestand</strong>
          </button>
        </div>
      )}

      {fase === 'camera' && (
        <AttestCamera
          code={code}
          naam={naam}
          onFoto={(f) => {
            metCamera.current = true
            void versturen(f)
          }}
          onStop={() => setFase('kiezen')}
          onToestel={() => {
            setFase('kiezen')
            toestel.current?.click()
          }}
        />
      )}

      {fase === 'bezig' && (
        <div className="ab-bezig" role="status">
          {/* eslint-disable-next-line @next/next/no-img-element -- een lokale blob-URL, niets te optimaliseren */}
          {voorbeeld && <img src={voorbeeld} alt="" className="ab-voorbeeld" />}
          <div className="ab-spinner" aria-hidden />
          <strong>Even lezen…</strong>
        </div>
      )}

      {fase === 'geenqr' && bestand && (
        <div className="ab-uitkomst ab-fout" role="alert">
          <Voorbeeldblad />
          <h3>We zien de QR-code niet</h3>
          <p>Het hele blad in beeld, plat, met genoeg licht.</p>
          <button type="button" className="ab-hoofd" onClick={nogEens}>
            <RotateCcw size={20} aria-hidden /> Nieuwe foto
          </button>
          <div className="ab-knoppen">
            <button type="button" className="wb-btn" onClick={() => setFase('code')}>
              Code typen
            </button>
            <button type="button" className="wb-btn" onClick={() => setFase('gegevens')}>
              Er staat geen QR-code op
            </button>
          </div>
        </div>
      )}

      {fase === 'code' && bestand && (
        <form
          className="ab-gegevens"
          onSubmit={(e) => {
            e.preventDefault()
            void versturen(bestand, { code: getypt })
          }}
        >
          <label>
            De code onder de QR
            <input required value={getypt} onChange={(e) => setGetypt(e.target.value.toUpperCase())} placeholder="K9IX-MJCK4DVD" autoComplete="off" autoCapitalize="characters" spellCheck={false} className="ab-code" />
          </label>
          <button type="submit" className="ab-hoofd">
            Verstuur
          </button>
          <button type="button" className="wb-btn" onClick={() => setFase('geenqr')}>
            Terug
          </button>
        </form>
      )}

      {fase === 'gegevens' && bestand && (
        <form
          className="ab-gegevens"
          onSubmit={(e) => {
            e.preventDefault()
            void versturen(bestand, gegevens)
          }}
        >
          <h3>Van wie is dit attest?</h3>
          <label>
            Voornaam en naam
            <input required minLength={3} value={gegevens.naam} onChange={(e) => setGegevens({ ...gegevens, naam: e.target.value })} autoComplete="off" />
          </label>
          <label>
            Geboortedatum
            <input required type="date" value={gegevens.geboortedatum} onChange={(e) => setGegevens({ ...gegevens, geboortedatum: e.target.value })} />
          </label>
          {opBlad ? (
            <p className="ab-club">
              <Ic>🛡️</Ic> {opBlad.naam}
            </p>
          ) : (
            clubs.length > 0 && (
              <label>
                Club
                <select required value={gegevens.clubId} onChange={(e) => setGegevens({ ...gegevens, clubId: e.target.value })}>
                  <option value="">Kies…</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="0">Ik weet het niet</option>
                </select>
              </label>
            )
          )}
          <label>
            <span>
              E-mail <small>om te weten of het in orde is, mag leeg blijven</small>
            </span>
            <input type="email" value={gegevens.email} onChange={(e) => setGegevens({ ...gegevens, email: e.target.value })} autoComplete="email" />
          </label>
          <button type="submit" className="ab-hoofd">
            Verstuur
          </button>
          <button type="button" className="wb-btn" onClick={opnieuw}>
            Andere foto
          </button>
        </form>
      )}

      {fase === 'klaar' && uitkomst && <Resultaat u={uitkomst} voorbeeld={voorbeeld} onOpnieuw={opnieuw} onFoto={nogEens} />}
    </div>
  )
}

/** Zo hoort de foto eruit te zien: het hele blad, met de vier hoeken en de codes. */
function Voorbeeldblad() {
  return (
    <svg className="ab-blad" viewBox="0 0 84 104" width="84" height="104" aria-hidden>
      <rect x="1.5" y="1.5" width="81" height="101" rx="6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="7 5" opacity="0.55" />
      <rect x="11" y="10" width="62" height="84" rx="2" fill="#fff" />
      {[
        [14, 13],
        [66, 13],
        [14, 87],
        [66, 87],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" fill="#111" />
      ))}
      <rect x="51" y="20" width="15" height="15" fill="#111" />
      <rect x="17" y="72" width="12" height="12" fill="#111" />
      <path d="M17 24h24M17 31h18M17 45h40M17 52h46M17 60h30M34 75h22M34 81h16" stroke="#9aa3ad" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

/** Kwam het door de foto? Dan helpt een nieuwe foto; anders moet een mens kijken. */
const doorDeFoto = (reden: string | null) => /in beeld|duidelijk gelezen|QR-code/.test(reden ?? '')

function Resultaat({ u, voorbeeld, onOpnieuw, onFoto }: { u: Uitkomst; voorbeeld: string | null; onOpnieuw: () => void; onFoto: () => void }) {
  if (!u.ok) {
    return (
      <div className="ab-uitkomst ab-fout" role="alert">
        {/* eslint-disable-next-line @next/next/no-img-element -- een lokale blob-URL */}
        {voorbeeld ? <img src={voorbeeld} alt="Je foto" className="ab-voorbeeld ab-voorbeeld-klein" /> : <Voorbeeldblad />}
        <h3>Niet gelukt</h3>
        <p>{'fout' in u ? u.fout : 'Er liep iets mis.'}</p>
        <button type="button" className="ab-hoofd" onClick={onOpnieuw}>
          <RotateCcw size={20} aria-hidden /> Opnieuw
        </button>
      </div>
    )
  }
  const goed = u.status === 'goedgekeurd'
  const beter = u.status === 'nakijken' && doorDeFoto(u.reden)
  return (
    <div className={`ab-uitkomst ${goed ? 'ab-goed' : 'ab-wacht'}`} role="status">
      <div className="ab-groot" aria-hidden>
        <Ic>✓</Ic>
      </div>
      <h3>{goed ? 'Goedgekeurd' : 'Goed ontvangen'}</h3>
      {u.samen ? (
        <ul className="ab-samen">
          {u.samen.map((s, i) => (
            <li key={i}>
              <strong>{s.naam}</strong> {s.status === 'goedgekeurd' ? 'goedgekeurd' : s.status === 'club' ? 'naar de club' : 'naar de federatie'}
            </li>
          ))}
          {(u.overgeslagen ?? 0) > 0 && <li className="ab-let">{u.overgeslagen} blad zonder QR-code: neem daar een foto van</li>}
        </ul>
      ) : (
        <p>
          <strong>{u.naam}</strong>
          {goed ? (u.seizoen ? ` · seizoen ${u.seizoen}` : '') : u.status === 'club' ? ` · naar ${u.club ?? 'de club'}` : ' · naar de federatie'}
        </p>
      )}
      {!goed && u.reden && u.status !== 'club' && <p className="ab-reden">{u.reden}</p>}
      {u.meldingen.map((m) => (
        <p key={m} className="ab-let">
          {m}
        </p>
      ))}
      {beter ? (
        <>
          <button type="button" className="ab-hoofd" onClick={onFoto}>
            <Lightbulb size={20} aria-hidden /> Neem een betere foto
          </button>
          <button type="button" className="wb-btn" onClick={onOpnieuw}>
            Laat zo
          </button>
        </>
      ) : (
        <button type="button" className="wb-btn" onClick={onOpnieuw}>
          Nog een attest
        </button>
      )}
    </div>
  )
}
