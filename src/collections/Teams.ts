import type { CollectionConfig } from 'payload'

import { CATEGORY_OPTIONS } from '../lib/categories'
import { REEKS_OPTIONS, reeksNaam } from '../lib/reeksen'
import { isFederationLevel } from '../lib/access'
import { ZONDER_PLOEG } from '../lib/indeling'
import { analyseEntityFields } from '../lib/analyse-fields'

export const Teams: CollectionConfig = {
  slug: 'teams',
  labels: {
    singular: 'Ploeg',
    plural: 'Ploegen',
  },
  admin: {
    // Toon naam + reeks als titel (ook in keuzelijsten), zodat gelijknamige ploegen van dezelfde
    // club uit elkaar te houden zijn (bv. "KBC St. Michiels — 1ste Nationale Heren").
    useAsTitle: 'displayTitle',
    defaultColumns: ['name', 'reeks', 'club', 'category'],
    group: 'Beheer',
  },
  access: {
    read: () => true,
    create: ({ req }) => isFederationLevel(req.user),
    update: ({ req }) => isFederationLevel(req.user),
    delete: ({ req }) => isFederationLevel(req.user),
  },
  hooks: {
    // Bereken de weergavetitel "naam — reeks" en SLA HEM OP. Dit moet een opgeslagen waarde zijn
    // (geen afterRead-berekening): bij het laden van relatie-keuzelijsten haalt Payload enkel het
    // useAsTitle-veld op, niet name/reeks — dus een afterRead die op die velden steunt gaf overal
    // "Ploeg". Door de titel bij elke wijziging te bewaren, tonen de keuzelijsten de echte naam.
    beforeChange: [
      ({ data }) => {
        const name = typeof data?.name === 'string' && data.name.trim() ? data.name.trim() : 'Ploeg'
        const r = typeof data?.reeks === 'string' && data.reeks ? reeksNaam(data.reeks as Parameters<typeof reeksNaam>[0]) : ''
        data.displayTitle = r ? `${name} — ${r}` : name
        return data
      },
    ],
    // Verwijder de spelers van deze ploeg eerst (anders blokkeert de NOT NULL-FK op players.team).
    beforeDelete: [
      async ({ req, id }) => {
        // Een uitleenovereenkomst (RCVK item 45) is een ondertekend document: de ploeg kan niet weg zolang
        // er een naar haar verwijst (anders botst de databank op de NOT NULL-sleutel, zonder uitleg).
        const uitl = await req.payload.count({ collection: 'uitleningen', where: { naarPloeg: { equals: id } }, overrideAccess: true }).catch(() => ({ totalDocs: 0 }))
        if (uitl.totalDocs > 0) {
          throw new Error(`Deze ploeg staat in ${uitl.totalDocs} uitleenovereenkomst(en) van jeugdspelers. Die blijven bewaard; de ploeg kan daarom niet verwijderd worden.`)
        }
        await req.payload.delete({ collection: 'chats', where: { or: [{ sleutel: { equals: `ploeg:${id}` } }, { ploegA: { equals: id } }, { ploegB: { equals: id } }] }, overrideAccess: true, req })
        // Wie in de poule zit of vlinder is, hoort bij de club en niet bij deze ploeg: die hangt aan een andere.
        const club = (await req.payload.findByID({ collection: 'teams', id, depth: 0, disableErrors: true, overrideAccess: true }))?.club
        const ander = club ? (await req.payload.find({ collection: 'teams', where: { and: [{ club: { equals: typeof club === 'object' ? club.id : club } }, { id: { not_equals: id } }] }, sort: 'id', depth: 0, limit: 1, overrideAccess: true })).docs[0] : null
        if (ander) await req.payload.update({ collection: 'players', where: { and: [{ team: { equals: id } }, ZONDER_PLOEG] }, data: { team: ander.id }, overrideAccess: true })
        await req.payload.delete({ collection: 'players', where: { team: { equals: id } }, overrideAccess: true })
        const uren = await req.payload.find({ collection: 'training-uren', where: { team: { equals: id } }, depth: 0, limit: 500, pagination: false, overrideAccess: true })
        if (uren.docs.length) {
          await req.payload.delete({ collection: 'training-komt', where: { uren: { in: uren.docs.map((u) => u.id) } }, overrideAccess: true })
          await req.payload.delete({ collection: 'training-uren', where: { team: { equals: id } }, overrideAccess: true })
        }
      },
    ],
  },
  fields: [
    {
      // Weergavetitel "naam — reeks". Een echte (niet-virtuele) opgeslagen kolom: Payload laat een
      // virtueel veld niet als useAsTitle toe, én keuzelijsten lezen enkel deze kolom. De waarde
      // wordt bij elke wijziging berekend en bewaard (zie beforeChange hierboven), zodat
      // gelijknamige ploegen overal — ook in relatie-keuzelijsten — op reeks te onderscheiden zijn.
      name: 'displayTitle',
      type: 'text',
      admin: { hidden: true, readOnly: true },
    },
    {
      name: 'club',
      label: 'Club',
      type: 'relationship',
      relationTo: 'clubs',
      required: true,
    },
    {
      name: 'category',
      label: 'Categorie',
      type: 'select',
      options: CATEGORY_OPTIONS,
      required: true,
    },
    {
      name: 'reeks',
      label: 'Reeks / niveau',
      type: 'select',
      options: [...REEKS_OPTIONS],
      admin: {
        description: 'Competitiereeks (KVKBF) waarin deze ploeg speelt.',
      },
    },
    {
      name: 'thuisUur',
      label: 'Vast thuisuur (HH:MM)',
      type: 'text',
      admin: {
        description: 'Vast aanvangsuur wanneer deze ploeg thuis speelt in deze reeks (bv. 11:30).',
        placeholder: '11:30',
      },
    },
    {
      // Kalender (lib/kalender-planner.ts): op welke weekenddag deze ploeg thuis speelt.
      name: 'thuisdag',
      label: 'Thuisdag',
      type: 'select',
      options: [
        { label: 'Zaterdag', value: 'za' },
        { label: 'Zondag', value: 'zo' },
      ],
    },
    {
      // Kalender: een ploeg van dezelfde club in een andere reeks (bv. de dames bij de heren) die
      // hetzelfde weekend tegen dezelfde club op hetzelfde terrein wil spelen. Gezet bij het
      // verwerken van de inschrijving (lib/inschrijving.ts).
      name: 'koppelMet',
      label: 'Gekoppeld aan',
      type: 'relationship',
      relationTo: 'teams',
      admin: { description: 'Zelfde club, andere reeks: speelt zo veel mogelijk hetzelfde weekend tegen dezelfde club, op hetzelfde terrein.' },
    },
    {
      name: 'name',
      label: 'Ploegnaam',
      type: 'text',
      required: true,
      admin: {
        description: 'Bv. "KV Roeselare U14". Het logo komt van de club.',
      },
    },
    {
      // Tactisch profiel "hoe spelen wij als ploeg": door de coach ingegeven via het
      // ploegrapport (/analyse/ploeg). Wordt naast de gemeten worpdata gelegd om gerichte
      // strategie-aanbevelingen te maken. Eén JSON-veld (shape: src/lib/speelstijl.ts).
      name: 'speelstijl',
      label: 'Speelstijl (tactisch profiel)',
      type: 'json',
      admin: {
        description: 'Ingegeven via het ploegrapport. Voedt de strategie-aanbevelingen.',
      },
    },
    {
      // Onthouden "vaste opstelling": de favoriete spelers van deze ploeg (komma-gescheiden
      // speler-ids). Wordt bij een volgende wedstrijd automatisch voorgesteld; de coach kan
      // nog steeds aanpassen. Beheerd via de opstelling-pagina.
      name: 'vasteOpstellingIds',
      label: 'Vaste opstelling (favoriete spelers)',
      type: 'text',
      admin: { hidden: true, description: 'Komma-gescheiden speler-ids. Beheerd via /opstelling.' },
    },
    // Waar de ploeg eerder dit seizoen speelde en hoe ze daar heette (lib/ploeg-reeksen.ts).
    { name: 'vroeger', type: 'text', admin: { hidden: true } },
    {
      // Verouderd: het logo hoort nu bij de Club. Verborgen gehouden (niet verwijderd) zodat
      // bestaande databases geen kolom-migratie/rename-prompt nodig hebben.
      name: 'logo',
      type: 'upload',
      relationTo: 'media',
      admin: { hidden: true },
    },
    ...analyseEntityFields,
  ],
}
