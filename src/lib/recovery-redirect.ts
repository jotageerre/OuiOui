// URL de vuelta del email de recuperación según el entorno (Expo Go o app instalada). Único punto que la calcula.
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { APP_SCHEME, recoveryRedirectFrom } from './recovery';

/**
 * Expo Go → exp://<IP actual>:8081/--/reset-password (la IP la pone Expo; no se escribe a mano)
 * App instalada / development build → ouiouiapp://reset-password
 */
export function getRecoveryRedirectUrl(): string {
  const scheme = typeof Constants.expoConfig?.scheme === 'string' ? Constants.expoConfig.scheme : APP_SCHEME;
  return recoveryRedirectFrom(Linking.createURL('/reset-password'), scheme);
}
