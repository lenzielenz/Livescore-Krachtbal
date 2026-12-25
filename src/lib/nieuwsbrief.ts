import { tekstNaarHtml, veiligAdres } from './tekst-html'

// De nieuwsbrief: blokken en de mail zelf. Puur: geen React, geen databank (zie nieuwsbrief-server.ts).
// Een blok zegt enkel WAT erin komt ("de uitslagen van 7 dagen"); de inhoud wordt telkens vers ingevuld tot de
// brief vertrekt. Wat verstuurd is, blijft zoals het verstuurd werd.

export type Blok =
  | { id: string; k: 'tekst'; t: string }
  | { id: string; k: 'nieuws'; nieuws: number }
  | { id: string; k: 'uitslagen'; dagen: number }
  | { id: string; k: 'wedstrijden'; dagen: number }
  | { id: string; k: 'agenda'; dagen: number }
  | { id: string; k: 'knop'; t: string; url: string }
export type BlokSoort = Blok['k']
export const BLOK_NAAM: Record<BlokSoort, string> = { tekst: 'Tekst', nieuws: 'Nieuws', uitslagen: 'Uitslagen', wedstrijden: 'Wedstrijden', agenda: 'Agenda', knop: 'Knop' }
export const MAX_BLOKKEN = 25

const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v)
const tekst = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').slice(0, max) : '')
const dagen = (v: unknown) => Math.min(90, Math.max(1, Math.round(Number(v)) || 7))

export function leesBlokken(v: unknown): Blok[] {
  const uit: Blok[] = []
  for (const x of (Array.isArray(v) ? v : []).slice(0, MAX_BLOKKEN) as (Record<string, unknown> | null)[]) {
    if (!x || !isId(x.id) || uit.some((b) => b.id === x.id)) continue
    if (x.k === 'tekst') uit.push({ id: x.id, k: 'tekst', t: tekst(x.t, 20_000) })
    else if (x.k === 'nieuws' && Number.isInteger(x.nieuws)) uit.push({ id: x.id, k: 'nieuws', nieuws: Number(x.nieuws) })
    else if (x.k === 'uitslagen' || x.k === 'wedstrijden' || x.k === 'agenda') uit.push({ id: x.id, k: x.k, dagen: dagen(x.dagen) })
    else if (x.k === 'knop') uit.push({ id: x.id, k: 'knop', t: tekst(x.t, 60), url: tekst(x.url, 500) })
  }
  return uit
}

/** Een e-mailadres in kleine letters, of null als het er geen is. */
export function leesMail(v: unknown): string | null {
  const s = String(v ?? '').trim().toLowerCase()
  return s.length <= 160 && /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[a-z]{2,}$/.test(s) ? s : null
}
/** Adressen uit een geplakte lijst: komma's, regels, "An <an@x.be>" … Dubbels tellen één keer. */
export const leesMails = (t: string): string[] => [...new Set(t.split(/[\s,;<>"']+/).map(leesMail).filter((m): m is string => m != null))]

// ── De mail ─────────────────────────────────────────────────────────────────

export type Wedstrijd = { thuis: string; uit: string; reeks: string; wanneer: string; score?: string }
export type Deel =
  | { k: 'tekst'; t: string }
  | { k: 'nieuws'; titel: string; intro: string; url: string; foto: string | null }
  | { k: 'lijst'; titel: string; rijen: Wedstrijd[]; meer: string }
  | { k: 'knop'; t: string; url: string }
export type Brief = { afzender: string; logo: string | null; kleur: string; onderwerp: string; datum: string; delen: Deel[] }

/** Plaats voor de persoonlijke uitschrijflink; pas ingevuld per ontvanger. */
export const UITLINK = '%%UITSCHRIJVEN%%'
export const WEBLINK = '%%ONLINE%%'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const F = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"

/** Leesbare tekst op een clubkleur: donker op licht, wit op donker. */
export function opKleur(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#0b1220' : '#ffffff'
}
export const isKleur = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** De opmaak die een mailprogramma nodig heeft: alles inline, tabellen in plaats van moderne lay-out. */
function tekstMail(t: string, basis: string, kleur: string): string {
  return tekstNaarHtml(t, basis)
    .replace(/<p>/g, `<p style="${F}margin:0 0 14px;font-size:16px;line-height:1.6;color:#1f2733">`)
    .replace(/<h[1-6]>/g, `<h2 style="${F}margin:20px 0 8px;font-size:19px;line-height:1.3;color:#0b1220">`)
    .replace(/<\/h[1-6]>/g, '</h2>')
    .replace(/<(ul|ol)>/g, `<$1 style="${F}margin:0 0 14px;padding-left:22px;font-size:16px;line-height:1.6;color:#1f2733">`)
    .replace(/<a /g, `<a style="color:${kleur};font-weight:600" `)
    .replace(/<table>/g, `<table cellpadding="8" cellspacing="0" style="${F}width:100%;margin:0 0 14px;border-collapse:collapse;font-size:15px;color:#1f2733">`)
    .replace(/<(td|th)( [^>]*)?>/g, `<$1 style="border-bottom:1px solid #e4e8ee;text-align:left">`)
}

const knop = (t: string, url: string, kleur: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 16px"><tr><td style="border-radius:10px;background:${kleur}"><a href="${esc(url)}" style="${F}display:inline-block;padding:13px 24px;font-size:16px;font-weight:700;color:${opKleur(kleur)};text-decoration:none">${esc(t)}</a></td></tr></table>`

export function briefHtml(b: Brief, basis: string): string {
  const kleur = isKleur(b.kleur) ? b.kleur : '#1f5fbf'
  // Een lichte clubkleur is onleesbaar als linktekst op wit.
  const link = opKleur(kleur) === '#ffffff' ? kleur : '#1f5fbf'
  const vol = (u: string) => (u.startsWith('/') ? basis + u : u)
  const deel = (d: Deel): string => {
    if (d.k === 'tekst') return d.t.trim() ? tekstMail(d.t, basis, link) : ''
    if (d.k === 'knop') return veiligAdres(d.url) && d.t.trim() ? knop(d.t, vol(veiligAdres(d.url)!), kleur) : ''
    if (d.k === 'nieuws')
      return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 18px;border:1px solid #e4e8ee;border-radius:14px;overflow:hidden">${d.foto ? `<tr><td><a href="${esc(vol(d.url))}"><img src="${esc(vol(d.foto))}" alt="" width="536" style="display:block;width:100%;height:auto;border:0"></a></td></tr>` : ''}<tr><td style="padding:16px 18px"><a href="${esc(vol(d.url))}" style="${F}font-size:19px;font-weight:700;line-height:1.3;color:#0b1220;text-decoration:none">${esc(d.titel)}</a>${d.intro ? `<p style="${F}margin:6px 0 0;font-size:15px;line-height:1.55;color:#46505f">${esc(d.intro)}</p>` : ''}<p style="${F}margin:9px 0 0;font-size:15px"><a href="${esc(vol(d.url))}" style="color:${link};font-weight:700;text-decoration:none">Lees meer</a></p></td></tr></table>`
    if (!d.rijen.length) return ''
    return `<h2 style="${F}margin:20px 0 8px;font-size:19px;color:#0b1220">${esc(d.titel)}</h2><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 10px">${d.rijen
      .map(
        (r) =>
          `<tr><td style="${F}padding:9px 8px 9px 0;border-bottom:1px solid #e4e8ee;font-size:15px;line-height:1.35;color:#1f2733"><strong>${esc(r.thuis)}</strong>${r.uit ? ` - <strong>${esc(r.uit)}</strong>` : ''}<br><span style="font-size:13px;color:#66707f">${esc([r.reeks, r.score ? r.wanneer : ''].filter(Boolean).join(' · '))}</span></td><td align="right" style="${F}padding:9px 0;border-bottom:1px solid #e4e8ee;font-size:${r.score ? 18 : 14}px;font-weight:700;color:#0b1220;white-space:nowrap">${esc(r.score ?? r.wanneer)}</td></tr>`,
      )
      .join('')}</table><p style="${F}margin:0 0 16px;font-size:14px"><a href="${esc(vol(d.meer))}" style="color:${link};font-weight:700;text-decoration:none">Alles bekijken</a></p>`
  }
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(b.onderwerp)}</title></head><body style="margin:0;background:#eef1f5"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#eef1f5"><tr><td align="center" style="padding:18px 8px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:580px;border-radius:18px;overflow:hidden;background:#ffffff"><tr><td style="padding:20px 22px;background:${kleur}"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${b.logo ? `<td style="padding-right:13px"><img src="${esc(vol(b.logo))}" alt="" width="46" height="46" style="display:block;border-radius:11px;background:#ffffff;object-fit:contain"></td>` : ''}<td style="${F}font-size:15px;line-height:1.35;color:${opKleur(kleur)}"><strong style="font-size:18px">${esc(b.afzender)}</strong><br>${esc(b.datum)}</td></tr></table></td></tr><tr><td style="padding:24px 22px 10px"><h1 style="${F}margin:0 0 16px;font-size:25px;line-height:1.25;color:#0b1220">${esc(b.onderwerp)}</h1>${b.delen.map(deel).join('')}</td></tr><tr><td style="${F}padding:16px 22px 22px;border-top:1px solid #e4e8ee;font-size:13px;line-height:1.6;color:#66707f">Je krijgt deze mail omdat je je inschreef voor de nieuwsbrief van ${esc(b.afzender)}.<br><a href="${WEBLINK}" style="color:#66707f">Bekijk online</a> · <a href="${UITLINK}" style="color:#66707f">Uitschrijven</a></td></tr></table></td></tr></table></body></html>`
}

/** Dezelfde brief als gewone tekst, voor wie geen opmaak wil (en voor de spamfilters). */
export function briefTekst(b: Brief, basis: string): string {
  const vol = (u: string) => (u.startsWith('/') ? basis + u : u)
  const delen = b.delen.map((d) => {
    if (d.k === 'tekst') return d.t.trim().replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t: string, u: string) => `${t} (${vol(u)})`)
    if (d.k === 'knop') return veiligAdres(d.url) ? `${d.t}: ${vol(d.url)}` : ''
    if (d.k === 'nieuws') return [d.titel, d.intro, vol(d.url)].filter(Boolean).join('\n')
    return d.rijen.length ? [d.titel.toUpperCase(), ...d.rijen.map((r) => `${[r.thuis, r.uit].filter(Boolean).join(' - ')}: ${[r.score, r.wanneer].filter(Boolean).join(' · ')}`)].join('\n') : ''
  })
  return [b.onderwerp, `${b.afzender} · ${b.datum}`, ...delen.filter(Boolean), `Uitschrijven: ${UITLINK}`].join('\n\n')
}

/** Staat er genoeg in om te versturen? */
export const heeftInhoud = (delen: Deel[]): boolean => delen.some((d) => (d.k === 'lijst' ? d.rijen.length > 0 : d.k === 'nieuws' || Boolean(d.t.trim())))
