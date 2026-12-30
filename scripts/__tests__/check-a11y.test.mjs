// Test 20 · acciones solo con icono con etiqueta accesible (y campos/imágenes etiquetados) en TODA la app.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { scanDir, scanSource } from '../check-a11y.mjs';

test('el detector marca un botón-icono sin etiqueta y acepta uno con accessibilityLabel', () => {
  const bad = `<Pressable onPress={go}>\n  <MaterialCommunityIcons name="close" size={20} />\n</Pressable>`;
  const good = `<Pressable onPress={go} accessibilityLabel={t('common.close')}>\n  <MaterialCommunityIcons name="close" />\n</Pressable>`;
  const text = `<Pressable onPress={go}><Text>Hola</Text></Pressable>`;
  assert.deepEqual(scanSource('x.tsx', bad).map((x) => x.kind), ['icon-only']);
  assert.deepEqual(scanSource('x.tsx', good), []);
  assert.deepEqual(scanSource('x.tsx', text), []);
});

test('campos sin etiqueta se detectan; los tipos `TextInput` (refs) no', () => {
  assert.equal(scanSource('x.tsx', `<TextInput value={v} placeholder="Email" />`).length, 1);
  assert.equal(scanSource('x.tsx', `const r = useRef<TextInput>(null); type A = TextInput;`).length, 0);
  assert.equal(scanSource('x.tsx', `<TextInput value={v} accessibilityLabel={t('a')} />`).length, 0);
});

test('src/: ninguna acción solo con icono, campo o imagen sin etiqueta accesible', () => {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'src');
  const issues = scanDir(root);
  assert.deepEqual(issues, [], issues.map((x) => `${x.kind} ${x.at}`).join('\n'));
});
