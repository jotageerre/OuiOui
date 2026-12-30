// API de la ruta de aprendizaje y del motor de ejercicios.
// Toda la lógica sensible (desbloqueo, corrección, XP) se ejecuta en
// Supabase; la app solo llama a estas funciones y pinta el resultado.
import { localizeRow, type I18nColumn } from '@/i18n/content';
import { onInterfaceLanguageChange } from '@/i18n/core';
import { supabase } from './supabase';
import type {
  AnswerFeedback,
  AnswerPayload,
  GrammarTopic,
  Level,
  LevelPath,
  LevelSummary,
  SessionResult,
  SessionStart,
} from './types';

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('Respuesta vacía del servidor');
  return data;
}

// ------------------------------------------------------------- caché
// Mantiene visible el último dato cargado mientras se refresca en segundo plano
const pathCache = new Map<Level, LevelPath>();
let homeCache: LevelSummary[] | null = null;
const topicCache = new Map<number, GrammarTopic>();

export const getCachedPath = (level: Level) => pathCache.get(level) ?? null;
export const getCachedHome = () => homeCache;

// Al cambiar el idioma de interfaz, la ruta y la gramática se vuelven a pedir localizadas
onInterfaceLanguageChange(() => {
  pathCache.clear();
  topicCache.clear();
  homeCache = null;
});

/** Vacía la caché de progreso (al cerrar sesión). */
export function clearLearningCache() {
  pathCache.clear();
  homeCache = null;
}

// ------------------------------------------------------------- ruta

/** Ruta completa de un nivel con el estado de cada nodo para el usuario. */
export async function getLevelPath(level: Level): Promise<LevelPath> {
  const path = unwrap<LevelPath>(await supabase.rpc('get_level_path', { p_level: level }));
  pathCache.set(level, path);
  return path;
}

/** Progreso por nivel y siguiente nodo recomendado (para Home). */
export async function getHomeSummary(): Promise<LevelSummary[]> {
  const summary = unwrap<LevelSummary[]>(await supabase.rpc('get_home_summary'));
  homeCache = summary;
  return summary;
}

// -------------------------------------------------------- gramática

/** Tema de gramática completo (explicación, regla, ejemplos, excepciones, errores). */
export async function getGrammarTopic(topicId: number): Promise<GrammarTopic> {
  const cached = topicCache.get(topicId);
  if (cached) return cached;
  const row = unwrap<GrammarTopic & { i18n?: I18nColumn }>(await supabase.from('grammar_topics').select('*').eq('id', topicId).single());
  const topic = localizeRow(row, ['title', 'summary', 'rule', 'examples', 'exceptions', 'common_mistakes']) as GrammarTopic;
  topicCache.set(topicId, topic);
  return topic;
}

/** Tema asociado a una sección de gramática de las lecciones clásicas (o null). */
export async function getTopicIdForLegacySection(sectionId: number): Promise<number | null> {
  const { data, error } = await supabase
    .from('grammar_topics')
    .select('id')
    .eq('legacy_grammar_section_id', sectionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

// ---------------------------------------------------------- sesiones

/** Empieza una sesión de un nodo de la ruta. El servidor elige los ejercicios. */
export async function startNodeSession(nodeId: number): Promise<SessionStart> {
  return unwrap(await supabase.rpc('start_session', { p_node_id: nodeId }));
}

/** Empieza una práctica libre de un tema de gramática ("Practicar otra vez"). */
export async function startTopicPractice(topicId: number): Promise<SessionStart> {
  return unwrap(await supabase.rpc('start_session', { p_topic_id: topicId }));
}

/** «Recuperar vidas»: repaso de fallos recientes. Aprobarlo devuelve 1 vida. */
export async function startHeartRecovery(): Promise<SessionStart> {
  return unwrap(await supabase.rpc('start_heart_recovery'));
}

/** Envía una respuesta. El servidor la corrige y devuelve el feedback. */
export async function submitAnswer(sessionId: string, exerciseId: number, answer: AnswerPayload): Promise<AnswerFeedback> {
  return unwrap(
    await supabase.rpc('submit_answer', { p_session_id: sessionId, p_exercise_id: exerciseId, p_answer: answer }),
  );
}

/** Cierra la sesión: nota, XP, estado del nodo e insignias nuevas. */
export async function finishSession(sessionId: string): Promise<SessionResult> {
  return unwrap(await supabase.rpc('finish_session', { p_session_id: sessionId }));
}
