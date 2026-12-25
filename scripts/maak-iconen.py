#!/usr/bin/env python3
"""Maakt het icoonlettertype (src/fonts/iconen.woff2) en de opzoektabel (src/lib/iconen.ts) uit scripts/iconen.json.

Een icoon erbij? Zet het teken en de lucide-naam (https://lucide.dev/icons) in iconen.json en draai:
    npm i --prefix /tmp/lucide lucide-static && pip install fonttools brotli
    python3 scripts/maak-iconen.py /tmp/lucide/node_modules/lucide-static/font
"""
import json, os, sys
from fontTools import subset

bron = sys.argv[1]
hier = os.path.dirname(os.path.abspath(__file__))
tabel = json.load(open(os.path.join(hier, 'iconen.json'), encoding='utf-8'))
punten = json.load(open(os.path.join(bron, 'codepoints.json')))
onbekend = [n for n in tabel.values() if n not in punten]
if onbekend:
    sys.exit('Bestaat niet bij lucide: ' + ', '.join(onbekend))

gebruikt = sorted({punten[n] for n in tabel.values()})
opties = subset.Options()
opties.flavor = 'woff2'
opties.glyph_names = False
opties.layout_features = []
opties.name_IDs = [0, 1, 2, 13]
letter = subset.load_font(os.path.join(bron, 'lucide.ttf'), opties)
knip = subset.Subsetter(opties)
knip.populate(unicodes=gebruikt)
knip.subset(letter)
subset.save_font(letter, os.path.join(hier, '../src/fonts/iconen.woff2'), opties)

regels = ['// Gemaakt door scripts/maak-iconen.py uit scripts/iconen.json. Niet met de hand wijzigen.',
          '// Teken → plaats in src/fonts/iconen.woff2 (lucide, zie src/fonts/LICENTIE.txt).',
          'export const ICONEN: Record<string, string> = {']
for teken, naam in tabel.items():
    regels.append(f"  '{teken}': '\\u{punten[naam]:04x}', // {naam}")
regels.append('}')
open(os.path.join(hier, '../src/lib/iconen.ts'), 'w', encoding='utf-8').write('\n'.join(regels) + '\n')
print(len(tabel), 'tekens,', len(gebruikt), 'iconen')
