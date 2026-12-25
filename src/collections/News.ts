import type { Access, CollectionConfig, Where } from 'payload'

import { hasRole, isFederationLevel, userClubId } from '../lib/access'

// Nieuws schrijven gebeurt op /redactie (lib/redactie.ts): de federatie voor zichzelf, een club voor haar club.
// Hier dezelfde regel voor het beheerpaneel: een clubbeheerder raakt enkel aan het nieuws van zijn eigen club.
const canManageNews: Access = ({ req }) => {
  if (isFederationLevel(req.user)) return true
  const club = hasRole(req.user, 'club-beheerder') ? userClubId(req.user) : null
  return club != null ? { club: { equals: club } } : false
}

// Clubnieuws / wedstrijdverslagen: korte artikels die supporters publiek kunnen lezen en delen.
export const News: CollectionConfig = {
  slug: 'news',
  labels: { singular: 'Nieuws', plural: 'Nieuws' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'published', 'publishedAt', 'club'],
    group: 'Beheer',
  },
  access: {
    // Publiek: enkel gepubliceerde artikels. Een club ziet ook haar eigen concepten, de federatie alles.
    read: ({ req }): boolean | Where => {
      const beheer = canManageNews({ req } as Parameters<Access>[0])
      if (beheer === true) return true
      return beheer ? { or: [{ published: { equals: true } }, beheer as Where] } : { published: { equals: true } }
    },
    create: ({ req, data }) => isFederationLevel(req.user) || (hasRole(req.user, 'club-beheerder') && userClubId(req.user) != null && Number(data?.club) === Number(userClubId(req.user))),
    update: canManageNews,
    delete: canManageNews,
  },
  fields: [
    { name: 'title', label: 'Titel', type: 'text', required: true },
    { name: 'coverImage', label: 'Coverfoto', type: 'upload', relationTo: 'media', admin: { description: 'Grote foto bovenaan het artikel (optioneel).' } },
    { name: 'excerpt', label: 'Samenvatting', type: 'textarea', admin: { description: 'Korte intro die in de nieuwslijst verschijnt.' } },
    { name: 'body', label: 'Tekst', type: 'textarea', required: true, admin: { description: 'De volledige tekst. Lege regel = nieuwe alinea.' } },
    { name: 'club', label: 'Club', type: 'relationship', relationTo: 'clubs', admin: { description: 'Welke club dit nieuws plaatst (optioneel).' } },
    {
      name: 'publishedAt',
      label: 'Publicatiedatum',
      type: 'date',
      admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime', displayFormat: 'dd/MM/yyyy HH:mm' } },
      hooks: { beforeChange: [({ value, siblingData }) => value || ((siblingData as { published?: boolean })?.published ? new Date().toISOString() : value)] },
    },
    { name: 'published', label: 'Gepubliceerd', type: 'checkbox', defaultValue: false, admin: { position: 'sidebar', description: 'Pas zichtbaar voor supporters wanneer dit aanstaat.' } },
    {
      name: 'photosEnabled',
      label: "Bezoekersfoto's toelaten",
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: "Toont een foto-knop onder dit artikel waarmee ingelogde bezoekers een eigen foto toevoegen (bv. een actiedag).",
      },
    },
    {
      name: 'photosExpireAt',
      label: "Foto's verwijderen op",
      type: 'date',
      admin: {
        position: 'sidebar',
        condition: (data) => Boolean((data as { photosEnabled?: boolean })?.photosEnabled),
        description: "Verplicht zodra bezoekersfoto's aanstaan. Na deze datum sluit het toevoegen en worden bestaande foto's automatisch verwijderd.",
        date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
      },
    },
  ],
}
