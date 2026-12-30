// Pantalla de «Algo ha ido mal» cuando una pantalla de React falla (ErrorBoundary de Expo Router).
// Funciona aunque falten los proveedores (si falla el layout raíz): usa t() del núcleo de i18n, no el hook.
// Registra el fallo sin datos sensibles (error-log) y ofrece Reintentar / Volver al inicio.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { reloadAppAsync } from 'expo';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/constants/theme';
import { t } from '@/i18n/core';
import { captureError } from '@/lib/error-log';

export function AppErrorFallback({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => { captureError(error, { fatal: true }); }, [error]);

  function home() {
    try {
      router.replace('/');
    } catch {
      // sin navegación disponible (falló el layout raíz): se recarga la app
      void reloadAppAsync();
    }
  }

  return (
    <View style={styles.screen} accessibilityRole="alert">
      <MaterialCommunityIcons name="alert-circle-outline" size={56} color={colors.primary} />
      <Text style={styles.title} accessibilityRole="header">{t('fallback.title')}</Text>
      <Text style={styles.body}>{t('fallback.body')}</Text>
      <Pressable onPress={() => { void retry(); }} style={[styles.button, styles.primary]} accessibilityRole="button" testID="fallback-retry">
        <Text style={styles.primaryText}>{t('fallback.retry')}</Text>
      </Pressable>
      <Pressable onPress={home} style={[styles.button, styles.secondary]} accessibilityRole="button" testID="fallback-home">
        <Text style={styles.secondaryText}>{t('fallback.home')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  button: { alignSelf: 'stretch', minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primary: { backgroundColor: colors.primary },
  primaryText: { color: colors.cream, fontWeight: '900', fontSize: 16 },
  secondary: { borderWidth: 2, borderColor: colors.border },
  secondaryText: { color: colors.text, fontWeight: '800', fontSize: 16 },
});
