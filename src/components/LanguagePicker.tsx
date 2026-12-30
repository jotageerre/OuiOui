// Primer arranque: elegir el idioma de la app ANTES del login. Siempre en inglés y sin banderas.
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, space, type } from '@/constants/theme';
import { INTERFACE_LANGUAGE_NAMES, translate, type InterfaceLanguage } from '@/i18n';

// Orden pedido: English primero
const OPTIONS: InterfaceLanguage[] = ['en', 'es-ES'];

export function LanguagePicker({ onPick }: { onPick: (lang: InterfaceLanguage) => void }) {
  // Textos fijos en inglés (catálogo «onboarding», idéntico en ambos idiomas)
  const tr = (k: 'welcome' | 'choose' | 'later') => translate(`onboarding.${k}`, undefined, 'en');
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.center}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} accessibilityIgnoresInvertColors accessible={false} importantForAccessibility="no" />
        <Text style={styles.title} accessibilityRole="header">{tr('welcome')}</Text>
        <Text style={styles.subtitle}>{tr('choose')}</Text>
        <View style={styles.options}>
          {OPTIONS.map((lang) => (
            <Pressable
              key={lang}
              onPress={() => onPick(lang)}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={translate('onboarding.a11yChoose', { name: INTERFACE_LANGUAGE_NAMES[lang] }, 'en')}
            >
              <Text style={styles.optionText}>{INTERFACE_LANGUAGE_NAMES[lang]}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.later}>{tr('later')}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md },
  logo: { width: 120, height: 120, borderRadius: 28, alignSelf: 'center', marginBottom: space.sm },
  title: { ...type.display, textAlign: 'center', color: colors.primaryDark },
  subtitle: { ...type.heading, textAlign: 'center', color: colors.muted, marginBottom: space.sm },
  options: { gap: space.md },
  option: {
    minHeight: 56, borderRadius: radii.large, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg,
  },
  pressed: { backgroundColor: colors.selected },
  optionText: { fontSize: 18, fontWeight: '800', color: colors.primary },
  later: { ...type.caption, textAlign: 'center', marginTop: space.sm },
});
