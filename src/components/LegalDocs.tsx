// Política de privacidad y términos de uso: BORRADOR, en el idioma de interfaz.
// No es un texto legal revisado ni afirma cumplir ninguna normativa.
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, space, type } from '@/constants/theme';
import { useI18n } from '@/i18n';
import { LEGAL, type LegalSection } from '@/i18n/content/legal';
import { Banner } from './kit';

function Section({ section }: { section: LegalSection }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2} accessibilityRole="header">{section.title}</Text>
      {section.paragraphs.map((p, i) => <Text key={i} style={styles.p}>{p}</Text>)}
    </View>
  );
}

export type LegalDocKind = 'privacy' | 'terms' | 'all';

export function LegalDocs({ doc: kind = 'all' }: { doc?: LegalDocKind }) {
  const { interfaceLanguage } = useI18n();
  const doc = LEGAL[interfaceLanguage];
  return (
    <View style={{ gap: space.lg }}>
      {!!doc.draftTitle && <Banner tone="warn" title={doc.draftTitle} message={doc.draftNotice} />}
      <Text style={styles.version}>{doc.version}</Text>
      {kind !== 'terms' && <Text style={styles.h1} accessibilityRole="header">{doc.privacyTitle}</Text>}
      {kind !== 'terms' && doc.privacy.map((s) => <Section key={s.title} section={s} />)}
      {kind !== 'privacy' && <Text style={styles.h1} accessibilityRole="header">{doc.termsTitle}</Text>}
      {kind !== 'privacy' && doc.terms.map((s) => <Section key={s.title} section={s} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  version: type.caption,
  h1: { ...type.title, marginTop: space.sm },
  h2: type.heading,
  section: { gap: space.xs, backgroundColor: colors.surface, borderRadius: radii.medium, padding: space.lg, borderWidth: 1, borderColor: colors.border },
  p: type.body,
});
