import { cookies } from 'next/headers'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { DemoStapKnop } from '@/components/DemoRolWissel'
import { getAuthUser } from '@/lib/auth-user'
import { draaiboek } from '@/lib/demoruimte/draaiboek'
import { demoWedstrijden } from '@/lib/demoruimte/klaarzetten'
import { DEMO_ROLLEN } from '@/lib/demoruimte/rollen'
import { lijstTesters } from '@/lib/demoruimte/testers'
import { beheerNodig, codeNodig, demoToegang, TOEGANG_COOKIE } from '@/lib/demoruimte/toegang'
import { isDemoOmgeving } from '@/lib/omgeving'
import { getPayloadClient } from '@/lib/payload-client'
import { CodeInvoer, Klaarzetten, ReferendumReset, RolKiezer } from './DemoBediening'
import { EigenAccount, TesterLijst, type ClubKeuze } from './EigenAccount'
import './demoruimte.css'

export const dynamic = 'force-dynamic'

// De demoruimte (docs/DEMORUIMTE.md): het draaiboek om alles voor te stellen. Bovenaan de knop
// die de demowereld klaarzet, dan de rollen (één tik = inloggen als), dan de hoofdstukken van de
// presentatie, elk met de schermen in de juiste volgorde.
export default async function DemoruimtePage() {
  if (!isDemoOmgeving()) {
    const url = (process.env.DEMO_URL ?? '').trim()
    return (
      <>
        <SiteHeader />
        <div className="site">
          <h1 className="page-title"><Ic>🎬</Ic> Demoruimte</h1>
          <p className="empty">
            De demoruimte draait in een aparte omgeving met een eigen demodatabank, zodat een presentatie nooit iets aan de echte gegevens raakt.
            {url ? (
              <>
                {' '}
                <a href={`${url.replace(/\/$/, '')}/demoruimte`}>Naar de demoruimte</a>
              </>
            ) : (
              ' Ze is hier nog niet ingesteld (zie docs/DEMORUIMTE.md).'
            )}
          </p>
        </div>
      </>
    )
  }
  const jar = await cookies()
  if (!demoToegang(jar.get(TOEGANG_COOKIE)?.value)) {
    return (
      <>
        <SiteHeader />
        <div className="site">
          <h1 className="page-title"><Ic>🎬</Ic> Demoruimte</h1>
          <CodeInvoer />
        </div>
      </>
    )
  }
  const payload = await getPayloadClient()
  const ids = await demoWedstrijden(payload).catch(() => ({ hoofd: null, dames: null, live: null, afgelopen: null, afgelast: null }))
  const klaar = ids.hoofd != null
  // Staat de demowereld er nog (van een vorige dag)? Dan kan je er gewoon in verder werken; enkel de
  // draaiboekstappen naar de wedstrijden van 'vandaag' vragen opnieuw klaarzetten.
  const wereld =
    klaar ||
    (await payload
      .find({ collection: 'teams', where: { name: { equals: 'Sint-Michiels Heren' } }, limit: 1, depth: 0, overrideAccess: true })
      .then((r) => r.totalDocs > 0)
      .catch(() => false))
  const beheer = beheerNodig()
  // Voor "Je eigen account": de clubs met hun ploegen, en wie er al mee test.
  const [clubDocs, ploegDocs, testers] = await Promise.all([
    payload.find({ collection: 'clubs', depth: 0, limit: 500, sort: 'name', pagination: false, overrideAccess: true }).catch(() => ({ docs: [] })),
    payload.find({ collection: 'teams', depth: 0, limit: 2000, sort: 'name', pagination: false, overrideAccess: true }).catch(() => ({ docs: [] })),
    lijstTesters(payload).catch(() => []),
  ])
  const clubs: ClubKeuze[] = clubDocs.docs.map((c) => ({
    id: Number(c.id),
    naam: String(c.name ?? ''),
    ploegen: ploegDocs.docs
      .filter((p) => Number(typeof p.club === 'object' && p.club ? p.club.id : p.club) === Number(c.id))
      .map((p) => ({ id: Number(p.id), naam: String(p.name ?? '') })),
  }))
  const me = await getAuthUser().catch(() => null)
  const huidig = DEMO_ROLLEN.find((r) => String((me as { email?: unknown } | null)?.email ?? '') === `demo-${r.sleutel}@demo.krachtbal.be`)?.sleutel ?? null
  const icoon = (rol: string) => DEMO_ROLLEN.find((r) => r.sleutel === rol)?.icoon ?? '👤'
  const label = (rol: string) => DEMO_ROLLEN.find((r) => r.sleutel === rol)?.label ?? 'Niet ingelogd'
  return (
    <>
      <SiteHeader />
      <div className="site site-breed dr">
        <header className="dr-kop">
          <div>
            <h1 className="page-title"><Ic>🎬</Ic> Demoruimte</h1>
            <p className="acc-page-intro">
              Alles wat het platform kan, in één verhaal. Klik een stap: je wisselt meteen van rol en het juiste scherm opent. Bovenaan elke pagina wissel je ook van rol of keer je terug naar dit
              draaiboek.
            </p>
          </div>
          <Klaarzetten klaar={wereld} beheer={beheer} />
        </header>

        {!wereld && <p className="dr-melding">Er staat nog geen demo klaar. Zet ze eerst klaar — liefst vlak voor de presentatie, dan staan de wedstrijden van vandaag juist.</p>}
        {wereld && !klaar && (
          <p className="dr-melding">
            {beheer
              ? 'De proefomgeving staat klaar: kies hieronder wie je bent en werk gewoon verder — alles wat je doet, blijft bewaard. De stappen van het draaiboek naar de wedstrijden van "vandaag" werken pas als de beheerder de wereld opnieuw klaarzet.'
              : 'De demo is van een andere dag: je kan er gewoon in verder werken. Voor een presentatie zet je ze best opnieuw klaar, dan staan de wedstrijden van vandaag juist.'}
          </p>
        )}

        <section className="dr-blok">
          <h2>Wie ben je?</h2>
          <RolKiezer huidig={huidig} rollen={DEMO_ROLLEN.map((r) => ({ sleutel: r.sleutel, label: r.label, naam: r.naam, icoon: r.icoon, start: r.start }))} />
        </section>

        <section className="dr-blok" id="eigen-account">
          <h2>Je eigen account</h2>
          <p className="acc-page-intro">
            Test je langer of samen met anderen? Maak je eigen account voor je eigen club en rol. Niemand anders werkt dan in jouw naam, en je account blijft bestaan, ook als de demo opnieuw
            klaargezet wordt. Al een account? <a href="/inloggen">Inloggen</a> met je loginnaam.
          </p>
          <EigenAccount clubs={clubs} />
          <h3 className="dr-eigen-kop">Wie test er mee ({testers.length})</h3>
          <TesterLijst testers={testers} beheer={beheer} />
        </section>

        <ol className="dr-hoofdstukken">
          {draaiboek(ids).map((h, i) => (
            <li key={h.sleutel} className="dr-hoofdstuk">
              <div className="dr-h-kop">
                <span className="dr-nr">{i + 1}</span>
                <h2>
                  <Ic>{h.icoon}</Ic> {h.titel}
                </h2>
              </div>
              <p className="dr-verhaal">{h.verhaal}</p>
              <div className="dr-stappen">
                {h.stappen.map((s) => (
                  <DemoStapKnop key={s.tekst} rol={s.rol} href={klaar ? s.href : null} icoon={icoon(s.rol)} tekst={`${s.tekst} · als ${label(s.rol)}`} />
                ))}
              </div>
              {h.sleutel === 'referendum' && wereld && <ReferendumReset beheer={beheer} />}
            </li>
          ))}
        </ol>
        {codeNodig() ? null : <p className="dr-voet">Tip: zet DEMO_TOEGANGSCODE op de demo-omgeving, dan vraagt deze pagina eerst een code.</p>}
      </div>
    </>
  )
}
