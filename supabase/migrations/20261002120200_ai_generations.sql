-- =====================================================================
-- OuiOui · Migración 003: registro de llamadas a IA (TTS y, más adelante, Grok)
--
-- Sirve para controlar costes y depurar: qué se generó, con qué modelo,
-- para qué nivel/tema, cuántos caracteres/tokens y si falló.
-- Solo lo escriben las Edge Functions (service role). La app no lo ve.
-- Nunca se guarda aquí información personal enviada a la IA.
-- =====================================================================
create table if not exists public.ai_generations (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles(id) on delete set null, -- quién lo pidió (límites de uso)
  provider    text not null default 'xai',
  model       text,
  kind        text not null check (kind in ('tts', 'vocabulary', 'exercises', 'story', 'dialogue')),
  level       text check (level in ('A2', 'B1', 'B2')),
  topic       text,
  status      text not null check (status in ('ok', 'invalid', 'error')),
  input_chars int,
  usage       jsonb,                                                  -- tokens/coste si la API lo devuelve
  error       text,
  ref_table   text,                                                   -- fila a la que pertenece el resultado
  ref_id      bigint,
  created_at  timestamptz not null default now()
);
create index if not exists ai_generations_user_date on public.ai_generations (user_id, created_at desc);

alter table public.ai_generations enable row level security;
revoke all on public.ai_generations from anon, authenticated;
