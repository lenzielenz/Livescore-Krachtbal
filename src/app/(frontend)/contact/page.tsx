import { Building2, Mail, MapPin, Phone } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { laadOrganen } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import '../info/info.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Contact — Krachtbal Live',
  description: 'Adres, telefoon en e-mail van het secretariaat van de krachtbalfederatie.',
  alternates: { canonical: '/contact' },
}

// Het secretariaat (global 'secretariaat'). Wat de federatie niet invulde, valt terug op krachtbal.be.
export default async function ContactPage() {
  const payload = await getPayloadClient()
  const [s, organen] = await Promise.all([payload.findGlobal({ slug: 'secretariaat', depth: 0 }), laadOrganen(payload)])
  const comites = organen.filter((o) => o.publiek && o.leden.length)
  const adres = s.adres?.trim() || 'Oude Burg 23, 8000 Brugge - bezoek enkel na afspraak'
  const [plaats, extra] = adres.split(/\s+-\s+|\n/, 2)
  const mail = s.email || 'info@krachtbal.be'
  const nummers = [s.telefoon, s.telefoonAlt].map((t) => t?.trim()).filter((t): t is string => Boolean(t))
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Contact</h1>
        <div className="inf-contact">
          <a href={`mailto:${mail}`}>
            <Mail size={26} aria-hidden />
            <span>{mail}</span>
          </a>
          {nummers.map((t) => (
            <a key={t} href={`tel:${t.replace(/[^\d+]/g, '')}`}>
              <Phone size={26} aria-hidden />
              <span>{t}</span>
            </a>
          ))}
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plaats!)}`} target="_blank" rel="noopener noreferrer">
            <MapPin size={26} aria-hidden />
            <span>
              {plaats}
              {extra && <small>{extra}</small>}
            </span>
          </a>
          <Link href="/clubs">
            <Building2 size={26} aria-hidden />
            <span>
              Een club zoeken
              <small>Alle clubs met hun ploegen</small>
            </span>
          </Link>
        </div>
        {comites.length > 0 && (
          <div className="inf-comites">
            {comites.map((o) => (
              <section key={o.code}>
                <h2>{o.naam}</h2>
                <ul>
                  {o.leden.map((l) => (
                    <li key={l.n}>
                      {l.n}
                      {l.f && <small>{l.f}</small>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
