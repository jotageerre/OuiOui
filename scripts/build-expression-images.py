"""Genera, a partir de las imágenes ya REVISADAS, los ficheros de la app:
  · assets/expression/<id>.jpg           versión móvil (≤ 1000 px de ancho, JPEG progresivo)
  · src/content/expression-images.manifest.json   procedencia, autor, licencia, hash y tamaño de CADA imagen
  · src/content/expression-images.ts     registro con los require() (nada que escribir a mano)

Entradas:
  --tmp   directorio de trabajo con chosen.json (lo deja scripts/fetch-expression-images.mjs download)
  --accepted scripts/expression-images-accepted.json   ids aprobados tras la revisión visual
Solo se incluyen imágenes aprobadas Y con licencia admitida (dominio público, CC0, CC BY, CC BY-SA)."""
import argparse, hashlib, json, os, re
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--tmp', required=True)
ap.add_argument('--accepted', default='scripts/expression-images-accepted.json')
a = ap.parse_args()

OK_LICENSE = re.compile(r'^(cc0|public domain|pd[- ]|cc[- ]by(-sa)?[- ]\d)', re.I)
chosen = json.load(open(os.path.join(a.tmp, 'chosen.json'), encoding='utf8'))
accepted = json.load(open(a.accepted, encoding='utf8'))
os.makedirs('assets/expression', exist_ok=True)

manifest = []
for id_, note in accepted.items():
    c = chosen.get(id_)
    if not c:
        print('SIN datos de procedencia (se omite):', id_); continue
    if not OK_LICENSE.match(c['license']):
        print('Licencia no admitida (se omite):', id_, c['license']); continue
    im = Image.open(c['file']).convert('RGB')
    if im.width > 1000:
        im = im.resize((1000, round(im.height * 1000 / im.width)), Image.LANCZOS)
    out = f'assets/expression/{id_}.jpg'
    im.save(out, 'JPEG', quality=78, optimize=True, progressive=True)
    data = open(out, 'rb').read()
    manifest.append({
        'id': id_, 'file': out.replace('\\', '/'), 'width': im.width, 'height': im.height, 'bytes': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
        'commonsTitle': c['title'], 'source': c.get('source', 'Wikimedia Commons'), 'sourceUrl': c['pageUrl'], 'author': c['author'], 'license': c['license'], 'licenseUrl': c.get('licenseUrl'),
        'retrievedAt': '2026-11-24', 'reviewedOn': note.get('reviewedOn'), 'scene': note.get('scene'),
    })

manifest.sort(key=lambda m: m['id'])
json.dump(manifest, open('src/content/expression-images.manifest.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)

assets = [
    "// GENERADO por scripts/build-expression-images.py. NO editar a mano.",
    "// Ficheros de imagen de «Décris l'image» (solo los de la app: este módulo usa require() de Metro, no lo importes desde node).",
    "// eslint-disable-next-line @typescript-eslint/no-explicit-any",
    "export const IMAGE_ASSETS: Record<string, any> = {",
]
for m in manifest:
    assets.append(f"  '{m['id']}': require('../../{m['file']}'),")
assets.append("};")
open('src/content/expression-images.ts', 'w', encoding='utf8').write(chr(10).join(assets) + chr(10))

info_lines = [
    "// GENERADO por scripts/build-expression-images.py. NO editar a mano.",
    "// Procedencia, autor y licencia de cada imagen (atribución visible en la app: Expresión libre -> Créditos de las imágenes).",
    "// Módulo de datos puros (importable desde node y desde los tests).",
    "export interface ImageCredit { provenance: string; license: string; author: string; sourceUrl: string; licenseUrl: string | null }",
    "export const IMAGE_INFO: Record<string, ImageCredit> = {",
]
for m in manifest:
    title = m['commonsTitle'].replace('File:', '')
    info = {'provenance': f"{m['source']} · {title}", 'license': m['license'], 'author': m['author'], 'sourceUrl': m['sourceUrl'], 'licenseUrl': m.get('licenseUrl')}
    info_lines.append(f"  '{m['id']}': {json.dumps(info, ensure_ascii=False)},")
info_lines.append("};")
open('src/content/expression-images-info.ts', 'w', encoding='utf8').write(chr(10).join(info_lines) + chr(10))
print(len(manifest), 'imágenes;', round(sum(m['bytes'] for m in manifest) / 1024), 'KB en total')
