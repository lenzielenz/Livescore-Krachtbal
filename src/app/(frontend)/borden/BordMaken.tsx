'use client'

import { useRouter } from 'next/navigation'

import type { BordSoort } from '@/lib/bord'
import { NieuwBord } from '../hub/Dashboard'

export function BordMaken({ soorten }: { soorten: BordSoort[] }) {
  const router = useRouter()
  return <NieuwBord soorten={soorten} onBord={(id) => router.push(`/borden/${id}`)} />
}
