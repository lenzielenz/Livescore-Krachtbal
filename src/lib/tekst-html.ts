import { Marked } from 'marked'

// Een tekst die iemand van de federatie of een club schreef (infopagina, verslag, nieuwsbrief) naar HTML.
// Lichte markdown: ## kop, - lijst, | tabel |, **vet**, [link](adres). Nooit rauwe HTML van de schrijver:
// die komt als gewone tekst op het scherm. Een link gaat enkel naar https, mail, telefoon of een eigen pagina.

const ontsnap = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Een adres waar een link naartoe mag, of null. */
export function veiligAdres(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (/^\/(?!\/)[^\s\\]*$/.test(s) || /^#[\w-]*$/.test(s)) return s
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(s) || /^tel:\+?[\d /.-]+$/i.test(s)) return s
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

/** `basis` maakt van een eigen pad een volledig adres (nodig in een mail). */
export function tekstNaarHtml(tekst: string, basis = ''): string {
  const m = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      html: ({ text }) => ontsnap(text),
      image: ({ text }) => ontsnap(text),
      link({ href, tokens }) {
        const binnen = this.parser.parseInline(tokens)
        const naar = veiligAdres(href)
        if (!naar) return binnen
        const buiten = /^https?:/.test(naar)
        return `<a href="${ontsnap(naar.startsWith('/') ? basis + naar : naar)}"${buiten ? ' target="_blank" rel="noopener noreferrer"' : ''}>${binnen}</a>`
      },
    },
  })
  return m.parse(tekst, { async: false })
}
