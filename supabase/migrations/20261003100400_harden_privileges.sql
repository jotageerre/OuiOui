-- =====================================================================
-- OuiOui · Migración 008: endurecer privilegios de las tablas originales
--
-- Las tablas del esquema inicial heredaron los privilegios por defecto de
-- Supabase (INSERT, UPDATE, DELETE, TRUNCATE… para anon y authenticated).
-- RLS ya impedía modificar filas, pero es mejor no conceder lo que la app
-- no usa: toda escritura pasa por funciones del servidor (RPC / Edge Functions).
-- No cambia datos.
-- =====================================================================
revoke insert, update, delete, truncate, references, trigger on
  public.profiles, public.lessons, public.vocabulary_items, public.audio_exercises, public.audio_questions,
  public.grammar_sections, public.lesson_progress, public.point_events, public.achievements, public.user_achievements
from anon, authenticated;

-- anon (sin sesión) no necesita leer nada del esquema público
revoke select on
  public.profiles, public.lessons, public.vocabulary_items, public.audio_exercises, public.audio_questions,
  public.grammar_sections, public.lesson_progress, public.point_events, public.achievements, public.user_achievements
from anon;

-- Los usuarios con sesión siguen leyendo lo mismo que antes (RLS decide qué filas)
grant select on
  public.profiles, public.lessons, public.vocabulary_items, public.audio_exercises, public.audio_questions,
  public.grammar_sections, public.lesson_progress, public.point_events, public.achievements, public.user_achievements
to authenticated;
