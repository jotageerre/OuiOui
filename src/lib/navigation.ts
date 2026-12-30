// Abrir un nodo de la ruta según su tipo:
//   gramática → explicación y luego práctica · Écrire / Parler → su pantalla · resto → sesión
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { t } from '@/i18n/core';
import { getSpeakingPromptForNode, getWritingPromptForNode } from './study';
import type { NodeKind } from './types';

interface OpenableNode {
  id: number;
  kind: NodeKind;
  title: string;
  grammar_topic_id: number | null;
}

export async function openNode(node: OpenableNode) {
  if (node.kind === 'grammar' && node.grammar_topic_id) {
    router.push({ pathname: '/grammar/[id]', params: { id: String(node.grammar_topic_id), nodeId: String(node.id) } });
    return;
  }
  if (node.kind === 'writing' || node.kind === 'speaking') {
    try {
      const promptId = node.kind === 'writing' ? await getWritingPromptForNode(node.id) : await getSpeakingPromptForNode(node.id);
      if (!promptId) throw new Error(t('errors.activityNoPrompt'));
      router.push({
        pathname: node.kind === 'writing' ? '/writing/[id]' : '/speaking/[id]',
        params: { id: String(promptId), nodeId: String(node.id) },
      });
    } catch (e) {
      Alert.alert(t('errors.openActivityTitle'), (e as Error).message);
    }
    return;
  }
  router.push({ pathname: '/session', params: { nodeId: String(node.id), title: node.title } });
}

/** Práctica libre de un tema de gramática (p. ej. desde "Mis errores" o "Te recomendamos repasar"). */
export function practiceTopic(topicId: number, title: string) {
  router.push({ pathname: '/session', params: { topicId: String(topicId), title: t('path.practiceTitle', { title }) } });
}
