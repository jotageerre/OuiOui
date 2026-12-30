// Micrófono justo cuando hace falta (nunca al arrancar). La primera vez, antes de pedir el permiso, un aviso breve de
// qué pasa con la voz (se envía para transcribirla y no se guarda); no se repite en cada grabación.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { Alert, Linking } from 'react-native';
import { t } from '@/i18n/core';
import { voiceNoticeNeeded } from './mic-core';

export { micDeniedView } from './mic-core';

const NOTICE_KEY = 'ouioui:voice-notice:v1';

export type MicResult = 'granted' | 'denied' | 'cancelled';

export async function ensureMicrophone(): Promise<MicResult> {
  let stored: string | null = null;
  try { stored = await AsyncStorage.getItem(NOTICE_KEY); } catch { /* sin almacenamiento: se enseña el aviso */ }
  if (voiceNoticeNeeded(stored)) {
    const ok = await new Promise<boolean>((resolve) => Alert.alert(t('voice.noticeTitle'), t('voice.noticeBody'), [
      { text: t('voice.notNow'), style: 'cancel', onPress: () => resolve(false) },
      { text: t('voice.record'), onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }));
    if (!ok) return 'cancelled';
    AsyncStorage.setItem(NOTICE_KEY, '1').catch(() => {});
  }
  const perm = await requestRecordingPermissionsAsync();
  return perm.granted ? 'granted' : 'denied';
}

export const openAppSettings = () => { Linking.openSettings().catch(() => {}); };
