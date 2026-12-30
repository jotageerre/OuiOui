alter table public.missions add column if not exists variants jsonb not null default '[]'::jsonb;
