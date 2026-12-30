// Comprobación estática de accesibilidad (se ejecuta en `npm test` y a mano: `node scripts/check-a11y.mjs`).
// Busca en src/**/*.tsx:
//  · Pressable/TouchableOpacity SOLO con icono (sin texto visible, sin title/label y sin accessibilityLabel);
//  · <TextInput> sin accessibilityLabel (el placeholder no lo lee bien un lector de pantalla);
//  · <Image> sin accessibilityLabel ni marcada como decorativa.
// Es aproximada (lee el JSX como texto), pero detecta el fallo típico: un botón-icono que el lector anuncia como «botón».
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export function scanSource(rel, s) {
  const out = [];
  const lineOf = (i) => s.slice(0, i).split('\n').length;
  for (const tag of ['Pressable', 'TouchableOpacity']) {
    let i = 0;
    while ((i = s.indexOf('<' + tag, i)) >= 0) {
      const after = s[i + tag.length + 1];
      if (after !== ' ' && after !== '\n' && after !== '>' && after !== '\r') { i += tag.length; continue; }
      const openEnd = s.indexOf('>', i);
      const opening = s.slice(i, openEnd + 1);
      const close = s.indexOf('</' + tag + '>', i);
      const block = opening.endsWith('/>') ? opening : s.slice(i, close > 0 ? close : openEnd);
      const labelled = /accessibilityLabel|aria-label|accessible=\{false\}/.test(block.slice(0, 800));
      const visibleText = /<Text|title=|\{children\}|<SpeakButton|label=\{/.test(block);
      if (!labelled && !visibleText) out.push({ kind: 'icon-only', at: `${rel}:${lineOf(i)}` });
      i = openEnd + 1;
    }
  }
  // <TextInput como JSX (no `type TextInput` ni useRef<TextInput>)
  const inputRe = /<TextInput(?=[\s>])(?!>\()/g;
  let m;
  while ((m = inputRe.exec(s))) {
    const end = s.indexOf('/>', m.index);
    if (!/accessibilityLabel|aria-label/.test(s.slice(m.index, end))) out.push({ kind: 'input', at: `${rel}:${lineOf(m.index)}` });
  }
  const imgRe = /<Image[\s>]/g;
  while ((m = imgRe.exec(s))) {
    const end = s.indexOf('/>', m.index);
    const t = s.slice(m.index, end);
    if (!/accessibilityLabel|accessible=\{false\}|accessibilityElementsHidden|importantForAccessibility/.test(t)) out.push({ kind: 'image', at: `${rel}:${lineOf(m.index)}` });
  }
  return out;
}

export function scanDir(root) {
  const files = [];
  (function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) { if (f !== '__tests__' && f !== '__ui__') walk(p); } else if (p.endsWith('.tsx')) files.push(p);
    }
  })(root);
  return files.flatMap((f) => scanSource(relative(root, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src');
  const issues = scanDir(root);
  for (const x of issues) console.log(`${x.kind.padEnd(9)} ${x.at}`);
  console.log(issues.length ? `\n${issues.length} problemas de accesibilidad` : 'Accesibilidad: sin botones-icono, campos ni imágenes sin etiqueta');
  process.exit(issues.length ? 1 : 0);
}
