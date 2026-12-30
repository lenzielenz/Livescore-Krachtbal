import Link from 'next/link'
import Ic from '@/components/Ic'

// Hoe ver staat deze analyse? Zonder dit overzicht moet je zelf onthouden wat er nog moet
// gebeuren — en met een pagina van acht schermen is dat niet te doen.
//
// Wat er in de 100% telt, is bewust veranderd. Vroeger stond de ijking van de wedstrijdklok
// bij de kernstappen: op welke seconde in de video begint elke helft. Dat is nuttig om naar een
// doelpunt te springen, maar het is niet wat de analyse mééét. Wat wél telt is de veldkalibratie
// (zonder de veldlijnen weet niets waar de bal landt) en de automatische analyse zelf. De ijking
// zakt daarom naar "extra": handig, niet noodzakelijk.

export type VoortgangInput = {
  matchId: number
  /**
   * Welke weg is er gekozen?
   *  'manueel' — elke worp wordt met de hand aangetekend; de video is er om te herbekijken.
   *  'video'   — er wordt niets ingevoerd; alles komt uit de opname.
   * De stappen naar 100% verschillen daardoor: bij 'video' is "wedstrijd aantekenen" geen stap
   * die nog moet gebeuren, en zou ze eeuwig op onvoltooid blijven staan.
   */
  modus?: 'manueel' | 'video' | null
  /** Aantal aangetekende worpen (de basis: zonder worpen valt er niets te vergelijken). */
  worpen: number
  videoGekoppeld: boolean
  ijkH1: boolean
  ijkH2: boolean
  /** Heeft de wedstrijd een tweede helft gespeeld? Zo niet, dan hoeft H2 niet geijkt. */
  tweedeHelftGespeeld: boolean
  /** Aantal spelers met fysieke stats uit de videotracking (cv/fysiek.py of de serveranalyse). */
  fysiekSpelers: number
  /** Opgemeten terrein ingevuld (anders rekent alles op het reglementaire veld). */
  terreinOpgemeten: boolean
  /** Open CV-voorstellen die nog een menselijk oordeel wachten (enkel federatie ziet die). */
  openVoorstellen: number
  /** Aangeduide veldkruisingen en over hoeveel ijkbeelden ze verdeeld staan. */
  kalibratiePunten: number
  kalibratieBeelden: number
  /**
   * Hoeveel ijkbeelden er minstens vier punten hebben.
   *
   * Dít is wat telt, niet het totaal. Vier punten over vier verschillende beelden geven géén
   * homografie: die heeft vier punten in hetzelfde beeld nodig. Zonder dit onderscheid staat het
   * bord op groen terwijl er niets te meten valt.
   */
  kalibratieBruikbareBeelden?: number
  /** Wat de laatste analyse oversloeg (uit haar eigen rapport). */
  analyseOvergeslagen?: string[]
  /** Stand van de laatste serveranalyse, en met welke precisie ze draaide. */
  analyseStatus?: 'wachtrij' | 'bezig' | 'klaar' | 'mislukt' | 'afgebroken' | null
  analyseStand?: string | null
  /** Voorstellen die de analyse opleverde, en hoeveel je er al beoordeeld hebt. */
  voorstellen: number
  beoordeeld: number
}

export type Stap = { klaar: boolean; titel: string; hulp: string; anker?: string }

const KRUISPUNTEN = 14

/**
 * De stappen naar 100%, per weg.
 *
 * Apart en zuiver omdat hier de regel in zit die stil fout kan gaan: bij de video-weg mag
 * "wedstrijd aantekenen" er niet bij staan (niemand tekent daar iets aan, dus dat vinkje zou
 * nooit groen worden), en moet het beoordelen er juist wél bij.
 */
export function voortgangStappen(p: VoortgangInput): Stap[] {
  // Een analyse die draaide maar de halve keten oversloeg (geen kalibratie → geen landingen) is
  // geen afgewerkte analyse. Groen zetten zou verbergen dat het belangrijkste niet gebeurd is.
  const geanalyseerd =
    (p.analyseStatus === 'klaar' || p.voorstellen > 0) && !(p.analyseOvergeslagen?.length)
  const genoegKalibratie =
    p.kalibratieBruikbareBeelden != null ? p.kalibratieBruikbareBeelden >= 1 : p.kalibratiePunten >= 4
  const viaVideo = p.modus === 'video'

  const stappen: Stap[] = [
    // Bij de video-weg tekent niemand iets aan: dan is het aantal worpen geen stap maar een
    // uitkomst, en zou een onvoltooid vinkje enkel in de weg staan.
    ...(viaVideo
      ? []
      : [{
          klaar: p.worpen > 0,
          titel: p.worpen > 0 ? `Wedstrijd aangetekend (${p.worpen} worpen)` : 'Wedstrijd aantekenen',
          hulp: 'Elke worp op het veldschema is de basis: daaruit volgen score, zones, afstanden en alle statistieken.',
        }]),
    {
      klaar: p.videoGekoppeld,
      titel: p.videoGekoppeld ? 'Video gekoppeld' : 'Video koppelen',
      hulp: 'Upload de opname in het blok Video-analyse. Uploaden (geen YouTube-link) is nodig om te kunnen kalibreren.',
      anker: '#video',
    },
    {
      klaar: genoegKalibratie,
      titel: genoegKalibratie
        ? `Veld gekalibreerd (${p.kalibratiePunten} van de ${KRUISPUNTEN} punten${
            p.kalibratieBeelden > 1 ? ` over ${p.kalibratieBeelden} beelden` : ''
          })`
        : 'Veld kalibreren',
      hulp:
        'Wijs de lijnkruisingen aan op een beeld uit de video — minstens vier op hetzelfde beeld, want '
        + 'daarmee wordt het beeld op het veld gelegd. Zonder dat kan de analyse wél zien wannéér er '
        + 'geworpen wordt, maar niet waar de bal landt — en dus geen zones, afstanden of veldkaart.',
      anker: '#kalibratie',
    },
    {
      klaar: geanalyseerd,
      titel: geanalyseerd
        ? `Video geanalyseerd${p.analyseStand ? ` (stand ${p.analyseStand})` : ''}${
            p.voorstellen > 0 ? ` — ${p.voorstellen} voorstellen` : ''
          }`
        : p.analyseOvergeslagen?.length
          ? `Analyse opnieuw draaien — vorige keer overgeslagen: ${p.analyseOvergeslagen.join(', ')}`
          : 'Video automatisch laten analyseren',
      hulp:
        'De server kijkt de opname door en stelt worpen voor, met landingspunt en afstand. Duurt minuten tot '
        + 'uren; met de stand "ultra" laat je ze een nacht doorrekenen.',
      anker: '#serveranalyse',
    },
  ]

  if (viaVideo) {
    stappen.push({
      klaar: p.beoordeeld > 0 && p.beoordeeld >= p.voorstellen,
      titel:
        p.voorstellen > 0 && p.beoordeeld >= p.voorstellen
          ? `Voorstellen beoordeeld (${p.beoordeeld})`
          : 'Voorstellen beoordelen',
      hulp:
        'Op deze weg is jouw oordeel de laatste stap: bevestig of wijs af wat het model aandroeg. '
        + 'Pas dan staat er iets vast — en het is meteen de data waarmee het model bijgesteld wordt.',
      anker: '#video',
    })
  }

  return stappen
}

export function AnalyseVoortgang(p: VoortgangInput) {
  const viaVideo = p.modus === 'video'
  const stappen = voortgangStappen(p)
  const klaar = stappen.filter((s) => s.klaar).length
  const pct = Math.round((klaar / stappen.length) * 100)
  const volledig = klaar === stappen.length
  const teBeoordelen = Math.max(0, p.voorstellen - p.beoordeeld)

  return (
    <section className={`av${volledig ? ' av-klaar' : ''}`} aria-label="Analyse-voortgang">
      <div className="av-kop">
        <h2 className="av-titel">
          <Ic>{volledig ? '✅ Analyse volledig' : '📈 Analyse-voortgang'}</Ic>
          <span className="av-modus"><Ic>{viaVideo ? '🎥 alles uit de video' : '✍️ manueel aangetekend'}</Ic></span>
        </h2>
        <span className="av-pct">{pct}%</span>
      </div>
      <div
        className="av-balk"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${klaar} van ${stappen.length} stappen klaar`}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="av-tel">{klaar} van de {stappen.length} stappen klaar</p>

      <ol className="av-stappen">
        {stappen.map((s) => (
          <li key={s.titel} className={s.klaar ? 'ok' : 'todo'}>
            <span className="av-vink" aria-hidden><Ic>{s.klaar ? '✓' : '○'}</Ic></span>
            <span className="av-stap-body">
              <span className="av-stap-titel">{s.titel}</span>
              {!s.klaar && <span className="av-stap-hulp">{s.hulp}</span>}
            </span>
            {!s.klaar && s.anker && <a className="av-ga" href={s.anker}>ga</a>}
          </li>
        ))}
      </ol>

      {/* Loopt er nu iets, dan hoort dat bovenaan te staan — niet verstopt tussen de extra's. */}
      {(p.analyseStatus === 'bezig' || p.analyseStatus === 'wachtrij') && (
        <p className="av-bezig">
          <Ic>🤖</Ic> De automatische analyse draait nu. <a href="#serveranalyse">volg ze</a>
        </p>
      )}
      {p.analyseStatus === 'mislukt' && (
        <p className="av-mislukt">
          <Ic>❌</Ic> De laatste automatische analyse is mislukt. <a href="#serveranalyse">kijk waarom</a>
        </p>
      )}

      {/* Wat je bovenop de 100% kunt doen. */}
      <div className="av-extra">
        <span className="av-extra-kop">Extra (niet nodig voor 100%)</span>
        <ul>
          {p.voorstellen > 0 && !viaVideo && (
            <li className={teBeoordelen === 0 ? 'ok' : ''}>
              <span aria-hidden><Ic>{teBeoordelen === 0 ? '✓' : '·'}</Ic></span> Voorstellen beoordelen:{' '}
              {teBeoordelen === 0
                ? `alle ${p.voorstellen} beoordeeld — dat is meteen de trainingsdata van het model`
                : `${teBeoordelen} van de ${p.voorstellen} wachten op je oordeel`}{' '}
              <a href="#video">bekijken</a>
            </li>
          )}
          {p.openVoorstellen > 0 && p.voorstellen === 0 && (
            <li>
              <span aria-hidden>·</span> {p.openVoorstellen} CV-voorstellen wachten op je oordeel{' '}
              <a href="#video">bekijken</a>
            </li>
          )}
          <li className={p.kalibratiePunten >= KRUISPUNTEN ? 'ok' : ''}>
            <span aria-hidden><Ic>{p.kalibratiePunten >= KRUISPUNTEN ? '✓' : '·'}</Ic></span> Alle veertien
            kruisingen: {p.kalibratiePunten >= KRUISPUNTEN
              ? 'aangeduid — de meting is zo scherp als ze kan zijn'
              : `${p.kalibratiePunten} gezet; hoe meer punten, hoe nauwkeuriger de meters`}{' '}
            <a href="#kalibratie">aanvullen</a>
          </li>
          <li className={p.ijkH1 ? 'ok' : ''}>
            <span aria-hidden><Ic>{p.ijkH1 ? '✓' : '·'}</Ic></span> Aftrap geijkt:{' '}
            {p.ijkH1
              ? p.tweedeHelftGespeeld && !p.ijkH2
                ? '1e helft — ijk ook de 2e om daar naar doelpunten te springen'
                : 'elk doelpunt springt naar het juiste beeld'
              : 'nog niet — nodig om vanuit de lijst naar een doelpunt te springen, niet om te meten'}{' '}
            <a href="#video">zetten</a>
          </li>
          <li className={p.terreinOpgemeten ? 'ok' : ''}>
            <span aria-hidden><Ic>{p.terreinOpgemeten ? '✓' : '·'}</Ic></span> Terreinmaten:{' '}
            {p.terreinOpgemeten
              ? 'opgemeten ingevuld — alle meters kloppen met dit veld'
              : 'nu reglementair (14 × 26 m)'}{' '}
            <a href="#terreinmaten">aanpassen</a>
          </li>
          <li className={p.fysiekSpelers > 0 ? 'ok' : ''}>
            <span aria-hidden><Ic>{p.fysiekSpelers > 0 ? '✓' : '·'}</Ic></span> Fysieke stats:{' '}
            {p.fysiekSpelers > 0
              ? `${p.fysiekSpelers} spelers met loopafstand, sprintjes en topsnelheid`
              : 'nog geen — vink "ook spelers volgen" aan bij de automatische analyse'}
          </li>
        </ul>
      </div>

      <details className="av-handleiding">
        <summary><Ic>📖</Ic> Hoe werkt een analyse? — stap voor stap</summary>
        <ol className="av-uitleg">
          <li><b>Film de wedstrijd.</b> Liefst van één vaste plek, hoog op de middellijn.</li>
          <li><b>Kies je weg.</b> Zelf elke worp aantikken, of de video laten doorrekenen.</li>
          {!viaVideo && (
            <li><b>Teken de wedstrijd aan.</b> Tik elke worp aan op het veld. Alles wordt vanzelf bewaard.</li>
          )}
          <li><b>Upload de video</b> bij Video-analyse. Een YouTube-link volstaat niet.</li>
          <li>
            <b>Kalibreer het veld.</b> Wijs de kruisingen van de lijnen aan. Zie je ze niet allemaal, neem dan een tweede beeld.</li>
          <li><b>Laat de video analyseren.</b> Snel is klaar in minuten, ultra duurt uren. De pagina mag dicht.</li>
          <li><b>Beoordeel de voorstellen.</b> Bevestig of wijs af.</li>
          <li><b>Wijkt het veld af?</b> Vul de echte maten in bij Terreinmaten.</li>
        </ol>
        <p className="av-uitleg-slot"><Link href="/analyse">Alle analyses</Link></p>
      </details>
    </section>
  )
}
