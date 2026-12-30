// API de Home, Perfil, preferencias, errores, Écrire, Parler y "Pratiquer plus"
import { localizeRow, type I18nColumn } from '@/i18n/content';
import { File } from 'expo-file-system';
import { t } from '@/i18n/core';
import { AiError, invokeAi, invokeAiForm } from './ai';
import * as cache from './cache';
import type {
  AudioDetail, AudioHistoryItem, ErrorOverviewItem, HomeData, ProfileStats, SpeakingDraft, SpeakingPrompt, SpeakingResult, SubmitWritingResult, WritingEvaluation,
  WritingHistoryItem, WritingPrompt, WritingSubmission,
} from './study-types';
import { supabase } from './supabase';
import type { Achievement, Level } from './types';

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('Respuesta vacía del servidor');
  return data;
}

// ------------------------------------------------------------- Home / Perfil
export async function getHome(): Promise<HomeData> {
  const home = unwrap<HomeData>(await supabase.rpc('get_home'));
  cache.write('home', home);
  return home;
}

export async function getProfileStats(): Promise<ProfileStats> {
  const stats = unwrap<ProfileStats>(await supabase.rpc('get_profile_stats'));
  cache.write('profile', stats);
  return stats;
}

export async function updatePreferences(prefs: {
  dailyNewCards?: 10 | 20 | 30 | 50;
  timezone?: string;
  showIpa?: boolean;
  currentLevel?: Level;
  /** 0 = sin límite */
  dailyReviewLimit?: 0 | 50 | 100 | 200;
  interfaceLanguage?: 'es-ES' | 'en';
}): Promise<void> {
  const { error } = await supabase.rpc('update_preferences', {
    p_daily_new_cards: prefs.dailyNewCards ?? null,
    p_timezone: prefs.timezone ?? null,
    p_show_ipa: prefs.showIpa ?? null,
    p_current_level: prefs.currentLevel ?? null,
    p_daily_review_limit: prefs.dailyReviewLimit ?? null,
    p_interface_language: prefs.interfaceLanguage ?? null,
  });
  if (error) throw new Error(error.message);
}

/** Zona horaria del dispositivo (para que la racha cuente días locales). */
export function deviceTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export async function getErrorsOverview(): Promise<ErrorOverviewItem[]> {
  return unwrap(await supabase.rpc('get_errors_overview'));
}

// ------------------------------------------------------------- Écrire
export async function getWritingPrompts(level: Level | null): Promise<WritingPrompt[]> {
  return unwrap(await supabase.rpc('get_writing_prompts', { p_level: level }));
}

/** Una consigna por id (también las de misiones, que no salen en la lista). */
export async function getWritingPrompt(id: number): Promise<WritingPrompt | null> {
  const { data, error } = await supabase.rpc('get_writing_prompt', { p_id: id });
  if (error) throw new Error(error.message);
  return (data as WritingPrompt | null) ?? null;
}

export async function getWritingPromptForNode(nodeId: number): Promise<number | null> {
  const { data } = await supabase.from('writing_prompts').select('id').eq('node_id', nodeId).maybeSingle();
  return data?.id ?? null;
}

export async function submitWriting(input: { promptId: number; text: string; nodeId?: number | null; previousId?: string | null }): Promise<SubmitWritingResult> {
  return unwrap(
    await supabase.rpc('submit_writing', {
      p_prompt_id: input.promptId,
      p_text: input.text,
      p_node_id: input.nodeId ?? null,
      p_previous_id: input.previousId ?? null,
    }),
  );
}

/** Corrige un texto con la IA. Devuelve la corrección y los logros nuevos que haya concedido el servidor. */
export async function evaluateWriting(submissionId: string): Promise<{ evaluation: WritingEvaluation; new_achievements: Achievement[] }> {
  const res = await invokeAi<{ evaluation: WritingEvaluation; new_achievements?: Achievement[] }>('evaluate-writing', { submission_id: submissionId });
  return { evaluation: res.evaluation, new_achievements: res.new_achievements ?? [] };
}

export async function getWritingSubmission(id: string): Promise<WritingSubmission> {
  return unwrap(await supabase.rpc('get_writing_submission', { p_id: id }));
}

export async function getWritingHistory(): Promise<WritingHistoryItem[]> {
  return unwrap(await supabase.rpc('get_writing_history', { p_limit: 50 }));
}

// ------------------------------------------------------------- Parler
export async function getSpeakingPrompts(level: Level | null): Promise<SpeakingPrompt[]> {
  return unwrap(await supabase.rpc('get_speaking_prompts', { p_level: level }));
}

/** Una consigna de Parler por id (también las de misiones y del laboratorio de pronunciación). */
export async function getSpeakingPrompt(id: number): Promise<SpeakingPrompt | null> {
  const { data, error } = await supabase.rpc('get_speaking_prompt', { p_id: id });
  if (error) throw new Error(error.message);
  return (data as SpeakingPrompt | null) ?? null;
}

export async function getSpeakingPromptForNode(nodeId: number): Promise<number | null> {
  const { data } = await supabase.from('speaking_prompts').select('id').eq('node_id', nodeId).order('id').limit(1).maybeSingle();
  return data?.id ?? null;
}

/** Identificador de una grabación: reenviar la MISMA grabación no vuelve a transcribirla ni a cobrarla (idempotencia). */
export const newRecordingId = () => `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Envía la grabación: transcripción y, si procede, evaluación con IA (servidor: AI Gateway). */
export async function evaluateSpeaking(input: { promptId: number; nodeId?: number | null; uri: string; requestId?: string }): Promise<SpeakingResult> {
  // expo/fetch (el fetch global en SDK 57) no admite partes { uri } en FormData:
  // el archivo se adjunta como File de expo-file-system, que sí sabe leer.
  const audio = new File(input.uri);
  if (!audio.exists) throw new AiError('invalid_input');
  return invokeAiForm<SpeakingResult>('evaluate-speaking', () => {
    const form = new FormData();
    form.append('prompt_id', String(input.promptId));
    if (input.nodeId) form.append('node_id', String(input.nodeId));
    if (input.requestId) form.append('request_id', input.requestId);
    form.append('audio', audio as unknown as Blob, 'respuesta.m4a');
    return form;
  });
}

/**
 * Parler con revisión (1/2): graba → transcribe. NO evalúa ni gasta usos de IA: devuelve un borrador de texto editable.
 * El audio solo viaja para transcribirse; no se guarda en el servidor.
 */
export async function transcribeSpeaking(input: { promptId: number; nodeId?: number | null; uri: string; requestId: string }): Promise<SpeakingDraft> {
  const audio = new File(input.uri);
  if (!audio.exists) throw new AiError('invalid_input');
  return invokeAiForm<SpeakingDraft>('evaluate-speaking', () => {
    const form = new FormData();
    form.append('mode', 'transcribe');
    form.append('prompt_id', String(input.promptId));
    if (input.nodeId) form.append('node_id', String(input.nodeId));
    form.append('request_id', input.requestId);
    form.append('audio', audio as unknown as Blob, 'respuesta.m4a');
    return form;
  });
}

/** Parler con revisión (2/2): evalúa el texto que el alumno ha confirmado (gasta 1 uso de IA; el identificador es el del borrador). */
export async function evaluateSpeakingDraft(draftId: string, text: string): Promise<SpeakingResult> {
  return invokeAi<SpeakingResult>('evaluate-speaking', { mode: 'evaluate', draft_id: draftId, text });
}

/** «Volver a grabar»: descarta el borrador (sin error si ya no existe). */
export async function discardSpeakingDraft(draftId: string): Promise<void> {
  await supabase.rpc('discard_speaking_draft', { p_id: draftId });
}

/** «Mis audios». */
export async function getMyAudios(): Promise<AudioHistoryItem[]> {
  return unwrap(await supabase.rpc('get_my_audios', { p_limit: 50 }));
}

/** null = no existe o no es del usuario (el servidor no distingue: nadie puede saber si el id de otro existe). */
export async function getMyAudio(id: string): Promise<AudioDetail | null> {
  const { data, error } = await supabase.rpc('get_my_audio', { p_id: id });
  if (error) throw new Error(error.message);
  return (data as AudioDetail | null) ?? null;
}

/** Sin IA: guarda el intento con la autoevaluación del alumno. */
export async function recordSpeakingAttempt(input: { promptId: number; selfRating: 1 | 2 | 3; nodeId?: number | null }) {
  return unwrap<{ attempt_id: string; xp: number; node: unknown }>(
    await supabase.rpc('record_speaking_attempt', {
      p_prompt_id: input.promptId,
      p_self_rating: input.selfRating,
      p_node_id: input.nodeId ?? null,
    }),
  );
}

// ------------------------------------------------------------- Pratiquer plus
export async function getTopicPracticeStatus(topicId: number): Promise<{ total: number; generated: number; unseen: number }> {
  return unwrap(await supabase.rpc('get_topic_practice_status', { p_topic_id: topicId }));
}

/** Genera un lote nuevo con IA si quedan pocos ejercicios sin ver (si no, no llama a Grok). */
export async function generatePractice(topicId: number): Promise<{ generated: number; unseen: number }> {
  return invokeAi('generate-practice', { topic_id: topicId });
}

export async function listGrammarTopics(level: Level | null) {
  let query = supabase.from('grammar_topics').select('id, slug, level, title, summary, i18n').order('level').order('id');
  if (level) query = query.eq('level', level);
  const rows = unwrap<{ id: number; slug: string; level: Level; title: string; summary: string; i18n: I18nColumn }[]>(await query);
  return rows.map((r) => localizeRow(r, ['title', 'summary']));
}

/**
 * "Pratiquer plus": si quedan menos de 4 ejercicios sin ver del tema, pide un
 * lote nuevo a la IA. Nunca bloquea: sin IA se practica con los existentes.
 */
export async function ensureFreshPractice(topicId: number): Promise<{ generated: number; notice: string | null }> {
  try {
    const status = await getTopicPracticeStatus(topicId);
    if (status.unseen >= 4) return { generated: 0, notice: null };
    const res = await generatePractice(topicId);
    return { generated: res.generated, notice: null };
  } catch (e) {
    const notice = e instanceof AiError
      ? (e.code === 'not_configured'
        ? t('session.practiceMoreNoAi')
        : e.friendly)
      : null;
    return { generated: 0, notice };
  }
}
