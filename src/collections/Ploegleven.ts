import type { CollectionConfig } from 'payload'

import { hasRole } from '../lib/access'

// Wat een ploeg onderling regelt: trainingsuren en wie er komt, vervoer, taken, feedback en materiaal.
// Alles loopt via eigen routes, die nagaan of je bij deze speler of ploeg hoort (lib/training-komt.ts,
// lib/samen.ts, lib/feedback.ts, lib/materiaal.ts). Rechtstreeks via de API kan enkel een admin lezen.
const access = {
  read: ({ req }: { req: { user: unknown } }) => hasRole(req.user, 'admin'),
  create: () => false,
  update: () => false,
  delete: () => false,
}
const admin = { group: 'Clubs', hidden: true }

/** Een vast trainingsuur per week (weekdag), of één losse training (datum). */
export const TrainingUren: CollectionConfig = {
  slug: 'training-uren',
  labels: { singular: 'Trainingsuur', plural: 'Trainingsuren' },
  admin,
  access,
  fields: [
    { name: 'team', type: 'relationship', relationTo: 'teams', index: true },
    { name: 'weekdag', type: 'number' }, // 0 = zondag … 6 = zaterdag; leeg bij een losse training
    { name: 'datum', type: 'text' },
    { name: 'uur', type: 'text', required: true },
    { name: 'plaats', type: 'text' },
    { name: 'afgelast', type: 'json' }, // datums die niet doorgaan
  ],
}

export const TrainingKomt: CollectionConfig = {
  slug: 'training-komt',
  labels: { singular: 'Aanwezigheid training', plural: 'Aanwezigheden training' },
  admin,
  access,
  fields: [
    { name: 'uren', type: 'relationship', relationTo: 'training-uren', required: true, index: true },
    { name: 'player', type: 'relationship', relationTo: 'players', required: true, index: true },
    { name: 'datum', type: 'text', required: true, index: true },
    { name: 'antwoord', type: 'select', required: true, options: ['ja', 'nee'] },
    { name: 'sleutel', type: 'text', required: true, unique: true, index: true }, // uren|datum|speler
  ],
}

/** Iemand rijdt met de auto naar een uitwedstrijd en heeft plaats. */
export const MatchRitten: CollectionConfig = {
  slug: 'match-ritten',
  labels: { singular: 'Rit', plural: 'Ritten' },
  admin,
  access,
  fields: [
    { name: 'match', type: 'relationship', relationTo: 'matches', required: true, index: true },
    { name: 'team', type: 'relationship', relationTo: 'teams', index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', index: true },
    { name: 'plaatsen', type: 'number', required: true },
    { name: 'vertrek', type: 'text' },
    { name: 'spelers', type: 'json' }, // wie meerijdt; enkel gewijzigd onder het slot van de wedstrijd
  ],
}

export const MatchTaken: CollectionConfig = {
  slug: 'match-taken',
  labels: { singular: 'Taak', plural: 'Taken' },
  admin,
  access,
  fields: [
    { name: 'match', type: 'relationship', relationTo: 'matches', required: true, index: true },
    { name: 'team', type: 'relationship', relationTo: 'teams', index: true },
    { name: 'wat', type: 'text', required: true },
    { name: 'aantal', type: 'number', required: true },
    { name: 'wie', type: 'json' }, // accounts die de taak nemen; enkel gewijzigd onder het slot
  ],
}

/** Een woordje van de coach. Enkel voor de speler, zijn ouders en wie de ploeg leidt. */
export const SpelerFeedback: CollectionConfig = {
  slug: 'speler-feedback',
  labels: { singular: 'Feedback', plural: 'Feedback' },
  admin,
  access,
  fields: [
    { name: 'player', type: 'relationship', relationTo: 'players', required: true, index: true },
    { name: 'door', type: 'relationship', relationTo: 'users', index: true },
    { name: 'naam', type: 'text' },
    { name: 'soort', type: 'select', required: true, options: ['top', 'werkpunt'] },
    { name: 'tekst', type: 'text', required: true },
  ],
}

export const ClubMateriaal: CollectionConfig = {
  slug: 'club-materiaal',
  labels: { singular: 'Materiaal', plural: 'Materiaal' },
  admin,
  access,
  fields: [
    { name: 'club', type: 'relationship', relationTo: 'clubs', index: true },
    { name: 'naam', type: 'text', required: true },
    { name: 'aantal', type: 'number', required: true },
    { name: 'uit', type: 'json' }, // [{ playerId, naam, aantal, sinds }]
  ],
}
