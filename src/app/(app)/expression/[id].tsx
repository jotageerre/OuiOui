// Pantalla de una actividad de expresión libre.
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Composer } from '@/components/expression/Composer';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { activityById } from '@/content/expression';
import { useI18n } from '@/i18n';
import { isAvailable } from '@/lib/expression/core';

export default function ExpressionActivityScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = id ? activityById(id) : undefined;
  // Una actividad con imagen sin imagen verificada NO se abre aunque alguien conozca su id
  if (!activity || !isAvailable(activity)) return <View style={styles.screen}><Text style={styles.muted}>{t('preBeta.expr.notFound')}</Text></View>;
  return <Composer key={activity.id} activity={activity} userId={session?.user.id ?? 'anon'} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16 },
  muted: { color: colors.muted },
});
