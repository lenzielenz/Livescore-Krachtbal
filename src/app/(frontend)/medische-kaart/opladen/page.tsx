import { redirect } from 'next/navigation'

import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'

export const dynamic = 'force-dynamic'

// De vroegere pagina om een stapel op te laden. De federatie doet dat nu op /beheer/attesten, de club op /club/attesten;
// oude links en bladwijzers komen daar uit.
export default async function KaartenOpladenPagina() {
  const me = await getAuthUser()
  redirect(!me ? '/inloggen?next=/medische-kaart/opladen' : isFederationLevel(me) ? '/beheer/attesten' : '/club/attesten')
}
