-- Campus · Fase 6 (24 dic 2026): estilo de portada con imagen corporativa.
-- Ejecutar en Supabase → SQL Editor. Se puede correr más de una vez.
alter table public.autogestivos add column if not exists portada_estilo text not null default 'guinda'
  check (portada_estilo in ('guinda','tinta','claro','equipo'));

-- Ruleta: duración del giro en segundos (editable en Admin → Campus → Ruleta y premios)
alter table public.ruleta_config add column if not exists segundos_giro int not null default 8;
alter table public.ruleta_config drop constraint if exists ruleta_config_segundos_check;
alter table public.ruleta_config add constraint ruleta_config_segundos_check check (segundos_giro between 3 and 20);
