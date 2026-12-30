// Convierte la ruta de un nivel (secciones → unidades → nodos) en una lista
// plana de filas para una FlatList virtualizada. Cada fila lleva su altura (calculada aquí, no medida):
// la base de ROW_HEIGHT y, solo si el texto no cabe en una línea, la de una segunda línea. Así se puede
// saltar al nodo actual sin medir nada y los títulos largos (FR / ES / EN) no se cortan.
import type { LevelPath, PathNode } from './types';

type RowBase =
  | { type: 'section'; key: string; title: string; description: string | null; number: number }
  | { type: 'unit'; key: string; title: string; description: string | null; number: number; done: number; total: number }
  | { type: 'node'; key: string; node: PathNode; offset: number; isNext: boolean }
  | { type: 'soon'; key: string; title: string; description: string | null; number: number };
export type PathRow = RowBase & { height: number };

/** Altura base (una línea de título). */
export const ROW_HEIGHT: Record<PathRow['type'], number> = {
  section: 92,
  unit: 116, // título de unidad en hasta 2 líneas
  node: 112,
  soon: 84,
};

/** Línea extra cuando un texto pasa a 2 líneas (alto de línea de cada estilo en PathRows). */
export const EXTRA_LINE = { sectionTitle: 30, sectionDesc: 19, nodeTitle: 17, soonTitle: 19 } as const;

/**
 * ¿Ocupa el texto 2 líneas? Estimación conservadora por anchura media de carácter en negrita:
 * píxeles disponibles / (tamaño de letra × 0,56). Mejor reservar una segunda línea de más que cortar.
 */
export function needsTwoLines(text: string | null | undefined, widthPx: number, fontSize: number): boolean {
  if (!text) return false;
  const perLine = Math.max(8, Math.floor(widthPx / (fontSize * 0.56)));
  return text.length > perLine;
}

/** Altura de una fila según sus textos y el ancho de pantalla. */
export function rowHeight(row: RowBase, screenWidth = 390): number {
  const content = screenWidth - 32; // padding horizontal de la lista
  switch (row.type) {
    case 'section':
      return ROW_HEIGHT.section
        + (needsTwoLines(row.title, content, 24) ? EXTRA_LINE.sectionTitle : 0)
        + (needsTwoLines(row.description, content, 14) ? EXTRA_LINE.sectionDesc : 0);
    case 'node':
      return ROW_HEIGHT.node + (needsTwoLines(row.node.title, 150, 13) ? EXTRA_LINE.nodeTitle : 0);
    case 'soon':
      return ROW_HEIGHT.soon + (needsTwoLines(row.title, content - 120, 15) ? EXTRA_LINE.soonTitle : 0);
    case 'unit':
      return ROW_HEIGHT.unit;
  }
}

// Patrón del zigzag: desplazamiento horizontal relativo (-1 izquierda, 1 derecha)
const ZIGZAG = [0, 0.5, 0.85, 0.5, 0, -0.5, -0.85, -0.5];

export const zigzagOffset = (i: number) => ZIGZAG[((i % ZIGZAG.length) + ZIGZAG.length) % ZIGZAG.length];

export const isDone = (node: PathNode) => node.status === 'completed' || node.status === 'perfect';

export function buildPathRows(path: LevelPath, screenWidth = 390): PathRow[] {
  const rows: PathRow[] = [];
  const push = (r: RowBase) => rows.push({ ...r, height: rowHeight(r, screenWidth) });
  let unitNumber = 0;
  let nodeIndex = 0; // el zigzag continúa a lo largo de todo el nivel

  path.sections.forEach((section, si) => {
    push({ type: 'section', key: `s${section.id}`, title: section.title, description: section.description, number: si + 1 });

    for (const unit of section.units) {
      unitNumber++;
      if (unit.nodes.length === 0) {
        push({ type: 'soon', key: `u${unit.id}`, title: unit.title, description: unit.description, number: unitNumber });
        continue;
      }
      push({
        type: 'unit',
        key: `u${unit.id}`,
        title: unit.title,
        description: unit.description,
        number: unitNumber,
        done: unit.nodes.filter(isDone).length,
        total: unit.nodes.length,
      });
      for (const node of unit.nodes) {
        push({
          type: 'node',
          key: `n${node.id}`,
          node,
          offset: zigzagOffset(nodeIndex++),
          isNext: node.id === path.next_node_id,
        });
      }
    }
  });
  return rows;
}

/** Posición vertical acumulada de cada fila (para getItemLayout). */
export function rowOffsets(rows: PathRow[]): number[] {
  const offsets: number[] = [];
  let y = 0;
  for (const row of rows) {
    offsets.push(y);
    y += row.height;
  }
  return offsets;
}

/** Índice de la fila de un nodo, o -1 si no está. */
export const findNodeRow = (rows: PathRow[], nodeId: number | null) =>
  nodeId === null ? -1 : rows.findIndex((r) => r.type === 'node' && r.node.id === nodeId);
