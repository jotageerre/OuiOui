// Entorno de los tests de interfaz: sin red ni Supabase real (cada test decide qué devuelve el servidor).
/* global jest */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

// Cliente de Supabase falso: rpc configurable por test (global.__rpc) y sin sesión por defecto
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args) => (global.__rpc ? global.__rpc(...args) : Promise.resolve({ data: null, error: null })),
    auth: {
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      signInWithPassword: (...args) => (global.__signIn ? global.__signIn(...args) : Promise.resolve({ data: { session: null }, error: null })),
      signUp: (...args) => (global.__signUp ? global.__signUp(...args) : Promise.resolve({ data: { session: null }, error: null })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      startAutoRefresh() {}, stopAutoRefresh() {},
    },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
  },
}));

jest.mock('expo-audio', () => ({
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  useAudioRecorder: () => ({ prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn(), uri: null }),
  useAudioRecorderState: () => ({ durationMillis: 0, isRecording: false }),
  useAudioPlayer: () => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(), remove: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false }),
  createAudioPlayer: () => ({ play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(), remove: jest.fn(), replace: jest.fn() }),
  RecordingPresets: { HIGH_QUALITY: {} },
}));
