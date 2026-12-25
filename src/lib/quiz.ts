// Test je kennis: eigen vragen over de spelregels (KRACHTBAL-REGLEMENT.md, bijgewerkt tot 1/7/2026).
// Het eerste antwoord is telkens het juiste; het scherm schudt ze. Kort: een vraag past op één gsm-scherm.
//
// Puur: geen React, geen databank.

export type Niveau = 'start' | 'kenner'
export type Vraag = { k: string; n: Niveau; v: string; a: [string, string, string]; w: string }

export const VRAGEN: Vraag[] = [
  { k: 'spelers', n: 'start', v: 'Met hoeveel spelers staat een ploeg op het veld?', a: ['4', '5', '6'], w: '4 veldspelers, en hoogstens 4 wissels.' },
  { k: 'doelpunt', n: 'start', v: 'Wanneer is het een doelpunt?', a: ['De bal raakt de grond in het doelgebied van de ander', 'De bal vliegt over de achterlijn van de ander', 'Je ploegmaat vangt de bal in het doelgebied'], w: 'De bal moet er zelf de grond raken.' },
  { k: 'nek', n: 'start', v: 'Je scoort met een nekworp. Hoeveel punten?', a: ['1', '2', '3'], w: 'Nekworp 1, rugworp 2.' },
  { k: 'rug', n: 'start', v: 'Je scoort met een rugworp. Hoeveel punten?', a: ['2', '1', '3'], w: 'Een rugworp telt dubbel.' },
  { k: 'worpen', n: 'start', v: 'Senioren starten op hun eigen helft. Hoeveel worpen krijgen ze?', a: ['3', '4', '5'], w: 'Vanaf U16 zijn het er 3.' },
  { k: 'worpen-u12', n: 'start', v: 'U12 start op de eigen helft. Hoeveel worpen krijgen ze?', a: ['4', '3', '5'], w: 'Tot en met U14 krijg je één worp extra.' },
  { k: 'vangen', n: 'start', v: 'Je vangt de bal van de tegenstander. En nu?', a: ['Jouw ploeg valt aan van op die plek', 'De scheidsrechter geeft een vrije worp', 'De tegenstander mag opnieuw'], w: 'Vangen is het beste wat een verdediger kan doen.' },
  { k: 'twee-keer', n: 'start', v: 'Mag dezelfde speler twee keer na elkaar werpen?', a: ['Nee', 'Ja', 'Enkel bij de laatste worp'], w: 'Dat is een fout: vrije worp voor de ander.' },
  { k: 'vijf', n: 'start', v: 'Hoeveel seconden heb je om te gooien?', a: ['5', '10', '15'], w: 'Te laat? De bal gaat naar de ander.' },
  { k: 'afstand', n: 'start', v: 'Hoe ver blijft een verdediger van de werper?', a: ['2 meter', '1 meter', '5 meter'], w: 'Dichter is hinderen, en dat is een vrije worp.' },
  { k: 'bal-heren', n: 'start', v: 'Hoe zwaar is de bal bij de mannen?', a: ['4 kg', '3 kg', '5 kg'], w: 'Vrouwen spelen met 2 kg, de jongsten met 800 gram.' },
  { k: 'helft', n: 'start', v: 'Hoelang duurt één helft bij de senioren?', a: ['25 minuten', '20 minuten', '30 minuten'], w: 'U12, U14 en U16 spelen 2 keer 20 minuten.' },
  { k: 'contact', n: 'start', v: 'Mag je een tegenstander vasthouden of duwen?', a: ['Nee, nooit', 'Ja, als hij de bal heeft', 'Enkel in je doelgebied'], w: 'Krachtbal is een sport zonder lichamelijk contact.' },
  { k: 'buiten', n: 'start', v: 'Jouw worp valt buiten de zijlijn. Wat gebeurt er?', a: ['De bal is voor de andere ploeg', 'Je mag opnieuw gooien', 'De ander krijgt een punt'], w: 'Zij gooien in, van waar de bal buiten viel.' },
  { k: 'scheids', n: 'start', v: 'Wie beslist of een doelpunt telt?', a: ['De scheidsrechter', 'De grensrechter', 'De aantekenaar'], w: 'Alleen de scheidsrechter beslist.' },
  { k: 'tegenhelft', n: 'kenner', v: 'Je vangt op de helft van de ander. Hoeveel worpen heeft je seniorenploeg?', a: ['2', '3', '1'], w: 'Op de tegenhelft krijg je er één minder.' },
  { k: 'aanloop', n: 'kenner', v: 'Mag je een aanloop nemen voor een rugworp?', a: ['Nee, dat is een vrije worp voor de ander', 'Ja, zo ver je wil', 'Ja, hoogstens 3 stappen'], w: 'Een aanloop mag enkel bij een nekworp.' },
  { k: 'kruisjes', n: 'kenner', v: 'Je ploeg gooit voor de derde keer een laatste worp rechtstreeks buiten. Gevolg?', a: ['Een vrije worp voor de ander', 'Een gewone inworp', 'Een punt voor de ander'], w: 'Daarom houdt het scorebord de kruisjes bij.' },
  { k: 'rollen', n: 'kenner', v: 'De bal valt net voor de doellijn en rolt erover. Doelpunt?', a: ['Nee', 'Ja', 'Ja, maar half'], w: 'Hij raakte eerst buiten het doelgebied de grond.' },
  { k: 'vrije', n: 'kenner', v: 'Je scoort op een vrije worp met een rugworp. Hoeveel punten?', a: ['1', '2', '3'], w: 'Een vrije worp levert altijd 1 punt op.' },
  { k: 'middellijn', n: 'kenner', v: 'Senioren, gestart op eigen helft: de 2de worp valt voor de middellijn. Wat nu?', a: ['Bal voor de ander, van op die plek', 'Gewoon verder met de 3de worp', 'Vrije worp voor de ander'], w: 'De worp voor je laatste moet de middellijn raken of voorbij zijn.' },
  { k: 'pass', n: 'kenner', v: 'Hoe mag je de bal aan een ploegmaat doorgeven?', a: ['Zijwaarts of achteruit', 'In elke richting', 'Enkel achteruit'], w: 'Vooruit doorgeven mag enkel in je eigen doelgebied.' },
  { k: 'time-out', n: 'kenner', v: 'Hoeveel time-outs heeft een ploeg per helft?', a: ['2', '1', '3'], w: 'Telkens één minuut.' },
  { k: 'eigen', n: 'kenner', v: 'Je laat de bal vallen in je eigen doelgebied. Wat gebeurt er?', a: ['Punt voor de ander', 'Je mag opnieuw opzetten', 'Vrije worp voor de ander'], w: 'De bal raakte de grond in jouw doelgebied.' },
  { k: 'minimum', n: 'kenner', v: 'Met hoeveel spelers moet je minstens zijn om te spelen?', a: ['3', '4', '2'], w: 'Met 3 mag je beginnen.' },
  { k: 'vrijeworplijn', n: 'kenner', v: 'Hoe ver ligt de vrijeworplijn van de doellijn?', a: ['4 meter', '6 meter', '2 meter'], w: 'Dichter mag je niet naar het doel gooien.' },
  { k: 'u16', n: 'kenner', v: 'Hoeveel worpen heeft U16 vanaf de eigen helft, sinds juli 2026?', a: ['3', '4', '5'], w: 'Vroeger hadden de jongens er 4.' },
  { k: 'breedte', n: 'kenner', v: 'Hoe breed is een krachtbalveld?', a: ['14 meter', '18 meter', '10 meter'], w: '14 meter breed, met 26 meter tussen de doellijnen.' },
  { k: 'time-out-wanneer', n: 'kenner', v: 'Wanneer mag je een time-out vragen?', a: ['Na een doelpunt of voor een vrije worp', 'Op elk moment', 'Enkel als jij de bal hebt'], w: 'Een spelfase wordt nooit onderbroken voor een time-out.' },
  { k: 'einde', n: 'kenner', v: 'Het eindsignaal klinkt, maar er was net een vrije worp toegekend. Mag die nog?', a: ['Ja, en hij kan nog tellen', 'Nee, het is gedaan', 'Enkel bij gelijke stand'], w: 'Hij werd binnen de speeltijd toegekend.' },
]

export const PER_RONDE = 10

/** Een ronde: willekeurige vragen van dit niveau, elk met geschudde antwoorden. `toeval` geeft 0 tot 1. */
export function ronde(n: Niveau, toeval: () => number = Math.random): { vraag: Vraag; keuzes: string[]; juist: number }[] {
  const schud = <T,>(l: readonly T[]): T[] => {
    const u = [...l]
    for (let i = u.length - 1; i > 0; i--) {
      const j = Math.floor(toeval() * (i + 1))
      ;[u[i], u[j]] = [u[j]!, u[i]!]
    }
    return u
  }
  return schud(VRAGEN.filter((q) => q.n === n))
    .slice(0, PER_RONDE)
    .map((vraag) => {
      const keuzes = schud(vraag.a)
      return { vraag, keuzes, juist: keuzes.indexOf(vraag.a[0]) }
    })
}

export const oordeel = (juist: number, van: number): string =>
  juist === van ? 'Foutloos!' : juist >= van * 0.8 ? 'Sterk!' : juist >= van * 0.5 ? 'Goed bezig' : 'Nog eens proberen?'
