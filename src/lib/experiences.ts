// Missions, Histoires, Français réel y laboratorio de pronunciación (motores declarativos en el servidor).
import { supabase } from './supabase';
import type { Achievement, SessionStart } from './types';
import type { Skill } from './progress';

export type MissionStepType = 'exercises' | 'speaking' | 'writing' | 'conversation' | 'decision';
export type MissionKind = 'mission' | 'scenario';

export interface MissionSummary {
  id: number;
  slug: string;
  level: 'A2' | 'B1' | 'B2' | 'C1';
  icon: string;
  xp_reward: number;
  skills: Skill[];
  title_fr: string;
  description: string;
  steps: number;
  done_steps: number;
  status: 'in_progress' | 'completed' | null;
  completed_once: boolean;
  recommended: boolean;
  kind?: MissionKind;
}

export interface MissionStep {
  index: number;
  type: MissionStepType;
  skill: Skill;
  title: string;
  /** not_applicable (V2): otra rama, otra variante o nada que recuperar: no hace falta para terminar */
  status: 'pending' | 'done' | 'skipped' | 'not_applicable';
  score: number | null;
  /** V2: true se juega · false no aplica · null depende de una decisión o un resultado pendiente */
  applies?: boolean | null;
  /** V2: paso de recuperación (solo aparece si el paso anterior salió flojo) */
  recovery?: boolean;
  /** V2: paso de una rama (depende de una decisión o de la variante) */
  branch?: boolean;
  exercise_count: number | null;
  speaking_prompt_id: number | null;
  writing_prompt_id: number | null;
  scenario_id: number | null;
  variant: string | null;
  /** Escenarios: texto de la situación antes del paso */
  narration?: string | null;
  /** Escenarios: paso de decisión */
  decision?: {
    key: string; prompt_fr: string; chosen: string | null; options: { key: string; fr: string; label: string }[];
    /** V2: lo que pasa tras la opción elegida */
    consequence?: string | null;
  } | null;
}

/** Contexto persistente de un escenario (lo que el servidor guarda en mission_progress.context). */
export interface ScenarioContext {
  decisions: Record<string, { option: string; fr: string; fact?: string }>;
  facts: Record<string, string>;
  vocabulary_used: string[];
  words: import('./personal').VocabItem[];
}

export interface MissionDetail extends Omit<MissionSummary, 'steps' | 'done_steps' | 'recommended' | 'completed_once'> {
  context: string;
  attempts: number;
  started_at: string;
  completed_at: string | null;
  results: {
    skills: Partial<Record<Skill, number>>;
    to_review: { concept: string; label: string }[];
    xp: number;
    /** Familia trabajada (p. ej. «Dar consejos») si hay ≥ 3 evidencias en la misión. */
    focus?: { family: string; label: string; score: number; evidence: number } | null;
    /** Estructuras bien usadas en las actividades de la misión. */
    structures?: { key: string; label: string }[];
    new_achievements?: Achievement[];
  } | null;
  steps: MissionStep[];
  kind?: MissionKind;
  scenario?: ScenarioContext | null;
  /** V2: variante del intento (cambia al reintentar) */
  variant?: { key: string; label: string; count: number } | null;
}

export interface StorySummary {
  id: number;
  slug: string;
  level: string;
  icon: string;
  title_fr: string;
  description: string;
  xp_reward: number;
  started: boolean;
  completed_once: boolean;
}

export interface StoryNode {
  text_fr: string;
  translation?: string;
  tts: boolean;
  end: boolean;
  ending?: string;
  choices?: { fr: string; label: string }[];
  question?: { prompt: string; options: string[]; skill: string };
}

export interface StoryState {
  id: number;
  title_fr: string;
  level: string;
  description: string;
  node_id: string;
  node: StoryNode;
  answered: boolean;
  steps: number;
  completed_once: boolean;
  xp?: number;
}

export interface RealItem {
  id: number;
  slug: string;
  level: string;
  kind: 'news' | 'text' | 'situation' | 'dialogue' | 'culture';
  title_fr: string;
  summary: string;
  body_fr: string | null;
  tts: boolean;
  skills: Skill[];
  vocabulary: { fr: string; meaning: string }[] | null;
  questions: number;
  done: boolean;
}

export interface PronunciationItem {
  id: number;
  level: string;
  target_text: string;
  instruction: string;
  attempts: number;
  best: number | null;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const getMissions = () => rpc<MissionSummary[]>('get_missions');
/** Abre la misión: el servidor detecta los pasos hechos (actividad real) y la completa si toca. */
export const openMission = (id: number) => rpc<MissionDetail>('open_mission', { p_mission: id });
export const restartMission = (id: number) => rpc<MissionDetail>('restart_mission', { p_mission: id });
export const skipMissionStep = (id: number, step: number) => rpc<MissionDetail>('skip_mission_step', { p_mission: id, p_step: step });
export const startMissionStep = (id: number, step: number) => rpc<SessionStart>('start_mission_step', { p_mission: id, p_step: step });

export const getStories = () => rpc<StorySummary[]>('get_stories');
export const getStory = (id: number, restart = false) => rpc<StoryState>('get_story', { p_story: id, p_restart: restart });
export const storyChoose = (id: number, choice: number) => rpc<StoryState>('story_choose', { p_story: id, p_choice: choice });
export const storyAnswer = (id: number, index: number) =>
  rpc<{ correct: boolean; answer: number; explanation: string }>('story_answer', { p_story: id, p_index: index });

export const getRealContent = () => rpc<RealItem[]>('get_real_content');
export const getRealItem = async (id: number) => (await rpc<RealItem[]>('get_real_content', { p_id: id }))[0] ?? null;
export const startContentSession = (id: number) => rpc<SessionStart>('start_content_session', { p_id: id });

export const getPronunciationLab = () =>
  rpc<{ category: 'u_ou' | 'e_e' | 'nasales' | 'r' | 'liaison' | 'frases'; items: PronunciationItem[] }[]>('get_pronunciation_lab');

/** Paso de decisión de un escenario: la opción queda en el contexto (y la conversación la conocerá). */
export const scenarioDecide = (missionId: number, step: number, option: string) =>
  rpc<MissionDetail>('scenario_decide', { p_mission: missionId, p_step: step, p_option: option });
