// Cuenta atrás del DELF calculada desde el límite del SERVIDOR (con el desfase del móvil corregido).
// Solo muestra: quien decide si el tiempo se acabó es siempre el servidor.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { formatClock, secondsLeft } from '@/lib/delf-clock';
import { useI18n } from '@/i18n';

/** Segundos restantes (se actualiza cada segundo); null sin límite. */
export function useDelfSeconds(deadline: string | null | undefined, offset: number): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);
  return secondsLeft(deadline, offset, now);
}

/** Etiqueta «⏱ 12:30» (roja en el último minuto). */
export function DelfClockChip({ seconds, label }: { seconds: number; label?: string }) {
  const { t } = useI18n();
  const urgent = seconds < 60;
  return (
    <View style={[styles.chip, urgent && styles.urgent]} accessibilityLiveRegion={urgent ? 'polite' : 'none'}
      accessibilityLabel={t('usage.delf.timeLeft', { time: formatClock(seconds) })}>
      {!!label && <Text style={[styles.label, urgent && styles.urgentText]}>{label}</Text>}
      <Text style={[styles.time, urgent && styles.urgentText]}>⏱ {formatClock(seconds)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: colors.selectedBg,
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  label: { color: colors.primaryDark, fontWeight: '800' },
  time: { color: colors.primaryDark, fontWeight: '900', fontVariant: ['tabular-nums'] },
  urgent: { backgroundColor: colors.errorBg },
  urgentText: { color: colors.error },
});
