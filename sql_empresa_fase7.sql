-- Portal de empresa · Fase 7 (30 dic 2026): rutas de capacitación armadas con IA.
-- Ejecutar en Supabase → SQL Editor. Se puede correr más de una vez.
create table if not exists public.empresa_rutas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  respuestas jsonb,
  ruta jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists empresa_rutas_empresa_idx on public.empresa_rutas (empresa_id, created_at desc);
alter table public.empresa_rutas enable row level security;
-- Igual que el resto del portal de empresa hoy (ver pendiente de seguridad: mover el acceso de empresa al servidor)
drop policy if exists er_anon on public.empresa_rutas;
create policy er_anon on public.empresa_rutas for all to anon using (true) with check (true);
drop policy if exists er_admin on public.empresa_rutas;
create policy er_admin on public.empresa_rutas for all to authenticated using (true) with check (true);
