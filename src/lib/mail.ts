// Een gewone e-mail versturen via Resend (zelfde dienst als het wedstrijdblad, lib/submit/mail.ts).
// Zonder RESEND_API_KEY gebeurt er niets en meldt de functie dat: de aanroeper valt dan terug op een
// link die iemand zelf doorgeeft. Nooit de inhoud loggen — een uitnodiging bevat een geheime link.

export type MailUitkomst = { verstuurd: boolean; reden?: string }

export async function stuurMail(opts: { aan: string; onderwerp: string; html: string; bijlagen?: { naam: string; data: Buffer }[] }): Promise<MailUitkomst> {
  const apiKey = process.env.RESEND_API_KEY
  const van = process.env.PLATFORM_MAIL_FROM || process.env.MATCHSHEET_MAIL_FROM || 'noreply@krachtbal.be'
  if (!apiKey) return { verstuurd: false, reden: 'geen-mailconfiguratie' }
  if (!opts.aan.includes('@')) return { verstuurd: false, reden: 'geen-adres' }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: van,
        to: [opts.aan],
        subject: opts.onderwerp,
        html: opts.html,
        ...(opts.bijlagen?.length ? { attachments: opts.bijlagen.map((b) => ({ filename: b.naam, content: b.data.toString('base64') })) } : {}),
      }),
    })
    return res.ok ? { verstuurd: true } : { verstuurd: false, reden: `http-${res.status}` }
  } catch {
    return { verstuurd: false, reden: 'netwerk' }
  }
}

export type PartijMail = { aan: string; onderwerp: string; html: string; tekst: string; /** Enkel voor een nieuwsbrief: uitschrijven met één tik. */ uitschrijven?: string }
/** `ids`: het nummer van elke mail bij Resend, in dezelfde volgorde (leeg als de partij al eens aanvaard was). */
export type PartijUitkomst = { ok: true; ids: string[] } | { ok: false; reden: 'geen-mailconfiguratie' | 'limiet' | 'ongeldig' | 'fout' }

export const mailKlaar = (): boolean => Boolean(process.env.RESEND_API_KEY)

/**
 * Tot 100 mails in één keer (nieuwsbrief, referendum). Elk adres krijgt zijn eigen mail en ziet de andere niet. `sleutel`
 * maakt een herhaling veilig: vraagt een onderbroken verzending hetzelfde nog eens, dan verstuurt Resend niets dubbel.
 */
export async function stuurPartij(van: string, antwoordAan: string | null, mails: PartijMail[], sleutel: string): Promise<PartijUitkomst> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return { ok: false, reden: 'geen-mailconfiguratie' }
  const ingesteld = process.env.PLATFORM_MAIL_FROM || process.env.MATCHSHEET_MAIL_FROM || 'noreply@krachtbal.be'
  const adres = /<([^>]+)>/.exec(ingesteld)?.[1] ?? ingesteld
  const from = `${van.replace(/["<>\r\n\\,;:@]/g, ' ').replace(/ +/g, ' ').trim()} <${adres}>`
  try {
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': sleutel },
      body: JSON.stringify(
        mails.map((m) => ({
          from,
          to: [m.aan],
          ...(antwoordAan ? { reply_to: antwoordAan } : {}),
          subject: m.onderwerp,
          html: m.html,
          text: m.tekst,
          // Uitschrijven met één tik in het mailprogramma zelf (RFC 8058).
          ...(m.uitschrijven ? { headers: { 'List-Unsubscribe': `<${m.uitschrijven}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
        })),
      ),
      signal: AbortSignal.timeout(30_000),
    })
    if (res.ok) {
      const d = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null
      return { ok: true, ids: (d?.data ?? []).map((x) => String(x?.id ?? '')) }
    }
    // 409 met deze naam: deze partij was al eens aanvaard. Dan is ze verstuurd.
    if (res.status === 409 && (await res.text()).includes('invalid_idempotent_request')) return { ok: true, ids: [] }
    return { ok: false, reden: res.status === 429 ? 'limiet' : res.status === 422 || res.status === 400 ? 'ongeldig' : 'fout' }
  } catch {
    return { ok: false, reden: 'fout' }
  }
}

/**
 * Hoe ver staan deze mails? Per nummer de laatste gebeurtenis bij Resend (`delivered`, `bounced` …). Leest de jongste
 * verzonden mails, honderd per vraag. Kan het niet (geen sleutel, of een sleutel die enkel mag versturen): een lege lijst.
 */
export async function mailStanden(ids: ReadonlySet<string>): Promise<Map<string, string>> {
  const uit = new Map<string, string>()
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey || !ids.size) return uit
  let na = ''
  for (let blad = 0; blad < 5 && uit.size < ids.size; blad++) {
    try {
      const res = await fetch(`https://api.resend.com/emails?limit=100${na ? `&after=${encodeURIComponent(na)}` : ''}`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(5_000) })
      if (!res.ok) break
      const d = (await res.json()) as { has_more?: boolean; data?: { id: string; last_event?: string | null }[] }
      for (const m of d.data ?? []) if (ids.has(m.id) && m.last_event) uit.set(m.id, m.last_event)
      na = d.data?.at(-1)?.id ?? ''
      if (!d.has_more || !na) break
    } catch {
      break
    }
  }
  return uit
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** De uitnodiging voor een nieuw lid: link om zelf een wachtwoord te kiezen. */
export function uitnodigingHtml(naam: string, club: string, link: string): string {
  return `<p>Dag ${esc(naam)},</p>
<p>Je registratie bij ${esc(club)} is goedgekeurd door de federatie. Je hebt nu een eigen login op krachtbal.live:
je ziet er je wedstrijden, je medische keuring en je kan je medische kaart aanvragen.</p>
<p><a href="${esc(link)}">Kies hier je wachtwoord</a> (de link is 7 dagen geldig).</p>
<p>Sportieve groeten,<br>KVKBF</p>`
}

/** De uitnodiging voor een ouder: login met het dossier van het kind. */
export function ouderUitnodigingHtml(kind: string, club: string, link: string): string {
  return `<p>Dag,</p>
<p>${esc(club)} gaf je e-mailadres op als ouder van ${esc(kind)}. Je hebt nu een login op krachtbal.live:
je ziet er het spelersdossier van ${esc(kind)}, je voert de medische keuring in en je vraagt de medische kaart aan.</p>
<p><a href="${esc(link)}">Kies hier je wachtwoord</a> (de link is 7 dagen geldig).</p>
<p>Sportieve groeten,<br>KVKBF</p>`
}

/** Het medisch document bij een nieuwe inschrijving; de PDF zit erbij. */
export function medischDocumentHtml(naam: string, club: string): string {
  return `<p>Dag,</p>
<p>${esc(naam)} is ingeschreven bij ${esc(club)}. In de bijlage zit het medisch attest, met de QR-code van ${esc(naam)}.</p>
<ol>
<li>Druk het af.</li>
<li>Laat het invullen door de dokter.</li>
<li>Scan de QR-code met je gsm en neem een foto van het blad.</li>
</ol>
<p>Zodra het in orde is, mag ${esc(naam)} spelen.</p>
<p>Sportieve groeten,<br>${esc(club)}</p>`
}

/** De stembrief van het referendum: één persoonlijke link. */
export function stembriefHtml(d: { naam: string; prijs: string; link: string; tot: string }): string {
  return `<p>Dag ${esc(d.naam)},</p>
<p>Kies de ${esc(d.prijs)}. Je geeft punten aan vijf spelers van andere clubs.</p>
<p><a href="${esc(d.link)}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#1d4ed8;color:#ffffff;font-weight:bold;text-decoration:none">Stem nu</a></p>
<p>Stemmen kan tot en met ${esc(d.tot)}. Eén keer: ingediend is definitief.</p>
<p>Deze link is enkel voor jou. Stuur hem niet door.</p>
<p>Sportieve groeten,<br>KVKBF</p>`
}
export const stembriefTekst = (d: { naam: string; prijs: string; link: string; tot: string }): string =>
  `Dag ${d.naam},\n\nKies de ${d.prijs}. Je geeft punten aan vijf spelers van andere clubs.\n\nStem hier: ${d.link}\n\nStemmen kan tot en met ${d.tot}. Eén keer: ingediend is definitief.\nDeze link is enkel voor jou. Stuur hem niet door.\n\nSportieve groeten,\nKVKBF`

/** Bevestigen dat iemand de nieuwsbrief zelf vroeg. */
export function bevestigHtml(lijst: string, link: string): string {
  return `<p>Dag,</p>
<p>Iemand schreef dit adres in voor de nieuwsbrief van ${esc(lijst)}.</p>
<p><a href="${esc(link)}">Ja, ik wil de nieuwsbrief</a></p>
<p>Was jij het niet? Dan hoef je niets te doen. Je krijgt geen nieuwsbrief.</p>`
}
