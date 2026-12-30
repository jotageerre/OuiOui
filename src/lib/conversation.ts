// Conversation (Practicar): escenarios curados + personaje con IA en el servidor.
import { File } from 'expo-file-system';
import { AiError, invokeAi, invokeAiForm } from './ai';
import { supabase } from './supabase';
import type { Level } from './types';

export const CONVERSATION_MAX_CHARS = 400;

export interface Scenario {
  id: number;
  slug: string;
  title_fr: string;
  title_es: string;
  icon: string;
  user_role_es: string;
  goal_es: string;
  expressions: string[];
  /** Encaja con el objetivo del alumno (sale primero) */
  recommended?: boolean;
}

export interface ConversationMessage {
  id: number;
  role: 'user' | 'assistant' | 'tip' | 'help';
  content: string;
}

export interface SummaryError {
  original: string;
  correction: string;
  explanation_es: string;
}

export interface SummaryWord {
  french: string;
  spanish: string;
  ipa: string;
  example_fr: string;
  example_es: string;
}

export interface ConversationSummary {
  did_well: string[];
  to_improve: SummaryError[];
  new_vocabulary: SummaryWord[];
  useful_expressions: { fr: string; es: string }[];
  overall_es: string;
}

export interface ConversationDetail {
  id: string;
  level: Level;
  mode: 'text' | 'voice';
  status: 'active' | 'finished' | 'abandoned';
  user_turns: number;
  summary: ConversationSummary | null;
  added_words: number[];
  scenario: Scenario;
  /** Situación concreta de esta conversación (reserva, alergia, cuenta…), con el objetivo en la lengua de apoyo */
  situation: { key: string; goal: string } | null;
  support_language: 'es' | 'en';
  messages: ConversationMessage[];
}

export interface TurnResult {
  reply_fr: string;
  /** Qué ha dicho el personaje, en la lengua de apoyo */
  help?: string | null;
  tip: { text_es: string; example_fr: string } | null;
  transcript: string | null;
  user_turns: number;
  max_turns: number;
  xp: number;
  empty?: boolean;
  message?: string;
}

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('Respuesta vacía del servidor');
  return data;
}

export async function getScenarios(): Promise<Scenario[]> {
  return unwrap(await supabase.rpc('get_conversation_scenarios'));
}

export async function getConversation(id: string): Promise<ConversationDetail> {
  return unwrap(await supabase.rpc('get_conversation', { p_id: id }));
}

export async function getConversationHistory(): Promise<{ id: string; level: Level; status: string; user_turns: number; created_at: string; title_fr: string; icon: string }[]> {
  return unwrap(await supabase.rpc('get_conversation_history', { p_limit: 20 }));
}

export function startConversation(input: { scenarioId: number; level: Level; mode: 'text' | 'voice'; variant?: string; missionId?: number }) {
  return invokeAi<{ conversation_id: string; opener: string; max_turns: number }>('conversation', {
    action: 'start', scenario_id: input.scenarioId, level: input.level, mode: input.mode,
    ...(input.variant ? { variant: input.variant } : {}),
    // Conversación de un escenario: el servidor añade su contexto compacto (decisiones, lo ya dicho)
    ...(input.missionId ? { mission_id: input.missionId } : {}),
  });
}

export function sendText(conversationId: string, text: string) {
  return invokeAi<TurnResult>('conversation', { action: 'reply', conversation_id: conversationId, text });
}

export async function sendAudio(conversationId: string, uri: string): Promise<TurnResult> {
  const audio = new File(uri);
  if (!audio.exists) throw new AiError('invalid_input');
  return invokeAiForm<TurnResult>('conversation', () => {
    const form = new FormData();
    form.append('action', 'reply_audio');
    form.append('conversation_id', conversationId);
    form.append('audio', audio as unknown as Blob, 'respuesta.m4a');
    return form;
  });
}

export function finishConversation(conversationId: string) {
  return invokeAi<{ summary: ConversationSummary | null; xp?: number }>('conversation', { action: 'finish', conversation_id: conversationId });
}

/** «Ajouter à mon vocabulaire»: añade la palabra al mazo «Mes conversations». */
export async function addConversationWord(conversationId: string, index: number): Promise<{ added: boolean; already?: boolean }> {
  return unwrap(await supabase.rpc('add_conversation_word', { p_conversation_id: conversationId, p_index: index }));
}
