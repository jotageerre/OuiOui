// Piezas del conjugador: texto con raíz/terminación/auxiliar/participio/irregularidad resaltados, leyenda y tabla.
// El resaltado NO depende solo del color: cada rol cambia también el peso, el subrayado o la cursiva.
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { colors, radius } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { partsToTokens } from '@/lib/conjugation/engine';
import type { Cell, PartRole } from '@/lib/conjugation/types';

const ROLE_STYLE: Record<PartRole, TextStyle> = {
  stem: { fontWeight: '800', color: colors.text },
  ending: { fontWeight: '800', color: colors.primary, textDecorationLine: 'underline' },
  aux: { fontWeight: '700', color: colors.sky, fontStyle: 'italic' },
  pp: { fontWeight: '800', color: colors.success, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  irregular: { fontWeight: '900', color: colors.caution, backgroundColor: colors.warningBg },
  pron: { fontWeight: '500', color: colors.muted },
  plain: { fontWeight: '600', color: colors.text },
};

export function CellText({ cell, size = 16 }: { cell: Cell; size?: number }) {
  return (
    <Text style={{ fontSize: size, lineHeight: size + 6 }} accessibilityLabel={cell.text}>
      {partsToTokens(cell.parts).map((tok, i) => <Text key={i} style={ROLE_STYLE[tok.role]}>{tok.text}</Text>)}
    </Text>
  );
}

export function Legend() {
  const { t } = useI18n();
  return (
    <View style={styles.legend} accessibilityLabel={t('preBeta.conj.legendHelp')}>
      {(['stem', 'ending', 'aux', 'pp', 'irregular'] as const).map((r) => (
        <Text key={r} style={[ROLE_STYLE[r], { fontSize: 13 }]}>{t(`preBeta.conj.legend.${r}` as 'preBeta.conj.legend.stem')}</Text>
      ))}
    </View>
  );
}

/** Tabla de un tiempo: persona a la izquierda, forma a la derecha. */
export function TenseTable({ title, cells, onTitlePress }: { title: string; cells: Cell[]; onTitlePress?: () => void }) {
  return (
    <View style={styles.table}>
      <Text style={styles.tableTitle} accessibilityRole={onTitlePress ? 'link' : 'header'} onPress={onTitlePress}>{title}</Text>
      {cells.map((c, i) => (
        <View key={`${c.label}-${i}`} style={[styles.row, i % 2 === 1 && styles.rowAlt]}>
          <Text style={styles.person}>{c.label}</Text>
          <View style={{ flex: 1 }}><CellText cell={c} /></View>
        </View>
      ))}
    </View>
  );
}

export { ROLE_STYLE };

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  table: { backgroundColor: colors.card, borderRadius: radius, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableTitle: { fontWeight: '900', color: colors.primaryDark, fontSize: 16, padding: 12, backgroundColor: colors.selected },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, minHeight: 44 },
  rowAlt: { backgroundColor: '#F8FAFD' },
  person: { width: 96, color: colors.muted, fontWeight: '700', fontSize: 13 },
});
