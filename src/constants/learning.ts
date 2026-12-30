// Identidad visual de los tipos de nodo y de ejercicio
import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { ErrorCategory, Rating, SpeakingKind } from '@/lib/study-types';
import type { ExerciseType, NodeKind, Skill } from '@/lib/types';
import { t } from '@/i18n/core';
import { colors } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const nodeKinds: Record<NodeKind, { label: string; icon: IconName; color: string }> = {
  lesson: { get label() { return t('learning.node.lesson'); }, icon: 'star-four-points', color: colors.primary },
  vocabulary: { get label() { return t('learning.node.vocabulary'); }, icon: 'cards-outline', color: colors.sky },
  grammar: { get label() { return t('learning.node.grammar'); }, icon: 'book-open-variant', color: colors.primaryDark },
  audio: { get label() { return t('learning.node.audio'); }, icon: 'headphones', color: '#7C3AED' },
  practice: { get label() { return t('learning.node.practice'); }, icon: 'pencil-outline', color: colors.primary },
  story: { get label() { return t('learning.node.story'); }, icon: 'book-open-page-variant-outline', color: '#0F766E' },
  review: { get label() { return t('learning.node.review'); }, icon: 'brain', color: '#B45309' },
  exam: { get label() { return t('learning.node.exam'); }, icon: 'school-outline', color: colors.accent },
  challenge: { get label() { return t('learning.node.challenge'); }, icon: 'lightning-bolt', color: colors.accent },
  writing: { get label() { return t('learning.node.writing'); }, icon: 'fountain-pen-tip', color: '#C2410C' },
  speaking: { get label() { return t('learning.node.speaking'); }, icon: 'microphone', color: '#BE185D' },
};

export const exerciseLabels = Object.defineProperties({} as Record<ExerciseType, string>,
  Object.fromEntries(([
    'MULTIPLE_CHOICE',
    'FILL_BLANK',
    'TRANSLATION_FR_ES',
    'TRANSLATION_ES_FR',
    'LISTEN_MULTIPLE_CHOICE',
    'LISTEN_TRANSCRIBE',
    'ORDER_WORDS',
    'MATCH_PAIRS',
    'CONJUGATION',
    'ERROR_CORRECTION',
    'READING_COMPREHENSION',
    'DICTATION',
    'PRONUNCIATION',
    'AUXILIARY_CHOICE',
    'TRANSFORM_SENTENCE',
    'WRITING_SHORT',
    'SPEAKING_SHORT',
  ] as ExerciseType[]).map((k) => [k, { enumerable: true, get: () => t(`learning.exercise.${k}`) }])));

export const skillLabels = Object.defineProperties({} as Record<Skill, string>,
  Object.fromEntries(([
    'vocabulary',
    'grammar',
    'listening',
    'reading',
    'translation',
    'writing',
    'speaking',
  ] as Skill[]).map((k) => [k, { enumerable: true, get: () => t(`learning.skill.${k}`) }])));

export const errorCategoryLabels: Record<ErrorCategory, { label: string; icon: IconName }> = {
  grammar: { get label() { return t('learning.skill.grammar'); }, icon: 'book-open-variant' },
  vocabulary: { get label() { return t('learning.skill.vocabulary'); }, icon: 'cards-outline' },
  listening: { get label() { return t('learning.skill.listening'); }, icon: 'headphones' },
  translation: { get label() { return t('learning.skill.translation'); }, icon: 'swap-horizontal' },
  writing: { get label() { return t('learning.skill.writing'); }, icon: 'fountain-pen-tip' },
  speaking: { get label() { return t('learning.skill.speaking'); }, icon: 'microphone' },
};

export const speakingKinds: Record<SpeakingKind, { label: string; icon: IconName; description: string }> = {
  repeat: { get label() { return t('learning.speakingKind.repeat'); }, icon: 'repeat', get description() { return t('learning.speakingKind.repeatDesc'); } },
  answer: { get label() { return t('learning.speakingKind.answer'); }, icon: 'chat-question-outline', get description() { return t('learning.speakingKind.answerDesc'); } },
  situation: { get label() { return t('learning.speakingKind.situation'); }, icon: 'account-voice', get description() { return t('learning.speakingKind.situationDesc'); } },
};

// Botones del repaso espaciado (FSRS). Hard = la recordaste, pero con mucho esfuerzo.
export const ratingButtons: { rating: Rating; label: string; hint: string; color: string; edge: string }[] = [
  { rating: 1, get label() { return t('learning.rating.again'); }, get hint() { return t('learning.rating.againHint'); }, color: colors.error, edge: '#991B1B' },
  { rating: 2, get label() { return t('learning.rating.hard'); }, get hint() { return t('learning.rating.hardHint'); }, color: colors.caution, edge: '#7C3A06' },
  { rating: 3, get label() { return t('learning.rating.good'); }, get hint() { return t('learning.rating.goodHint'); }, color: colors.success, edge: '#15803D' },
  { rating: 4, get label() { return t('learning.rating.easy'); }, get hint() { return t('learning.rating.easyHint'); }, color: colors.primary, edge: colors.primaryDark },
];

// Porcentaje mínimo de aciertos para superar un nodo (igual que en finish_session)
export const PASS_PERCENT = 60;
