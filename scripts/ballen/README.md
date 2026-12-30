# De krachtbal

Eén 3D-model (`krachtbal.js`, naar de foto van Robin), één beeld per kleur. `node scripts/ballen/render.mjs` maakt:

- `public/ballen/<kleur>.webp` (klein, dop vooraan) en `<kleur>-groot.webp` (met KRACHTBAL op de schelp), voor
  `KrachtbalIcon`;
- `src/lib/gouden-krachtbal.ts`, dezelfde bal ingebed voor de Story-affiche.

Daarna `pnpm tsx scripts/gen-icons.ts` voor de app-iconen, ook dat van de Android-apps. Chrome staat ergens anders?
Zet `CHROME=/pad/naar/chrome` ervoor.
