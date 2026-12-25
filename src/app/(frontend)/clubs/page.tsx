import { ChevronRight, MapPin } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { TeamLogo } from '@/components/TeamLogo'
import { competitionWhere } from '@/lib/analyse-access'
import { CATEGORIES } from '@/lib/categories'
import { relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { type Reeks, reeksCategorie } from '@/lib/reeksen'
import './clubs.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Clubs — Krachtbal Live',
  description: 'Alle krachtbalclubs, met hun ploegen en waar ze spelen.',
  alternates: { canonical: '/clubs' },
}

/** Alle clubs: waar ze spelen, voor welke leeftijden, en of je er online lid kan worden. */
export default async function ClubsPage() {
  const payload = await getPayloadClient()
  const [clubs, teams, open] = await Promise.all([
    payload.find({ collection: 'clubs', where: competitionWhere(), sort: 'name', depth: 1, limit: 200, select: { name: true, plaats: true, colorPrimary: true, logo: true, logoUrl: true }, overrideAccess: true }),
    payload.find({ collection: 'teams', where: competitionWhere(), depth: 0, limit: 2000, pagination: false, select: { club: true, reeks: true }, overrideAccess: true }),
    payload.find({ collection: 'club-lidgeld', where: { open: { equals: true } }, depth: 0, limit: 200, select: { club: true }, overrideAccess: true }),
  ])
  const lidWorden = new Set(open.docs.map((d) => relId(d.club)))
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Clubs</h1>
        <ul className="cl-lijst">
          {clubs.docs.map((c) => {
            const mijn = new Set(teams.docs.filter((t) => t.reeks && relId(t.club) === Number(c.id)).map((t) => reeksCategorie(t.reeks as Reeks)))
            return (
              <li key={c.id} style={{ ['--club' as string]: c.colorPrimary || 'var(--accent)' }}>
                <Link href={`/clubs/${c.id}`}>
                  <TeamLogo name={c.name} logoUrl={(c.logo && typeof c.logo === 'object' ? c.logo.url : null) ?? (c.logoUrl || null)} side="home" size="54px" ringColor={c.colorPrimary || undefined} />
                  <span className="cl-wie">
                    <b>{c.name}</b>
                    {c.plaats?.trim() && (
                      <small>
                        <MapPin size={13} aria-hidden /> {c.plaats}
                      </small>
                    )}
                    {mijn.size > 0 && (
                      <span className="cl-leeftijd">
                        {CATEGORIES.filter((k) => mijn.has(k)).map((k) => (
                          <i key={k}>{k === 'senioren' ? 'Senioren' : k}</i>
                        ))}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={20} aria-hidden />
                </Link>
                {lidWorden.has(Number(c.id)) && (
                  <Link className="cl-lid" href={`/inschrijven/${c.id}`}>
                    Lid worden
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
        {!clubs.docs.length && <p className="empty">Nog geen clubs.</p>}
      </div>
    </>
  )
}
