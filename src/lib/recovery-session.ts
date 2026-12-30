// Sesión de recuperación de contraseña (supabase-js 2.117).
//
// En móvil, supabase-js no lee la URL (detectSessionInUrl: false), así que la app abre la sesión
// con lo que trae el enlace: setSession (flujo implícito), exchangeCodeForSession (PKCE) o
// verifyOtp con token_hash. setSession no emite PASSWORD_RECOVERY, por eso la app marca aparte
// «recuperación en curso» (solo una bandera; nunca se guardan tokens ni contraseñas).
//
// Reglas:
//  · Una sesión de recuperación solo sirve para poner la contraseña nueva: si la app se cierra
//    sin terminar, al volver a abrirla se cierra esa sesión (no se entra en la cuenta por el enlace).
//  · Tras cambiar la contraseña se cierran las demás sesiones y la local: se vuelve a entrar con la nueva.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecoveryLink } from './recovery';
import { supabase } from './supabase';

const PENDING = 'ouioui:recovery_pending';

export async function isRecoveryPending(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PENDING)) === '1';
  } catch {
    return false;
  }
}

async function setPending(on: boolean): Promise<void> {
  try {
    if (on) await AsyncStorage.setItem(PENDING, '1');
    else await AsyncStorage.removeItem(PENDING);
  } catch {
    // sin almacenamiento: la sesión de recuperación se cerrará igualmente al terminar
  }
}

/** Abre la sesión de recuperación a partir del enlace. Lanza el error de supabase-js si no es válido. */
export async function openRecoverySession(link: RecoveryLink): Promise<void> {
  let error: unknown = null;
  if (link.kind === 'tokens') {
    ({ error } = await supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken }));
  } else if (link.kind === 'code') {
    ({ error } = await supabase.auth.exchangeCodeForSession(link.code));
  } else if (link.kind === 'token_hash') {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: 'recovery' }));
  } else {
    throw new Error('invalid recovery link');
  }
  if (error) throw error;
  await setPending(true);
}

/** Guarda la contraseña nueva y cierra todas las sesiones (también la de recuperación). */
export async function completeRecovery(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
  await setPending(false);
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}

/** Abandona una recuperación a medias: cierra solo la sesión creada por el enlace. true si la cerró. */
export async function abandonRecovery(): Promise<boolean> {
  if (!(await isRecoveryPending())) return false;
  await setPending(false);
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  return true;
}
