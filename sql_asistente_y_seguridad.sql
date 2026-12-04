-- ════════════════════════════════════════════════════════════════════
-- Rediseño HCD · Asistente HCD + seguridad de recompensas
-- Ejecutar UNA vez en Supabase → SQL Editor (es seguro volver a correrlo).
-- ════════════════════════════════════════════════════════════════════

-- 1) Solicitudes capturadas por el Asistente HCD (reemplaza al cotizador público)
create table if not exists public.solicitudes_asistente (
  id uuid primary key default gen_random_uuid(),
  folio text unique,
  origen_rol text not null default 'empresa' check (origen_rol in ('empresa','admin','estudiante')),
  empresa_id uuid references public.empresas(id) on delete set null,
  participante_id uuid references public.participantes(id) on delete set null,
  empresa_nombre text,
  contacto_nombre text,
  contacto_correo text,
  contacto_whatsapp text,
  curso_id uuid references public.cursos(id) on delete set null,
  curso_nombre text not null,
  num_personas int check (num_personas is null or num_personas between 1 and 5000),
  modalidad text,
  fechas_deseadas text,
  notas text,
  resumen text,
  conversacion jsonb not null default '[]'::jsonb,
  estado text not null default 'nueva' check (estado in ('nueva','en_proceso','cotizada','descartada')),
  cotizacion_especial_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists solicitudes_asistente_estado_idx on public.solicitudes_asistente (estado, created_at desc);
create index if not exists solicitudes_asistente_empresa_idx on public.solicitudes_asistente (empresa_id);

create sequence if not exists public.solicitudes_asistente_folio_seq start 1;
create or replace function public.solicitudes_asistente_antes()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and (new.folio is null or new.folio = '') then
    new.folio := 'SOL-' || lpad(nextval('public.solicitudes_asistente_folio_seq')::text, 4, '0');
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_solicitudes_asistente_antes on public.solicitudes_asistente;
create trigger trg_solicitudes_asistente_antes before insert or update on public.solicitudes_asistente
  for each row execute function public.solicitudes_asistente_antes();

alter table public.solicitudes_asistente enable row level security;
drop policy if exists sa_anon_insert on public.solicitudes_asistente;
drop policy if exists sa_anon_select on public.solicitudes_asistente;
drop policy if exists sa_admin_all on public.solicitudes_asistente;
-- Empresas y estudiantes (rol anon en esta app) solo crean y consultan; cambiar estado es del admin.
create policy sa_anon_insert on public.solicitudes_asistente for insert to anon
  with check (estado = 'nueva' and origen_rol in ('empresa','estudiante'));
create policy sa_anon_select on public.solicitudes_asistente for select to anon using (true);
create policy sa_admin_all on public.solicitudes_asistente for all to authenticated using (true) with check (true);

-- 2) Endurecer las 6 tablas que estaban sin RLS.
--    Las políticas replican exactamente lo que hace hoy la aplicación,
--    así que nada se rompe, pero ya no se puede regalar tokens ni activar membresías desde fuera.
alter table public.precios_categoria enable row level security;
alter table public.catalogo_canje enable row level security;
alter table public.membresias_planes enable row level security;
alter table public.tokens_movimientos enable row level security;
alter table public.canjes enable row level security;
alter table public.membresias_alumno enable row level security;

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('precios_categoria','catalogo_canje','membresias_planes','tokens_movimientos','canjes','membresias_alumno')
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Catálogos: todos leen, solo el admin (sesión iniciada) modifica
create policy pc_select on public.precios_categoria for select to anon, authenticated using (true);
create policy pc_admin on public.precios_categoria for all to authenticated using (true) with check (true);
create policy cc_select on public.catalogo_canje for select to anon, authenticated using (true);
create policy cc_admin on public.catalogo_canje for all to authenticated using (true) with check (true);
create policy mp_select on public.membresias_planes for select to anon, authenticated using (true);
create policy mp_admin on public.membresias_planes for all to authenticated using (true) with check (true);

-- Tokens: el alumno solo puede registrar canjes (gasto), nunca regalarse tokens
create policy tm_select on public.tokens_movimientos for select to anon, authenticated using (true);
create policy tm_anon_insert on public.tokens_movimientos for insert to anon with check (tipo = 'canjeado' and creado_por = 'alumno');
create policy tm_admin on public.tokens_movimientos for all to authenticated using (true) with check (true);

-- Canjes: el alumno solicita (y puede revertir su solicitud si falla); el admin cambia el estado
create policy cj_select on public.canjes for select to anon, authenticated using (true);
create policy cj_anon_insert on public.canjes for insert to anon with check (estado = 'solicitado');
create policy cj_anon_delete on public.canjes for delete to anon using (estado = 'solicitado');
create policy cj_admin on public.canjes for all to authenticated using (true) with check (true);

-- Membresías: el alumno solo solicita (pendiente de pago); activar es del admin
create policy ma_select on public.membresias_alumno for select to anon, authenticated using (true);
create policy ma_anon_insert on public.membresias_alumno for insert to anon with check (estado = 'pendiente_pago');
create policy ma_admin on public.membresias_alumno for all to authenticated using (true) with check (true);
