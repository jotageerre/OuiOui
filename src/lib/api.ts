// Todas las consultas a Supabase. Las pantallas solo llaman a estas funciones.
import { localizeRow, type I18nColumn } from '@/i18n/content';
import type { Session } from '@supabase/supabase-js';
import { getInterfaceLanguage } from '@/i18n/core';
import { passwordResetRequest } from './recovery';
import { getRecoveryRedirectUrl } from './recovery-redirect';
import { supabase } from './supabase';
import type {
  Achievement,
  AudioExercise,
  AudioQuestion,
  CompleteSectionResult,
  DayPoints,
  GrammarSection,
  Lesson,
  LessonProgress,
  Level,
  Profile,
  SectionKind,
  VocabularyExercise,
  VocabularyItem,
} from './types';

// Devuelve los datos o lanza el error de Supabase (evita repetir el if en cada función)
function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

// Baraja una copia del array (Fisher–Yates)
function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- Auth

/**
 * Registra un usuario en Supabase Auth. El trigger de la BD crea su perfil.
 * @returns la sesión, o null si el proyecto exige confirmar el email.
 */
export async function signUpUser(email: string, password: string, username: string): Promise<Session | null> {
  // El idioma elegido en el primer arranque viaja en los metadatos: el trigger lo guarda en el perfil
  const { data, error } = await supabase.auth.signUp({
    email, password, options: { data: { username, interface_language: getInterfaceLanguage() } },
  });
  if (error) throw error; // la pantalla lo traduce con authErrorMessage (sin revelar si el email existe)
  return data.session;
}

/** Inicia sesión con email y contraseña. @returns la sesión activa. */
export async function loginUser(email: string, password: string): Promise<Session> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

/**
 * «He olvidado mi contraseña»: envía el enlace de recuperación (la respuesta es la misma exista o no la cuenta).
 * La URL de vuelta se calcula en un único sitio (getRecoveryRedirectUrl) y siempre lleva /reset-password.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { email: to, options } = passwordResetRequest(email, getRecoveryRedirectUrl());
  // Diagnóstico en desarrollo: solo la URL de vuelta (no contiene ningún token)
  if (__DEV__) console.log('[recovery] redirectTo:', options.redirectTo);
  const { error } = await supabase.auth.resetPasswordForEmail(to, options);
  if (error) throw error;
}

/** Cierra la sesión (AuthContext detecta el cambio y vuelve al login). */
export async function logoutUser(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

/** Perfil del usuario: nombre, puntos totales y preferencias de estudio. */
export async function getProfile(userId: string): Promise<Profile> {
  return unwrap(
    await supabase
      .from('profiles')
      .select('id, username, total_points, daily_new_cards, show_ipa, current_level, timezone, daily_review_limit, interface_language')
      .eq('id', userId)
      .single(),
  );
}

// ----------------------------------------------------------- Contenido

/** Lecciones agrupadas por nivel: { A2: [...], B1: [...], B2: [...] }. */
export async function getLessonsByLevel(): Promise<Record<Level, Lesson[]>> {
  const lessons = unwrap<(Lesson & { i18n?: I18nColumn })[]>(await supabase.from('lessons').select('*').order('level').order('position'))
    .map((l) => localizeRow(l, ['description']) as Lesson);
  const grouped: Record<Level, Lesson[]> = { A2: [], B1: [], B2: [], C1: [] };
  lessons.forEach((lesson) => grouped[lesson.level].push(lesson));
  return grouped;
}

/** Una lección concreta (para el título de la pantalla). */
export async function getLesson(lessonId: number): Promise<Lesson> {
  return localizeRow(unwrap<Lesson & { i18n?: I18nColumn }>(await supabase.from('lessons').select('*').eq('id', lessonId).single()), [
    'description',
  ]) as Lesson;
}

/**
 * Ejercicios de tarjetas de una lección. Cada palabra genera un ejercicio:
 * se muestra en español y hay que elegir la tarjeta francesa correcta
 * entre `optionsCount` opciones (las incorrectas salen de la misma lección).
 */
export async function getVocabularyExercises(lessonId: number, optionsCount = 4): Promise<VocabularyExercise[]> {
  const items = unwrap<VocabularyItem[]>(
    await supabase.from('vocabulary_items').select('id, word_fr, translation_es, example_fr, i18n').eq('lesson_id', lessonId),
  ).map((i) => localizeRow(i as VocabularyItem & { i18n?: I18nColumn }, ['translation_es']) as VocabularyItem);
  return shuffle(items).map((item) => {
    const distractors = shuffle(items.filter((i) => i.id !== item.id))
      .slice(0, optionsCount - 1)
      .map((i) => i.word_fr);
    const options = shuffle([item.word_fr, ...distractors]);
    return {
      id: item.id,
      prompt: item.translation_es,
      options,
      correctIndex: options.indexOf(item.word_fr),
      example: item.example_fr,
    };
  });
}

/** Audios de una lección con sus preguntas de opción múltiple anidadas. */
export async function getAudioExercises(lessonId: number): Promise<AudioExercise[]> {
  type Row = Omit<AudioExercise, 'audio_questions'> & { audio_questions: (AudioQuestion & { i18n?: I18nColumn })[] };
  const rows = unwrap<Row[]>(
    await supabase
      .from('audio_exercises')
      .select('id, title, audio_url, transcript, audio_questions(id, question, options, correct_index, i18n)')
      .eq('lesson_id', lessonId)
      .order('id')
      .order('id', { referencedTable: 'audio_questions' }),
  );
  return rows.map((a) => ({ ...a, audio_questions: a.audio_questions.map((q) => localizeRow(q, ['question', 'options']) as AudioQuestion) }));
}

/** Explicaciones de gramática con ejemplos. */
export async function getGrammarSections(lessonId: number): Promise<GrammarSection[]> {
  const rows = unwrap<(GrammarSection & { i18n?: I18nColumn })[]>(
    await supabase
      .from('grammar_sections')
      .select('id, title, explanation, examples, i18n')
      .eq('lesson_id', lessonId)
      .order('position'),
  );
  return rows.map((g) => localizeRow(g, ['title', 'explanation', 'examples']) as GrammarSection);
}

// ------------------------------------------------------- Gamificación

/** Mejor resultado del usuario en cada sección (RLS filtra por usuario). */
export async function getLessonProgress(): Promise<LessonProgress[]> {
  return unwrap(await supabase.from('lesson_progress').select('lesson_id, section, score'));
}

/**
 * Guarda el resultado de una sección. El servidor calcula los puntos
 * (10 por acierto nuevo) y devuelve las insignias recién desbloqueadas.
 */
export async function completeSection(
  lessonId: number,
  section: SectionKind,
  correct: number,
  total: number,
): Promise<CompleteSectionResult> {
  return unwrap(
    await supabase.rpc('complete_section', {
      p_lesson_id: lessonId,
      p_section: section,
      p_correct: correct,
      p_total: total,
    }),
  );
}

/** Catálogo completo de insignias. */
export async function getAchievements(): Promise<Achievement[]> {
  const rows = unwrap<(Achievement & { i18n?: I18nColumn })[]>(await supabase.from('achievements').select('*').order('threshold'));
  return rows.map((a) => localizeRow(a, ['description']) as Achievement);
}

/** Ids de las insignias que el usuario ya tiene. */
export async function getUnlockedAchievementIds(): Promise<string[]> {
  const rows = unwrap<{ achievement_id: string }[]>(await supabase.from('user_achievements').select('achievement_id'));
  return rows.map((r) => r.achievement_id);
}

/** Puntos por día de la semana actual (7 elementos, lunes → domingo). */
export async function getWeeklyProgress(): Promise<DayPoints[]> {
  return unwrap(await supabase.rpc('weekly_progress'));
}
