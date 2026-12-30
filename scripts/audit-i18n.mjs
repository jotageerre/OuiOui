// Auditoría de textos visibles sin localizar en src/app y src/components.
//   node scripts/audit-i18n.mjs        (npm run audit:i18n)
//
// Usa el AST de TypeScript: texto JSX, props visibles (title, label, placeholder, message,
// subtitle, hint, accessibilityLabel, accessibilityHint…) y argumentos de Alert.alert().
// No revisa: logs, IDs, slugs, estilos ni nombres internos.
// Permitido sin traducir: nombres propios y contenido francés intencionado (es lo que se aprende).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DIRS = ['src/app', 'src/components'];
const VISIBLE_PROPS = new Set([
  'title', 'label', 'placeholder', 'message', 'subtitle', 'hint', 'accessibilityLabel', 'accessibilityHint',
  'continueLabel', 'description', 'emptyTitle', 'emptyMessage', 'text',
]);
// Textos que no se traducen a propósito: marca, nombres de las secciones en francés y fórmulas francesas de la mascota
const ALLOW = new Set([
  'OuiOui', 'Écrire', 'Parler', 'Conversation', 'Grammaire', 'Bonjour', 'XP', 'IPA', 'A2', 'B1', 'B2', '—', '·', '…',
  'Oui', 'Super !', "C'est noté !", 'Parfait !', 'Bien joué !', 'Presque…', 'Résumé', 'Petit conseil',
]);

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' ? [] : files(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

const looksVisible = (s) => {
  const v = s.replace(/\s+/g, ' ').trim();
  if (!v || ALLOW.has(v)) return false;
  if (!/\p{L}{2,}/u.test(v)) return false; // símbolos, números, emojis
  if (/^[a-z][a-zA-Z0-9_-]*$/.test(v) && v.length < 30) return false; // identificadores internos (p. ej. «primary», «in_progress»)
  if (/^[A-Z][A-Z0-9_]*_[A-Z0-9_]+$/.test(v)) return false; // constantes (TRANSLATION_FR_ES)
  if (/^[\w-]+:[\w-]+$/.test(v) || /^\/[\w/[\]-]*$/.test(v)) return false; // claves y rutas
  return true;
};

export function auditFile(path) {
  const src = readFileSync(path, 'utf8');
  const sf = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const report = (node, text) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    out.push({ file: relative(root, path).replace(/\\/g, '/'), line: line + 1, text: text.replace(/\s+/g, ' ').trim() });
  };
  // Literales dentro de una expresión JSX visible (ternarios, concatenaciones…), salvo claves de t()
  const scanExpression = (expr) => {
    const walk = (n) => {
      // El JSX anidado lo revisa visit(); aquí no se baja (evita duplicados y props no visibles)
      if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) return;
      if (ts.isCallExpression(n)) {
        const callee = n.expression.getText(sf);
        if (callee === 't' || callee.endsWith('.t') || callee === 'translate') return; // claves de traducción
        // Argumentos de llamadas (router.push, startsWith, formatDate…): no son texto visible
        ts.forEachChild(n.expression, walk);
        return;
      }
      if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(n.operatorToken.kind)) return;
      if (ts.isElementAccessExpression(n)) return; // mapa['clave']
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && looksVisible(n.text) && !/^[\w-]+(\.[\w-]+)+$/.test(n.text)) {
        report(n, n.text);
      }
      if (ts.isTemplateExpression(n)) {
        const lit = n.head.text + ' ' + n.templateSpans.map((s) => s.literal.text).join(' ');
        if (looksVisible(lit)) report(n, n.getText(sf));
        n.templateSpans.forEach((s) => walk(s.expression));
        return;
      }
      ts.forEachChild(n, walk);
    };
    walk(expr);
  };
  const visit = (node) => {
    if (ts.isJsxText(node) && looksVisible(node.text)) report(node, node.text);
    if (ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      scanExpression(node.expression);
    }
    if (ts.isJsxAttribute(node) && VISIBLE_PROPS.has(node.name.getText(sf)) && node.initializer) {
      const init = node.initializer;
      if (ts.isStringLiteral(init) && looksVisible(init.text)) report(init, init.text);
      if (ts.isJsxExpression(init) && init.expression) scanExpression(init.expression);
    }
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'Alert.alert') {
      for (const arg of node.arguments.slice(0, 2)) {
        if ((ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) && looksVisible(arg.text)) report(arg, arg.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

export function auditAll() {
  return DIRS.flatMap((d) => files(join(root, d))).flatMap(auditFile);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const found = auditAll();
  for (const f of found) console.log(`${f.file}:${f.line}  ${f.text}`);
  console.log(found.length ? `\n${found.length} textos visibles sin localizar` : 'OK: ningún texto visible sin localizar');
  process.exit(found.length ? 1 : 0);
}
