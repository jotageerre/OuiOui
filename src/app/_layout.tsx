// Layout raíz: idioma, proveedores globales y protección de rutas según la sesión.
// Primer arranque sin sesión ni idioma guardado → selector de idioma (en inglés) antes del login.
// Readiness: ErrorBoundary propio (nunca pantalla en blanco), registro de fallos sin datos sensibles, estadísticas
// anónimas de pantallas y continuar tras el login a un enlace privado SEGURO (pending-link).
import { type ErrorBoundaryProps, router, Stack, useSegments } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { BadgeModal } from '@/components/Badge';
import { LanguagePicker } from '@/components/LanguagePicker';
import { colors } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { GameProvider, useGame } from '@/context/GameContext';
import { useReminders } from '@/lib/notifications/use-reminders';
import { flushPending } from '@/lib/practice-xp';
import { isStudyRoute, recordStudy } from '@/lib/daily-goal';
import { chooseInterfaceLanguage, I18nProvider, loadStoredLanguage, setInterfaceLanguageCore } from '@/i18n';
import { initSound } from '@/lib/sound';
import { AppErrorFallback } from '@/components/AppErrorFallback';
import { flush, loadAnalyticsPreference, track } from '@/lib/analytics';
import { routePattern } from '@/lib/analytics-core';
import { installGlobalErrorHandler, setErrorRoute } from '@/lib/error-log';
import { setErrorReporter } from '@/lib/errors';
import { clearPendingPath, takePendingPath } from '@/lib/pending-link';

/** Mantiene al día los recordatorios locales (y abre la pantalla de una notificación pulsada). Sin UI. */
/** Mide el tiempo en pantallas de estudio con la app en primer plano (cada 15 s). Aproximado: una pantalla de estudio olvidada abierta con la app en primer plano también suma. */
function useStudyClock(userId: string | null) {
  const segments = useSegments();
  const study = isStudyRoute(segments as string[]);
  useEffect(() => {
    if (!userId || !study) return;
    const id = setInterval(() => {
      if (AppState.currentState === 'active') recordStudy(userId, 15, 0).catch(() => {});
    }, 15000);
    return () => clearInterval(id);
  }, [userId, study]);
}

function RemindersSync({ userId }: { userId: string | null }) {
  useStudyClock(userId);
  const { game, reviewCounts, addXp } = useGame();
  useReminders(userId, game, reviewCounts);
  // Actividades de práctica que no pudieron sincronizarse (sin conexión) se reintentan al abrir la app o iniciar sesión
  useEffect(() => {
    if (userId) flushPending(userId).then((xp) => { if (xp > 0) addXp(xp); }).catch(() => {});
  }, [userId, addXp]);
  return null;
}

/** Si una pantalla falla al dibujarse: «Algo ha ido mal» con Reintentar / Volver al inicio (nunca en blanco). */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <AppErrorFallback {...props} />;
}

// Errores de red/servidor clasificados (lib/errors) → evento anónimo «network_error»
setErrorReporter((kind, action) => track('network_error', { kind, action }));
installGlobalErrorHandler();

export default function RootLayout() {
  return (
    <I18nProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </I18nProvider>
  );
}

function RootNavigator() {
  const { session, loading } = useAuth();
  const [languageChosen, setLanguageChosen] = useState<boolean | null>(null);

  // Idioma guardado en el dispositivo (o es-ES en instalaciones anteriores a la i18n)
  useEffect(() => {
    loadStoredLanguage().then(({ language, chosen }) => {
      setInterfaceLanguageCore(language);
      setLanguageChosen(chosen);
    });
    initSound(); // efectos: ajustes guardados + precarga diferida (no bloquea el arranque)
    loadAnalyticsPreference().then(() => track('app_opened'));
  }, []);

  // Pantalla abierta (patrón de ruta, nunca ids ni parámetros reales)
  const segments = useSegments();
  const route = routePattern(segments);
  useEffect(() => {
    setErrorRoute(route);
    track('screen_viewed', { route });
  }, [route]);

  // Enlace privado abierto sin sesión: tras el login se continúa allí si es seguro. Con sesión desde el arranque, nada
  // que continuar (el enlace ya se abrió directamente).
  const hadSession = useRef<boolean | null>(null);
  useEffect(() => {
    if (loading) return;
    if (hadSession.current === null) {
      hadSession.current = !!session;
      if (session) clearPendingPath();
      return;
    }
    if (!hadSession.current && session) {
      const next = takePendingPath();
      if (next) setTimeout(() => router.push(next as never), 0);
      void flush();
    }
    hadSession.current = !!session;
  }, [loading, session]);

  // Espera a leer la sesión y el idioma guardados antes de decidir a dónde ir
  if (loading || languageChosen === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  // Primera vez (sin sesión): elegir idioma antes que nada. Con sesión nunca se obliga.
  if (!languageChosen && !session) {
    return (
      <LanguagePicker
        onPick={async (lang) => {
          await chooseInterfaceLanguage(lang);
          setLanguageChosen(true);
        }}
      />
    );
  }

  return (
    <GameProvider userId={session?.user.id}>
      <Stack screenOptions={{ headerShown: false }}>
        {/* Con sesión: app. Sin sesión: login/registro. Expo Router redirige solo. */}
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        {/* Públicas en ambos estados: textos legales y destino del enlace de recuperación */}
        <Stack.Screen name="legal" />
        <Stack.Screen name="reset-password" />
      </Stack>
      {/* Celebración de insignias, visible desde cualquier pantalla */}
      <BadgeModal />
      <RemindersSync userId={session?.user.id ?? null} />
    </GameProvider>
  );
}
