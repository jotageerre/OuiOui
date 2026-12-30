// RESSOURCES: biblioteca de recursos externos con filtros por nivel y competencia, favoritos y consejos de uso.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '@/components/kit';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { filterResources, isOpenable, RESOURCES, SECTIONS, SKILLS, type Resource, type ResourceFilter } from '@/content/resources';
import { useI18n } from '@/i18n';
import { loadFavoriteResources, toggleFavoriteResource } from '@/lib/resources-favorites';
import type { Level } from '@/lib/types';

const LEVELS: Level[] = ['A2', 'B1', 'B2', 'C1'];

export default function ResourcesScreen() {
  const { t } = useI18n();
  const { session } = useAuth();
  const userId = session?.user.id ?? 'anon';
  const [filter, setFilter] = useState<ResourceFilter>({ level: null, skill: null, section: null, onlyFavorites: false });
  const [favs, setFavs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { loadFavoriteResources(userId).then(setFavs); }, [userId]);

  const visible = useMemo(() => filterResources(RESOURCES, filter, favs), [filter, favs]);

  async function open(r: Resource) {
    setError(null);
    if (!isOpenable(r.openUrl)) return setError(t('preBeta.resources.openFailed'));
    try { await Linking.openURL(r.openUrl); } catch { setError(t('preBeta.resources.openFailed')); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>{t('preBeta.resources.disclaimer')}</Text>

      <Text style={styles.label}>{t('preBeta.resources.level')}</Text>
      <View style={styles.wrap}>
        <Chip label={t('preBeta.resources.all')} selected={!filter.level} onPress={() => setFilter({ ...filter, level: null })} />
        {LEVELS.map((l) => <Chip key={l} label={l} selected={filter.level === l} onPress={() => setFilter({ ...filter, level: l })} />)}
      </View>
      <Text style={styles.label}>{t('preBeta.resources.skill')}</Text>
      <View style={styles.wrap}>
        <Chip label={t('preBeta.resources.all')} selected={!filter.skill} onPress={() => setFilter({ ...filter, skill: null })} />
        {SKILLS.map((s) => <Chip key={s} label={t(`preBeta.resources.skills.${s}` as 'preBeta.resources.skills.oral')} selected={filter.skill === s} onPress={() => setFilter({ ...filter, skill: s })} />)}
      </View>
      <View style={styles.wrap}>
        <Chip label={t('preBeta.resources.onlyFavorites')} icon="star" selected={filter.onlyFavorites} onPress={() => setFilter({ ...filter, onlyFavorites: !filter.onlyFavorites })} />
      </View>
      {error && <Text style={styles.warn} accessibilityRole="alert">{error}</Text>}

      {SECTIONS.map((section) => {
        const items = visible.filter((r) => r.section === section);
        if (!items.length) return null;
        return (
          <View key={section} style={{ gap: 10 }}>
            <Text style={styles.h} accessibilityRole="header">{t(`preBeta.resources.sections.${section}` as 'preBeta.resources.sections.oral')}</Text>
            {items.map((r) => {
              const isFav = favs.includes(r.id);
              return (
                <Card key={r.id} style={{ gap: 8 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.name}>{r.name}</Text>
                    <Pressable onPress={async () => setFavs(await toggleFavoriteResource(userId, r.id))} hitSlop={8} style={styles.iconBtn} accessibilityRole="button"
                      accessibilityState={{ selected: isFav }} accessibilityLabel={isFav ? t('preBeta.resources.unfavorite', { name: r.name }) : t('preBeta.resources.favorite', { name: r.name })}>
                      <MaterialCommunityIcons name={isFav ? 'star' : 'star-outline'} size={26} color={isFav ? colors.gold : colors.muted} />
                    </Pressable>
                  </View>
                  <View style={styles.wrap}>
                    <Text style={styles.badge}>{r.contentType}</Text>
                    <Text style={styles.badge}>{t('preBeta.resources.levels')}: {r.levels.join(' · ')}</Text>
                    <Text style={styles.badge}>{t('preBeta.resources.accessLabel')}: {t(`preBeta.resources.access.${r.access}` as 'preBeta.resources.access.free')}</Text>
                  </View>
                  <Text style={styles.body}>{r.description}</Text>
                  <Text style={styles.muted}>{r.accessNote}</Text>
                  <View style={styles.wrap}>
                    {r.skills.map((s) => <Text key={s} style={styles.skill}>{t(`preBeta.resources.skills.${s}` as 'preBeta.resources.skills.oral')}</Text>)}
                  </View>
                  <Text style={styles.label}>{t('preBeta.resources.tips')}</Text>
                  {r.tips.map((tip, i) => <Text key={i} style={styles.body}>• {tip}</Text>)}
                  {r.transcripts && <Text style={styles.muted}>{t('preBeta.resources.transcripts')}: {r.transcripts}</Text>}
                  <Text style={styles.small}>
                    {r.linkCheck.status === 200
                      ? t('preBeta.resources.linkChecked', { date: r.linkCheck.date, status: 200, note: r.linkCheck.note })
                      : t('preBeta.resources.linkUnverified', { date: r.linkCheck.date, note: r.linkCheck.note })}
                  </Text>
                  <Button title={t('preBeta.resources.open', { name: r.name })} icon="open-in-new" onPress={() => open(r)} />
                </Card>
              );
            })}
          </View>
        );
      })}
      {visible.length === 0 && <Text style={styles.muted}>{t('preBeta.resources.noResults')}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  h: { fontWeight: '900', fontSize: 18, color: colors.text },
  label: { fontWeight: '800', color: colors.text, fontSize: 14 },
  body: { color: colors.text, lineHeight: 21 },
  muted: { color: colors.muted, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  warn: { color: colors.warning, backgroundColor: colors.warningBg, padding: 12, borderRadius: radius, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, fontSize: 20, fontWeight: '900', color: colors.primaryDark },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { backgroundColor: colors.selected, color: colors.primaryDark, fontWeight: '800', fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  skill: { borderWidth: 1, borderColor: colors.border, color: colors.muted, fontWeight: '700', fontSize: 12, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
});
