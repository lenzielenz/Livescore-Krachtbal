import type { Beschikbaarheid, PlanScheidsrechter, PlanWedstrijd, SrProfiel } from '@/lib/scheidsrechter-planning'
import type { SpeelWeekend } from '@/lib/sr-beschikbaarheid'

export type SrWedstrijd = PlanWedstrijd & { uur: string; thuis: string; uit: string; reeks: string; reeksNaam: string; terrein: string; baan: string; veld: number; dubbel: boolean; akkoord: boolean }
export type SrPersoon = PlanScheidsrechter & { profiel: SrProfiel; clubNaam: string | null; heeftLogin: boolean }
export type SrClub = { id: number; naam: string; plaats: string; lat: number | null; lng: number | null; velden: number }

export type SrData = {
  wedstrijden: SrWedstrijd[]
  personen: SrPersoon[]
  clubs: SrClub[]
  weekends: SpeelWeekend[]
  antwoorden: Beschikbaarheid
  opmerkingen: Record<string, string | undefined>
}
