-- =====================================================================
-- OuiOui v4 · Tipos de texto B2 en Écrire
-- 'essay' (texto argumentativo) y 'report' (compte rendu), además de los existentes.
-- Debe aplicarse antes de 20261004160000_content_v3.sql. Idempotente.
-- =====================================================================
alter table public.writing_prompts drop constraint if exists writing_prompts_text_type_check;
alter table public.writing_prompts add constraint writing_prompts_text_type_check
  check (text_type in ('message', 'email', 'story', 'opinion', 'description', 'letter', 'essay', 'report'));
