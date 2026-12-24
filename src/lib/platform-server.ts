import { cache } from 'react'

import { isFederationLevel } from './access'
import { getAuthUser } from './auth-user'
import { getPayloadClient } from './payload-client'
import { platformBlokken } from './platform-nav'

/** De blokken van een gebruiker, met de losse functies die de federatie hem gaf. */
export async function blokkenVoor(user: { id?: unknown }) {
  let functies: string[] = []
  if (!isFederationLevel(user as never)) {
    try {
      const payload = await getPayloadClient()
      const res = await payload.find({ collection: 'function-grants', where: { user: { equals: user.id } }, depth: 0, limit: 50, overrideAccess: true })
      functies = res.docs.map((g) => String(g.functie))
    } catch {
      /* geen toekenningen gelezen: het menu toont dan gewoon de rollen */
    }
  }
  return platformBlokken(user, functies)
}

/** De ingelogde gebruiker met zijn blokken. Eén keer per paginalading, ook al vragen de layout en de pagina het allebei. */
export const mijnPlatform = cache(async () => {
  const user = await getAuthUser()
  if (!user) return { user: null, blokken: [] }
  return { user, blokken: await blokkenVoor(user) }
})
