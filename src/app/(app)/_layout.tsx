// Pantallas privadas: las 5 pestañas principales y, por encima, las pantallas
// de estudio a pantalla completa (sesiones, repaso, Écrire, Parler…).
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { AppErrorFallback } from '@/components/AppErrorFallback';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';

/** Un fallo dentro de la app no se lleva los proveedores: «Algo ha ido mal» con Reintentar / Inicio. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <AppErrorFallback {...props} />;
}

export default function AppLayout() {
  const { t } = useI18n();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primaryDark,
        headerTitleStyle: { fontWeight: '900' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="help" options={{ title: t('help.title') }} />
      {/* Sesiones de estudio: pantalla completa, salida confirmada */}
      <Stack.Screen name="session" options={{ headerShown: false, gestureEnabled: false, animation: 'slide_from_bottom' }} />
      <Stack.Screen name="cartes" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="flashcards" options={{ headerShown: false, gestureEnabled: false, animation: 'slide_from_bottom' }} />
      <Stack.Screen name="conjugator/index" options={{ title: t('preBeta.conj.title') }} />
      <Stack.Screen name="conjugator/compare" options={{ title: t('preBeta.compare.title') }} />
      <Stack.Screen name="conjugator/practice" options={{ title: t('preBeta.conj.practice') }} />
      <Stack.Screen name="tenses/index" options={{ title: t('preBeta.tenses.title') }} />
      <Stack.Screen name="tenses/[id]" options={{ title: t('preBeta.tenses.title') }} />
      <Stack.Screen name="reminders" options={{ title: t('preBeta.notif.title') }} />
      <Stack.Screen name="resources" options={{ title: t('preBeta.resources.title') }} />
      <Stack.Screen name="expression/index" options={{ title: t('preBeta.expr.title') }} />
      <Stack.Screen name="expression/[id]" options={{ title: t('preBeta.expr.title') }} />
      <Stack.Screen name="expression/credits" options={{ title: t('preBeta.expr.creditsTitle') }} />
      <Stack.Screen name="alaune/index" options={{ title: t('preBeta.alaune.title') }} />
      <Stack.Screen name="alaune/[id]" options={{ title: t('preBeta.alaune.title') }} />
      <Stack.Screen name="feedback" options={{ title: t('preBeta.feedback.title') }} />
      <Stack.Screen name="listening/index" options={{ title: t('preBeta.listen.title') }} />
      <Stack.Screen name="listening/[id]" options={{ title: t('preBeta.listen.title') }} />
      <Stack.Screen name="pstats" options={{ title: t('preBeta.pstats.title') }} />
      <Stack.Screen name="grammar/[id]" options={{ title: t('nav.screens.grammar') }} />
      <Stack.Screen name="deck/[id]" options={{ title: t('nav.screens.deck') }} />
      <Stack.Screen name="writing/[id]" options={{ title: t('nav.screens.writing') }} />
      <Stack.Screen name="writing/result/[id]" options={{ title: t('nav.screens.writingResult') }} />
      <Stack.Screen name="writing/history" options={{ title: t('nav.screens.writingHistory') }} />
      <Stack.Screen name="audios/index" options={{ title: t('nav.screens.audios') }} />
      <Stack.Screen name="audios/[id]" options={{ title: t('nav.screens.audioDetail') }} />
      <Stack.Screen name="ads-age" options={{ title: t('nav.screens.adsAge') }} />
      <Stack.Screen name="speaking/[id]" options={{ title: t('nav.screens.speaking') }} />
      <Stack.Screen name="errors/index" options={{ title: t('nav.screens.errors') }} />
      <Stack.Screen name="errors/[concept]" options={{ title: t('nav.screens.errors') }} />
      <Stack.Screen name="progress" options={{ title: t('nav.screens.progress') }} />
      <Stack.Screen name="diagnostic/index" options={{ title: t('loop.diagnostic.title') }} />
      <Stack.Screen name="diagnostic/result" options={{ title: t('loop.diagnostic.resultTitle') }} />
      <Stack.Screen name="plan" options={{ title: t('loop.plan.title') }} />
      <Stack.Screen name="delf/index" options={{ title: t('usage.delf.title') }} />
      <Stack.Screen name="delf/[id]" options={{ title: t('usage.delf.title') }} />
      <Stack.Screen name="delf/history" options={{ title: t('usage.delf.v2.history') }} />
      <Stack.Screen name="shadowing" options={{ title: t('usage.shadowing.title') }} />
      <Stack.Screen name="favorites" options={{ title: t('personal.favorites.title') }} />
      <Stack.Screen name="carnet" options={{ title: t('personal.carnet.title') }} />
      <Stack.Screen name="pronunciation/index" options={{ title: t('nav.screens.pronunciation') }} />
      <Stack.Screen name="missions/index" options={{ title: t('nav.screens.missions') }} />
      <Stack.Screen name="missions/[id]" options={{ title: t('nav.screens.mission') }} />
      <Stack.Screen name="stories/index" options={{ title: t('nav.screens.stories') }} />
      <Stack.Screen name="stories/[id]" options={{ title: t('nav.screens.story') }} />
      <Stack.Screen name="real/index" options={{ title: t('nav.screens.realFrench') }} />
      <Stack.Screen name="real/[id]" options={{ title: t('nav.screens.realFrench') }} />
      <Stack.Screen name="shop" options={{ title: t('nav.screens.shop') }} />
      <Stack.Screen name="league" options={{ title: t('nav.screens.league') }} />
      <Stack.Screen name="conversation/new" options={{ title: t('nav.screens.conversation') }} />
      <Stack.Screen name="conversation/[id]" options={{ title: t('nav.screens.conversation') }} />
      <Stack.Screen name="privacy" options={{ title: t('nav.screens.privacy') }} />
      <Stack.Screen name="about" options={{ title: t('nav.screens.about') }} />
      <Stack.Screen name="delete-account" options={{ title: t('nav.screens.deleteAccount') }} />
      {/* Lecciones clásicas: fuera de la navegación (se conservan para compatibilidad) */}
      <Stack.Screen name="lessons" options={{ title: t('nav.screens.lessons') }} />
      <Stack.Screen name="lesson/[id]" options={{ title: t('nav.screens.lesson') }} />
    </Stack>
  );
}
