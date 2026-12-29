import type { MetadataRoute } from 'next'

import { isFederatieOmgeving } from '@/lib/omgeving'
import { GEWEERDE_ROBOTS } from '@/lib/robots-weren'

// Per aanvraag bepaald: dezelfde build draait live, als testomgeving en als demoruimte.
export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  if (isFederatieOmgeving()) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: [
      { userAgent: [...GEWEERDE_ROBOTS], disallow: '/' },
      { userAgent: '*', allow: '/', disallow: '/admin' },
    ],
  }
}
