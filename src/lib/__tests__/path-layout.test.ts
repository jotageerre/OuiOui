// Tests de la maquetación de la ruta: npm test
/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPathRows, findNodeRow, ROW_HEIGHT, rowOffsets, zigzagOffset } from '../path-layout.ts';
import type { LevelPath, NodeStatus, PathNode } from '../types.ts';

const node = (id: number, status: NodeStatus): PathNode => ({
  id,
  kind: 'vocabulary',
  title: `Nodo ${id}`,
  description: null,
  position: id,
  grammar_topic_id: null,
  status,
  mastery: 0,
});

const path: LevelPath = {
  level: 'A2',
  next_node_id: 3,
  completed: 2,
  total: 4,
  sections: [
    {
      id: 1,
      title: 'S1',
      description: null,
      position: 1,
      units: [
        { id: 10, title: 'U1', description: null, position: 1, nodes: [node(1, 'perfect'), node(2, 'completed'), node(3, 'available')] },
        { id: 11, title: 'U2', description: null, position: 2, nodes: [] },
      ],
    },
    {
      id: 2,
      title: 'S2',
      description: null,
      position: 2,
      units: [{ id: 12, title: 'U3', description: null, position: 1, nodes: [node(4, 'locked')] }],
    },
  ],
};

test('aplana secciones, unidades, nodos y unidades sin contenido en orden', () => {
  const rows = buildPathRows(path);
  assert.deepEqual(
    rows.map((r) => r.type),
    ['section', 'unit', 'node', 'node', 'node', 'soon', 'section', 'unit', 'node'],
  );
});

test('numera las unidades de forma continua dentro del nivel', () => {
  const units = buildPathRows(path).filter((r) => r.type === 'unit' || r.type === 'soon');
  assert.deepEqual(units.map((u) => u.number), [1, 2, 3]);
});

test('cuenta los nodos completados por unidad', () => {
  const unit = buildPathRows(path).find((r) => r.type === 'unit');
  assert.ok(unit && unit.type === 'unit');
  assert.equal(unit.done, 2);
  assert.equal(unit.total, 3);
});

test('marca solo el siguiente nodo recomendado', () => {
  const rows = buildPathRows(path);
  const next = rows.filter((r) => r.type === 'node' && r.isNext);
  assert.equal(next.length, 1);
  assert.equal(findNodeRow(rows, 3), rows.indexOf(next[0]));
  assert.equal(findNodeRow(rows, 999), -1);
  assert.equal(findNodeRow(rows, null), -1);
});

test('el zigzag continúa entre unidades y se mantiene en [-1, 1]', () => {
  const offsets = buildPathRows(path).flatMap((r) => (r.type === 'node' ? [r.offset] : []));
  assert.deepEqual(offsets, [0, 0.5, 0.85, 0.5]);
  for (let i = -20; i < 50; i++) assert.ok(Math.abs(zigzagOffset(i)) <= 1);
});

test('rowOffsets acumula las alturas fijas', () => {
  const rows = buildPathRows(path);
  const offsets = rowOffsets(rows);
  assert.equal(offsets[0], 0);
  assert.equal(offsets[1], ROW_HEIGHT.section);
  assert.equal(offsets[2], ROW_HEIGHT.section + ROW_HEIGHT.unit);
});

test('títulos largos (FR / ES / EN): segunda línea solo cuando hace falta', async () => {
  const { rowHeight, EXTRA_LINE, needsTwoLines } = await import('../path-layout.ts');
  const node = (title: string) => ({ type: 'node' as const, key: 'n', node: { title } as never, offset: 0, isNext: false });
  assert.equal(rowHeight(node('Le passé')), ROW_HEIGHT.node, 'corto: altura base');
  assert.equal(rowHeight(node('Exprimer une hypothèse au passé')), ROW_HEIGHT.node + EXTRA_LINE.nodeTitle, 'francés largo');
  assert.equal(rowHeight(node('Pronombres de complemento indirecto')), ROW_HEIGHT.node + EXTRA_LINE.nodeTitle, 'español largo');
  assert.equal(rowHeight(node('Talking about past habits')), ROW_HEIGHT.node + EXTRA_LINE.nodeTitle, 'inglés largo');
  const section = (title: string, description: string | null) => ({ type: 'section' as const, key: 's', title, description, number: 1 });
  assert.equal(rowHeight(section('Se débrouiller', null)), ROW_HEIGHT.section);
  assert.equal(rowHeight(section('Vivre et travailler dans un pays francophone', null), 390), ROW_HEIGHT.section + EXTRA_LINE.sectionTitle);
  // Pantalla más ancha (tablet): el mismo título vuelve a caber en una línea
  assert.equal(needsTwoLines('Vivre et travailler dans un pays francophone', 900 - 32, 24), false);
  // Nunca más de 2 líneas: la altura extra es fija aunque el texto sea larguísimo
  assert.equal(rowHeight(node('x'.repeat(200))), ROW_HEIGHT.node + EXTRA_LINE.nodeTitle);
});

test('los desplazamientos acumulan la altura real de cada fila', () => {
  const path = {
    level: 'B1', next_node_id: null, completed: 0, total: 1,
    sections: [{ id: 1, title: 'Vivre et travailler dans un pays francophone', description: null, units: [
      { id: 1, title: 'U', description: null, nodes: [{ id: 9, title: 'Exprimer une hypothèse au passé', status: 'available', kind: 'lesson' }] },
    ] }],
  } as never;
  const rows = buildPathRows(path);
  const offsets = rowOffsets(rows);
  assert.equal(offsets[1], rows[0].height);
  assert.ok(rows[0].height > ROW_HEIGHT.section && rows[2].height > ROW_HEIGHT.node);
});
