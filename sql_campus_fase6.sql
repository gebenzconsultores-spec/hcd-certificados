-- Campus · Fase 6 (24 dic 2026): estilo de portada con imagen corporativa.
-- Ejecutar en Supabase → SQL Editor. Se puede correr más de una vez.
alter table public.autogestivos add column if not exists portada_estilo text not null default 'guinda'
  check (portada_estilo in ('guinda','tinta','claro','equipo'));
