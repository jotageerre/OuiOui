// Enlaces que abren la app (Expo Router los pasa por aquí antes de navegar).
//
// Enlace de recuperación de contraseña → siempre /reset-password, venga con la ruta
// (ouiouiapp://reset-password#…, exp://…/--/reset-password#…) o sin ella (ouiouiapp://#…&type=recovery,
// cuando Supabase vuelve a la Site URL). La URL completa se guarda solo en memoria para la pantalla.
import { describeLink, recoveryRedirect } from '@/lib/recovery';
import { setRecoveryUrl } from '@/lib/recovery-inbox';
import { setPendingPath } from '@/lib/pending-link';
import { isOversizedLink } from '@/lib/link-guard';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    const target = recoveryRedirect(path);
    if (target) {
      // Diagnóstico en desarrollo: solo qué trae el enlace, nunca el valor de tokens o códigos
      if (__DEV__) console.log('[recovery] enlace recibido', { ...describeLink(path), initial, route: target });
      setRecoveryUrl(path);
      return target;
    }
    // Enlaces desmesurados (posible DoS en el analizador de URL): se ignoran y se abre el Inicio
    if (isOversizedLink(path)) return '/';
    // Destino privado: si no hay sesión, tras el login se continúa allí (solo rutas seguras, sin tokens)
    setPendingPath(path);
  } catch {
    // un enlace raro nunca debe impedir abrir la app
  }
  return path;
}
