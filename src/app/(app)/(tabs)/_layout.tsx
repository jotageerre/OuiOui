// Navegación principal: Ruta · Vocabulario · Repasar · Practicar · Perfil
import { Tabs } from 'expo-router';
import { TabBar } from '@/components/TabBar';
import { colors } from '@/constants/theme';
import { useI18n } from '@/i18n';

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.tabs.index') }} />
      <Tabs.Screen name="vocabulary" options={{ title: t('nav.tabs.vocabulary') }} />
      <Tabs.Screen name="review" options={{ title: t('nav.tabs.review') }} />
      <Tabs.Screen name="practice" options={{ title: t('nav.tabs.practice') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.tabs.profile') }} />
    </Tabs>
  );
}
