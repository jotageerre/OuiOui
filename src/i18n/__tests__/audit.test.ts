// Ningún texto visible de src/app y src/components puede quedar sin pasar por t()
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditAll } from '../../../scripts/audit-i18n.mjs';

test('auditoría i18n: cero textos visibles sin localizar', () => {
  const found = auditAll() as { file: string; line: number; text: string }[];
  assert.deepEqual(found.map((f) => `${f.file}:${f.line} ${f.text}`), []);
});
