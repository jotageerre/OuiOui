// LECCIÓN DE UN TIEMPO VERBAL: definición, usos, formación, raíz, terminaciones, tabla (del conjugador), excepciones,
// errores frecuentes, comparaciones, esquemas y ejercicios con respuesta explicada.
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TenseTable, Legend } from '@/components/conjugation/parts';
import { Button, Card } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { lessonById, type Diagram, type Exercise, type TenseLesson } from '@/content/tenses';
import { useI18n } from '@/i18n';
import { validateAnswer } from '@/lib/cartes/validate';
import { conjugate, findVerb, formOf, PERSON_LABELS, TENSE_NAMES } from '@/lib/conjugation/engine';
import { acceptedForms } from '@/lib/conjugation/practice';
import { playSound } from '@/lib/sound';

export default function TenseLessonScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lesson = id ? lessonById(id) : undefined;
  if (!lesson) return <View style={styles.screen}><Text style={styles.muted}>{t('preBeta.tenses.notFound')}</Text></View>;
  return <Lesson lesson={lesson} />;
}

function Lesson({ lesson }: { lesson: TenseLesson }) {
  const { t } = useI18n();
  const demoVerb = findVerb(lesson.regular[0] ?? lesson.verbs[0]);
  const openVerb = (inf: string) => router.push({ pathname: '/conjugator', params: { verb: inf } } as unknown as Href);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title} accessibilityRole="header">{lesson.title}</Text>
      <Text style={styles.badge}>{lesson.level}</Text>

      <Section title={t('preBeta.tenses.definition')}><Text style={styles.body}>{lesson.definition}</Text></Section>
      <Section title={t('preBeta.tenses.spanish')}><Text style={styles.body}>{lesson.spanish}</Text></Section>

      <Section title={t('preBeta.tenses.whenUsed')}>
        {lesson.uses.map((u) => (
          <View key={u.title} style={styles.use}>
            <Text style={styles.strong}>{u.title}</Text>
            <Text style={styles.body}>{u.text}</Text>
            <Text style={styles.fr}>{u.example.fr}</Text>
            <Text style={styles.muted}>{u.example.es}</Text>
          </View>
        ))}
      </Section>

      <Section title={t('preBeta.tenses.formula')}>
        <Text style={styles.formula}>{lesson.formula}</Text>
      </Section>
      <Section title={t('preBeta.tenses.root')}>{lesson.root.map((r, i) => <Text key={i} style={styles.body}>• {r}</Text>)}</Section>
      <Section title={t('preBeta.tenses.endings')}>{lesson.endings.map((r, i) => <Text key={i} style={styles.body}>• {r}</Text>)}</Section>

      {demoVerb && (
        <Section title={t('preBeta.tenses.table')}>
          <Legend />
          {[demoVerb, ...lesson.irregular.slice(0, 1).map((i) => findVerb(i)).filter((x): x is NonNullable<typeof x> => !!x)].map((v) => (
            <TenseTable key={v.inf} title={`${v.inf} · ${TENSE_NAMES[lesson.id]}`} cells={conjugate(v, lesson.id)} />
          ))}
        </Section>
      )}

      <Section title={t('preBeta.tenses.regular')}><VerbChips list={lesson.regular} onOpen={openVerb} /></Section>
      <Section title={t('preBeta.tenses.irregular')}><VerbChips list={lesson.irregular} onOpen={openVerb} /></Section>
      <Section title={t('preBeta.tenses.orthography')}>{lesson.orthography.map((r, i) => <Text key={i} style={styles.body}>• {r}</Text>)}</Section>

      <Section title={t('preBeta.tenses.examples')}>
        {lesson.examples.map((e, i) => (<View key={i}><Text style={styles.fr}>{e.fr}</Text><Text style={styles.muted}>{e.es}</Text></View>))}
      </Section>

      <Section title={t('preBeta.tenses.negative')}>
        <Text style={styles.fr}>{lesson.negative.fr}</Text><Text style={styles.muted}>{lesson.negative.es}</Text><Text style={styles.body}>{lesson.negative.note}</Text>
      </Section>
      <Section title={t('preBeta.tenses.interrogative')}>
        <Text style={styles.fr}>{lesson.interrogative.fr}</Text><Text style={styles.muted}>{lesson.interrogative.es}</Text><Text style={styles.body}>{lesson.interrogative.note}</Text>
      </Section>

      <Section title={t('preBeta.tenses.mistakes')}>
        {lesson.mistakes.map((m, i) => (
          <View key={i} style={styles.use}>
            <Text style={styles.wrong}>✗ {t('preBeta.tenses.wrong')}: {m.wrong}</Text>
            <Text style={styles.right}>✓ {t('preBeta.tenses.right')}: {m.right}</Text>
            <Text style={styles.body}>{m.why}</Text>
          </View>
        ))}
      </Section>

      <Section title={t('preBeta.tenses.compare')}>
        {lesson.compare.map((c, i) => (
          <View key={i} style={styles.use}>
            <Text style={styles.strong}>{TENSE_NAMES[c.with]}</Text>
            <Text style={styles.body}>{c.text}</Text>
            {c.examples.map((e, j) => (<View key={j}><Text style={styles.fr}>{e.fr}</Text><Text style={styles.muted}>{e.es}</Text></View>))}
          </View>
        ))}
      </Section>

      {lesson.diagrams.length > 0 && (
        <Section title={t('preBeta.tenses.diagrams')}>{lesson.diagrams.map((d, i) => <DiagramView key={i} d={d} nowLabel={t('preBeta.tenses.timelineNow')} />)}</Section>
      )}

      <Section title={t('preBeta.tenses.exercises')}>
        <Text style={styles.muted}>{t('preBeta.tenses.exercisesIntro')}</Text>
        {lesson.exercises.map((e) => <ExerciseView key={e.id} ex={e} />)}
      </Section>

      <Button title={t('preBeta.tenses.openVerb', { verb: lesson.verbs[0] })} icon="alphabetical-variant" onPress={() => openVerb(lesson.verbs[0])} />
      <Button title={t('preBeta.tenses.openCompare')} icon="table-column" variant="secondary" onPress={() => router.push({ pathname: '/conjugator/compare', params: { verb: lesson.verbs[0] } } as unknown as Href)} />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.h} accessibilityRole="header">{title}</Text>
      {children}
    </Card>
  );
}

function VerbChips({ list, onOpen }: { list: string[]; onOpen: (inf: string) => void }) {
  return (
    <View style={styles.chips}>
      {list.map((inf) => (
        <Text key={inf} style={styles.chip} accessibilityRole="link" onPress={() => onOpen(inf)}>{inf}</Text>
      ))}
    </View>
  );
}

function DiagramView({ d, nowLabel }: { d: Diagram; nowLabel: string }) {
  if (d.type === 'hypothesis') {
    return (
      <View style={{ gap: 8 }}>
        <Text style={styles.strong}>{d.title}</Text>
        {d.rows.map((r, i) => (
          <View key={i} style={styles.hypo}>
            <Text style={styles.hypoLine}><Text style={styles.strong}>{r.condition}</Text></Text>
            <Text style={styles.hypoArrow}>↓</Text>
            <Text style={styles.hypoLine}><Text style={styles.strong}>{r.result}</Text></Text>
            <Text style={styles.muted}>{r.meaning}</Text>
          </View>
        ))}
        <Text style={styles.muted}>{d.caption}</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={`${d.title}. ${d.caption}. ${d.marks.map((m) => m.label).join(', ')}`}>
      <Text style={styles.strong}>{d.title}</Text>
      <View style={styles.line}>
        <View style={styles.axis} />
        {d.marks.map((m, i) => (
          <View key={i} style={[styles.mark, { left: `${Math.round(m.at * 92)}%` }]}>
            {m.kind === 'span' && m.to != null ? <View style={[styles.span, { width: (m.to - m.at) * 300 }]} /> : <View style={[styles.dot, m.kind === 'now' && styles.dotNow]} />}
            <Text style={styles.markLabel} numberOfLines={2}>{m.kind === 'now' ? `${nowLabel}: ${m.label}` : m.label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.muted}>{d.caption}</Text>
    </View>
  );
}

function ExerciseView({ ex }: { ex: Exercise }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [res, setRes] = useState<null | boolean>(null);

  let prompt = '';
  let answers: string[] = [];
  if (ex.kind === 'conj') {
    const v = findVerb(ex.verb)!;
    prompt = `${PERSON_LABELS[ex.person]} · ${TENSE_NAMES[ex.tense]} · ${v.inf}`;
    answers = ex.gender ? [formOf(v, ex.tense, ex.person, { gender: ex.gender }) ?? ''] : acceptedForms(v, ex.tense, ex.person);
    if (ex.tense === 'imperatif') prompt = `${['tu', 'nous', 'vous'][ex.person]} · ${TENSE_NAMES[ex.tense]} · ${v.inf}`;
  } else if (ex.kind === 'fill') { prompt = ex.prompt; answers = ex.answers; } else prompt = ex.prompt;

  function check() {
    const ok = ex.kind === 'choice'
      ? picked === ex.correct
      : answers.some((a) => validateAnswer(typed, { fr: a }, { source: 'text' }).verdict === 'correct');
    setRes(ok);
    playSound(ok ? 'correct' : 'incorrect');
  }

  return (
    <View style={styles.exercise}>
      <Text style={styles.strong}>{prompt}</Text>
      {ex.kind === 'choice' ? (
        <View style={{ gap: 6 }}>
          {ex.options.map((o, i) => <Button key={`${o}-${i}`} title={o} variant={picked === i ? 'primary' : 'secondary'} onPress={() => res === null && setPicked(i)} />)}
        </View>
      ) : (
        <TextInput value={typed} onChangeText={setTyped} editable={res === null} autoCapitalize="none" autoCorrect={false} spellCheck={false}
          placeholder={t('preBeta.tenses.answerPlaceholder')} placeholderTextColor={colors.muted} style={styles.input} accessibilityLabel={t('preBeta.tenses.answerPlaceholder')} />
      )}
      {res === null ? (
        <Button title={t('preBeta.tenses.check')} onPress={check} disabled={ex.kind === 'choice' ? picked === null : !typed.trim()} />
      ) : (
        <View style={[styles.feedback, { borderColor: res ? colors.success : colors.error }]} accessibilityLiveRegion="polite">
          <Text style={{ fontWeight: '900', color: res ? colors.success : colors.error }}>{res ? t('preBeta.verbPractice.correct') : t('preBeta.verbPractice.incorrect')}</Text>
          {!res && <Text style={styles.body}>{t('preBeta.verbPractice.answerWas', { answer: ex.kind === 'choice' ? ex.options[ex.correct] : answers[0] })}</Text>}
          <Text style={styles.body}>{ex.explain}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  title: { fontSize: 24, fontWeight: '900', color: colors.primaryDark },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.selected, color: colors.primaryDark, fontWeight: '900', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  h: { fontWeight: '900', fontSize: 17, color: colors.text },
  body: { color: colors.text, lineHeight: 22 },
  muted: { color: colors.muted, lineHeight: 20 },
  strong: { fontWeight: '900', color: colors.text },
  fr: { color: colors.primaryDark, fontWeight: '800', fontSize: 16 },
  formula: { color: colors.primaryDark, fontWeight: '900', fontSize: 16, backgroundColor: colors.selected, padding: 12, borderRadius: radius, lineHeight: 24 },
  use: { gap: 3, paddingVertical: 4 },
  wrong: { color: colors.error, fontWeight: '800' },
  right: { color: colors.success, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.selected, color: colors.primary, fontWeight: '800', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, overflow: 'hidden', minHeight: 44, textAlignVertical: 'center' },
  exercise: { gap: 8, padding: 12, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  input: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 2, borderColor: colors.border, padding: 12, fontSize: 17, color: colors.text, minHeight: 50 },
  feedback: { borderWidth: 2, borderRadius: 14, padding: 10, gap: 4, backgroundColor: colors.card },
  hypo: { backgroundColor: colors.bg, borderRadius: 12, padding: 10, gap: 2, borderWidth: 1, borderColor: colors.border },
  hypoLine: { color: colors.text },
  hypoArrow: { color: colors.primary, fontWeight: '900' },
  line: { height: 96, justifyContent: 'center' },
  axis: { height: 3, backgroundColor: colors.primary, borderRadius: 2 },
  mark: { position: 'absolute', top: 6, width: 96 },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.sky, borderWidth: 2, borderColor: colors.primaryDark },
  dotNow: { backgroundColor: colors.gold, borderRadius: 3 },
  span: { height: 12, borderRadius: 6, backgroundColor: colors.sky, opacity: 0.8 },
  markLabel: { fontSize: 11, color: colors.text, fontWeight: '700', marginTop: 4 },
});
