import { BookOpen, Euro, GraduationCap, HandHeart, HeartHandshake, House, Info, type LucideIcon, Megaphone, Sprout, Trophy } from 'lucide-react'

import type { PaginaIcoon as Naam } from '@/lib/paginas'

const ICONEN: Record<Naam, LucideIcon> = {
  info: Info,
  fluitje: Megaphone,
  trainer: GraduationCap,
  hart: HeartHandshake,
  jeugd: Sprout,
  respect: HandHeart,
  euro: Euro,
  huis: House,
  beker: Trophy,
  boek: BookOpen,
}

export function PaginaIcoon({ naam, size = 26 }: { naam: Naam; size?: number }) {
  const I = ICONEN[naam] ?? Info
  return <I size={size} aria-hidden />
}
