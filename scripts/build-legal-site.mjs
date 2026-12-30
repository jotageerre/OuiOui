// Páginas web PÚBLICAS mínimas para Google Play (URL de privacidad y de eliminación de cuenta), generadas del MISMO
// contenido que la app (src/i18n/content/legal.ts + account-deletion.ts + src/config/legal.ts): no hay copias a mano.
//   npm run build:legal-site            → escribe legal-site/ (HTML estático, sin recursos externos)
//   npm run build:legal-site -- --check → falla si legal-site/ no coincide con lo que genera el código actual
// Desplegar la carpeta legal-site/ tal cual en cualquier hosting estático (GitHub Pages, Netlify, Cloudflare Pages…)
// y poner las URLs resultantes en src/config/legal.ts → publicUrls.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL } from '../src/i18n/content/legal.ts';
import { ACCOUNT_DELETION } from '../src/i18n/content/account-deletion.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'legal-site');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page({ lang, title, body, alt }) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
:root { --bg: #F4F7FC; --fg: #13204A; --muted: #56627F; --card: #FFFFFF; --accent: #1D5BD8; --warn-bg: #FFF4D6; --warn: #8A5A00; }
@media (prefers-color-scheme: dark) { :root { --bg: #0E1630; --fg: #E8EDF8; --muted: #A9B4CF; --card: #16213F; --accent: #8DB0FF; --warn-bg: #3A2E10; --warn: #F5C86A; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 1.6rem; line-height: 1.25; margin: 0 0 4px; }
h2 { font-size: 1.1rem; margin: 28px 0 8px; }
p, li { margin: 6px 0; }
.meta { color: var(--muted); font-size: .9rem; margin-bottom: 20px; }
.card { background: var(--card); border-radius: 16px; padding: 16px 20px; margin: 12px 0; }
.draft { background: var(--warn-bg); color: var(--warn); border-radius: 12px; padding: 12px 16px; margin: 16px 0; }
a { color: var(--accent); }
nav { font-size: .9rem; margin-bottom: 16px; }
</style>
</head>
<body><main>
<nav>${alt}</nav>
${body}
</main></body>
</html>
`;
}

function legalPage(lang, kind) {
  const doc = LEGAL[lang === 'es' ? 'es-ES' : 'en'];
  const sections = kind === 'privacy' ? doc.privacy : doc.terms;
  const title = kind === 'privacy' ? doc.privacyTitle : doc.termsTitle;
  const other = lang === 'es' ? 'en' : 'es';
  const alt = `<a href="${kind}-${other}.html">${other === 'en' ? 'English' : 'Español'}</a> · <a href="index.html">OuiOui</a>`;
  const body = [
    `<h1>OuiOui · ${esc(title)}</h1>`,
    `<p class="meta">${esc(doc.version)}</p>`,
    doc.draftTitle ? `<div class="draft"><strong>${esc(doc.draftTitle)}</strong><br>${esc(doc.draftNotice)}</div>` : '',
    ...sections.map((s) => `<section class="card"><h2>${esc(s.title)}</h2>${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`),
  ].join('\n');
  return page({ lang, title: `OuiOui · ${title}`, body, alt });
}

function deletionPage(lang) {
  const d = ACCOUNT_DELETION[lang];
  const other = lang === 'es' ? 'en' : 'es';
  const alt = `<a href="delete-account-${other}.html">${other === 'en' ? 'English' : 'Español'}</a> · <a href="index.html">OuiOui</a>`;
  const body = [
    `<h1>${esc(d.title)}</h1>`,
    `<p>${esc(d.intro)}</p>`,
    ...d.sections.map((s) => `<section class="card"><h2>${esc(s.title)}</h2><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>`),
  ].join('\n');
  return page({ lang, title: d.title, body, alt });
}

const index = page({
  lang: 'es',
  title: 'OuiOui',
  alt: '',
  body: `<h1>OuiOui</h1><p class="meta">Aprende francés A2–B2 · Learn French A2–B2</p>
<section class="card"><h2>Español</h2><ul>
<li><a href="privacy-es.html">Política de privacidad</a></li><li><a href="terms-es.html">Términos de uso</a></li>
<li><a href="delete-account-es.html">Eliminar tu cuenta y tus datos</a></li></ul></section>
<section class="card"><h2>English</h2><ul>
<li><a href="privacy-en.html">Privacy policy</a></li><li><a href="terms-en.html">Terms of use</a></li>
<li><a href="delete-account-en.html">Delete your account and data</a></li></ul></section>`,
});

export function buildLegalSite() {
  return {
    'index.html': index,
    'privacy-es.html': legalPage('es', 'privacy'), 'privacy-en.html': legalPage('en', 'privacy'),
    'terms-es.html': legalPage('es', 'terms'), 'terms-en.html': legalPage('en', 'terms'),
    'delete-account-es.html': deletionPage('es'), 'delete-account-en.html': deletionPage('en'),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = buildLegalSite();
  if (process.argv.includes('--check')) {
    const stale = Object.entries(files).filter(([name, html]) => !existsSync(join(OUT, name)) || readFileSync(join(OUT, name), 'utf8') !== html);
    if (stale.length) {
      console.error(`legal-site/ desactualizado: ${stale.map(([n]) => n).join(', ')} → npm run build:legal-site`);
      process.exit(1);
    }
    console.log('legal-site/ al día con los textos de la app');
  } else {
    mkdirSync(OUT, { recursive: true });
    for (const [name, html] of Object.entries(files)) writeFileSync(join(OUT, name), html, 'utf8');
    console.log(`legal-site/: ${Object.keys(files).length} páginas generadas`);
  }
}
