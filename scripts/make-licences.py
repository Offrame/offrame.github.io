"""Puts together the licences of the fonts that travel with the app, which ask to go along with them.

    python3 scripts/make-licences.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).parent.parent
OFL = 'This Font Software is licensed under the SIL Open Font License'
mOfl, mApache, sOfl, sApache = {}, {}, '', ''
for sName in sorted(json.loads((ROOT / 'package.json').read_text())['dependencies']):
    if not sName.startswith('@fontsource'):
        continue
    sText = (ROOT / 'node_modules' / sName / 'LICENSE').read_text().strip()
    sTitle = sName.split('/')[1].replace('-', ' ').title()
    sHead, sMark, sBody = sText.partition(OFL)
    if sMark:
        mOfl[sTitle] = ' '.join(sHead.split())
        sOfl = sMark + sBody
    else:
        mApache[sTitle] = ''
        sApache = sText
aLines = ['FUENTES DE OFFRAME', '', 'Con la licencia SIL Open Font License 1.1, que está debajo:', '']
aLines += [f'{sTitle}. {sWho}' for sTitle, sWho in mOfl.items()]
aLines += ['', f'Con la licencia Apache 2.0, que está al final: {", ".join(mApache)}.', '', '-' * 40, '', sOfl, '', '-' * 40, '', sApache, '']
aLines += ['-' * 40, '', 'LECTOR DE FOTOS HEIC', '', 'En los navegadores que no abren las fotos HEIC lo hace libheif, con libde265, de Dirk Farin y struktur AG, en la versión de libheif-js sin cambios.', 'Su código está en https://github.com/strukturag/libheif y en https://github.com/catdad-experiments/libheif-js', 'Licencia GNU LGPL 3.0:', '', (ROOT / 'node_modules/libheif-js/LICENSE').read_text().strip(), '']
(ROOT / 'public/fuentes.txt').write_text('\n'.join(aLines))
print(len(mOfl) + len(mApache), 'fonts')
