// Marco común de login y registro: logo, título y formulario.
// El formulario nunca queda tapado por el teclado (ver KeyboardAware).
import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { KeyboardAwareScrollView } from './KeyboardAware';

export function AuthScreen({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <SafeAreaView style={styles.flex} edges={['top', 'left', 'right']}>
      <KeyboardAwareScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Image source={require('@/assets/images/logo.png')} style={styles.logo} accessibilityIgnoresInvertColors accessible={false} importantForAccessibility="no" />
          <Text style={styles.title} accessibilityRole="header">
            Oui<Text style={{ color: colors.accent }}>Oui</Text>
          </Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>
        {children}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  header: { alignItems: 'center' },
  logo: { width: 110, height: 110, borderRadius: 26 },
  title: { fontSize: 40, fontWeight: '900', color: colors.primary, textAlign: 'center', marginTop: 12 },
  subtitle: { textAlign: 'center', color: colors.muted, marginBottom: 28 },
});
