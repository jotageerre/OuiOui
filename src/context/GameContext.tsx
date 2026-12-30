// Estado global de gamificación y estudio: XP, progreso, insignias, semana,
// preferencias (nuevas por día, IPA, nivel) y contadores de repaso.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as api from '@/lib/api';
import * as cache from '@/lib/cache';
import { applyServerLanguage, chooseInterfaceLanguage, type InterfaceLanguage } from '@/i18n';
import { getGameStatus } from '@/lib/game';
import { clearLearningCache } from '@/lib/learning';
import { deviceTimezone, updatePreferences } from '@/lib/study';
import type { ReviewCounts } from '@/lib/study-types';
import type { Achievement, CompleteSectionResult, DayPoints, GameStatus, Level, SectionKind, SessionResult } from '@/lib/types';
import { getReviewCounts } from '@/lib/vocab';

export interface StudyPrefs {
  dailyNewCards: number;
  showIpa: boolean;
  currentLevel: Level | null;
  /** Repasos máximos al día (null = sin límite). */
  dailyReviewLimit: 50 | 100 | 200 | null;
}

interface GameState {
  loading: boolean;
  username: string;
  points: number;
  achievements: Achievement[];      // catálogo completo
  unlocked: string[];               // ids de insignias conseguidas
  progress: Record<string, number>; // "lessonId:section" → mejor puntuación (lecciones clásicas)
  weekly: DayPoints[];              // lunes → domingo
  badgeQueue: Achievement[];        // insignias nuevas pendientes de mostrar
  prefs: StudyPrefs;
  reviewCounts: ReviewCounts | null;
}

type Action =
  | { type: 'LOADED'; payload: Omit<GameState, 'loading' | 'badgeQueue' | 'reviewCounts'> }
  | { type: 'SECTION_DONE'; key: string; score: number; result: CompleteSectionResult }
  | { type: 'SESSION_DONE'; result: SessionResult }
  | { type: 'XP_ADDED'; xp: number }
  | { type: 'PREFS'; prefs: Partial<StudyPrefs> }
  | { type: 'REVIEW_COUNTS'; counts: ReviewCounts }
  | { type: 'DISMISS_BADGE' }
  | { type: 'BADGES'; badges: Achievement[] }
  | { type: 'RESET' };

const initialState: GameState = {
  loading: true,
  username: '',
  points: 0,
  achievements: [],
  unlocked: [],
  progress: {},
  weekly: [],
  badgeQueue: [],
  prefs: { dailyNewCards: 20, showIpa: true, currentLevel: null, dailyReviewLimit: null },
  reviewCounts: null,
};

// Clave usada en `progress` para una sección de una lección
export const progressKey = (lessonId: number, section: SectionKind) => `${lessonId}:${section}`;

// Fecha de hoy en UTC, igual que current_date en Supabase
const todayUtc = () => new Date().toISOString().slice(0, 10);
const addToday = (weekly: DayPoints[], xp: number) =>
  weekly.map((d) => (d.day === todayUtc() ? { ...d, points: d.points + xp } : d));

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'LOADED':
      return { ...state, ...action.payload, loading: false };

    // Aplica en local lo que devolvió complete_section() sin volver a consultar
    case 'SECTION_DONE': {
      const { result } = action;
      return {
        ...state,
        points: result.total_points,
        progress: { ...state.progress, [action.key]: Math.max(state.progress[action.key] ?? 0, action.score) },
        unlocked: [...state.unlocked, ...result.new_achievements.map((a) => a.id)],
        badgeQueue: [...state.badgeQueue, ...result.new_achievements],
        weekly: addToday(state.weekly, result.points_awarded),
      };
    }

    // Resultado de una sesión de la ruta (XP calculada en el servidor)
    case 'SESSION_DONE': {
      const { result } = action;
      return {
        ...state,
        points: result.total_points,
        unlocked: [...state.unlocked, ...result.new_achievements.map((a) => a.id)],
        badgeQueue: [...state.badgeQueue, ...result.new_achievements],
        weekly: addToday(state.weekly, result.xp_awarded),
      };
    }

    // XP concedida por el servidor en repasos, escritos u orales
    case 'XP_ADDED':
      return action.xp > 0 ? { ...state, points: state.points + action.xp, weekly: addToday(state.weekly, action.xp) } : state;

    case 'PREFS':
      return { ...state, prefs: { ...state.prefs, ...action.prefs } };

    case 'REVIEW_COUNTS':
      return { ...state, reviewCounts: action.counts };

    case 'DISMISS_BADGE':
      return { ...state, badgeQueue: state.badgeQueue.slice(1) };

    // Logros concedidos fuera de una sesión (Écrire, Parler, misiones, Défi du jour)
    case 'BADGES': {
      const fresh = action.badges.filter((b) => !state.unlocked.includes(b.id));
      if (!fresh.length) return state;
      return { ...state, unlocked: [...state.unlocked, ...fresh.map((b) => b.id)], badgeQueue: [...state.badgeQueue, ...fresh] };
    }

    case 'RESET':
      return initialState;
  }
}

interface GameContextValue extends GameState {
  refresh: () => Promise<void>;
  completeSection: (lessonId: number, section: SectionKind, correct: number, total: number) => Promise<CompleteSectionResult>;
  applySessionResult: (result: SessionResult) => void;
  addXp: (xp: number) => void;
  setPrefs: (prefs: Partial<StudyPrefs>) => Promise<void>;
  refreshReviewCounts: () => Promise<void>;
  dismissBadge: () => void;
  /** Muestra (con el modal de siempre) logros que concedió el servidor fuera de una sesión. */
  showAchievements: (badges: Achievement[] | null | undefined) => void;
  /** Vidas, gemas y racha (null hasta la primera carga). */
  game: GameStatus | null;
  refreshGame: () => Promise<void>;
  setGame: (game: GameStatus) => void;
  /** Cambia el idioma de apoyo al instante (sin cerrar sesión) y lo guarda en el perfil. */
  setInterfaceLanguage: (lang: InterfaceLanguage) => Promise<void>;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ userId, children }: { userId?: string; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [game, setGame] = useState<GameStatus | null>(() => cache.peek<GameStatus>('game'));

  const refreshGame = useCallback(async () => {
    if (!userId) return;
    try {
      setGame(await getGameStatus());
    } catch {
      // sin conexión: se mantiene el último estado
    }
  }, [userId]);

  const refreshReviewCounts = useCallback(async () => {
    if (!userId) return;
    try {
      dispatch({ type: 'REVIEW_COUNTS', counts: await getReviewCounts() });
    } catch {
      // sin conexión: se mantienen los contadores anteriores
    }
  }, [userId]);

  // Carga todo el estado del usuario en paralelo
  const refresh = useCallback(async () => {
    if (!userId) {
      clearLearningCache();
      await cache.clearAll(); // no mezclar datos de dos cuentas en el mismo móvil
      return dispatch({ type: 'RESET' });
    }
    const [profile, achievements, unlocked, progressRows, weekly] = await Promise.all([
      api.getProfile(userId),
      api.getAchievements(),
      api.getUnlockedAchievementIds(),
      api.getLessonProgress(),
      api.getWeeklyProgress(),
    ]);
    dispatch({
      type: 'LOADED',
      payload: {
        username: profile.username,
        points: profile.total_points,
        achievements,
        unlocked,
        progress: Object.fromEntries(progressRows.map((p) => [progressKey(p.lesson_id, p.section), p.score])),
        weekly,
        prefs: {
          dailyNewCards: profile.daily_new_cards,
          showIpa: profile.show_ipa,
          currentLevel: profile.current_level,
          dailyReviewLimit: profile.daily_review_limit ?? null,
        },
      },
    });
    // El idioma del perfil prevalece sobre el del dispositivo tras iniciar sesión
    applyServerLanguage(profile.interface_language).catch(() => {});
    // La racha cuenta días en la zona horaria del usuario
    const tz = deviceTimezone();
    if (tz && tz !== profile.timezone) updatePreferences({ timezone: tz }).catch(() => {});
    refreshReviewCounts();
  }, [userId, refreshReviewCounts]);

  // Recarga al iniciar sesión y limpia al cerrarla
  useEffect(() => {
    refresh().catch((e) => { if (__DEV__) console.warn('No se pudo cargar el progreso', e); });
  }, [refresh]);

  // Al volver a la app, los repasos pendientes pueden haber cambiado
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        refreshReviewCounts();
        refreshGame();
      }
    });
    return () => sub.remove();
  }, [refreshReviewCounts, refreshGame]);

  // Vidas y racha: al iniciar sesión (y vacío al cerrarla)
  useEffect(() => {
    if (userId) void Promise.resolve().then(refreshGame);
  }, [userId, refreshGame]);

  // Guarda una sección en Supabase y actualiza puntos/insignias en el estado
  const completeSection = useCallback(
    async (lessonId: number, section: SectionKind, correct: number, total: number) => {
      const result = await api.completeSection(lessonId, section, correct, total);
      dispatch({ type: 'SECTION_DONE', key: progressKey(lessonId, section), score: Math.min(correct, total), result });
      return result;
    },
    [],
  );

  const applySessionResult = useCallback((result: SessionResult) => {
    dispatch({ type: 'SESSION_DONE', result });
    if (result.game) setGame(result.game);
  }, []);
  const addXp = useCallback((xp: number) => dispatch({ type: 'XP_ADDED', xp }), []);

  const setPrefs = useCallback(async (prefs: Partial<StudyPrefs>) => {
    dispatch({ type: 'PREFS', prefs });
    await updatePreferences({
      dailyNewCards: prefs.dailyNewCards as 10 | 20 | 30 | 50 | undefined,
      showIpa: prefs.showIpa,
      currentLevel: prefs.currentLevel ?? undefined,
      dailyReviewLimit: prefs.dailyReviewLimit === undefined ? undefined : (prefs.dailyReviewLimit ?? 0),
    });
    if (prefs.dailyReviewLimit !== undefined) refreshReviewCounts();
  }, [refreshReviewCounts]);

  const dismissBadge = useCallback(() => dispatch({ type: 'DISMISS_BADGE' }), []);
  const showAchievements = useCallback((badges: Achievement[] | null | undefined) => {
    if (badges?.length) dispatch({ type: 'BADGES', badges });
  }, []);

  const setInterfaceLanguage = useCallback(async (lang: InterfaceLanguage) => {
    await chooseInterfaceLanguage(lang); // la UI cambia ya; las cachés usan el nuevo idioma
    if (userId) {
      await updatePreferences({ interfaceLanguage: lang }).catch(() => {});
      refreshReviewCounts();
      refreshGame();
      refresh().catch(() => {}); // insignias y perfil en el idioma nuevo
    }
  }, [userId, refreshReviewCounts, refreshGame, refresh]);

  const value = useMemo(
    // Sin sesión no hay estado de juego (se deriva, sin efectos en cascada)
    () => ({ ...state, refresh, completeSection, applySessionResult, addXp, setPrefs, refreshReviewCounts, dismissBadge, showAchievements, game: userId ? game : null, refreshGame, setGame, setInterfaceLanguage }),
    [state, refresh, completeSection, applySessionResult, addXp, setPrefs, refreshReviewCounts, dismissBadge, showAchievements, game, userId, refreshGame, setInterfaceLanguage],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame debe usarse dentro de <GameProvider>');
  return ctx;
}
