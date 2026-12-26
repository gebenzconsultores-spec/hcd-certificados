-- ═══════════════════════════════════════════════════════════════════════
--  Asistente HCD · límites de preguntas por tipo de usuario
--   - Administrador principal (tú): ilimitado.
--   - Otros administradores: 10 preguntas en total (prueba).
--   - Empresas: solo con plan de pago (acceso que activa el admin). Prueba gratis = 0.
--   - Alumnos: solo con membresía activa (ilimitado). Prueba gratis = 0.
--   - Cursos creados con IA: máximo 10 por mes (todos los administradores juntos).
--  Los límites y los accesos ilimitados se editan en Admin → Asistente HCD.
--  Ejecutar completo en Supabase → SQL Editor. Se puede correr más de una vez.
-- ═══════════════════════════════════════════════════════════════════════

create table if not exists public.asistente_config (
  id int primary key default 1 check (id = 1),
  limite_admin int not null default 10,
  limite_empresa int not null default 0,
  limite_estudiante int not null default 0,
  limite_cursos_ia_mes int not null default 10,
  mensaje_limite_empresa text,
  updated_at timestamptz not null default now()
);
insert into public.asistente_config (id, mensaje_limite_empresa) values (1,
  'El Asistente HCD se activa con un plan de pago para tu empresa: carga de empleados por Excel, constancias al instante y cotizaciones, sin límite. Solicita la activación y un asesor te contacta.')
on conflict (id) do nothing;
alter table public.asistente_config add column if not exists limite_cursos_ia_mes int not null default 10;

-- Administradores principales (ilimitados y los únicos que cambian límites y accesos)
create table if not exists public.asistente_superadmins (
  email text primary key,
  created_at timestamptz not null default now()
);

-- Accesos especiales: empresa que pagó, alumno de cortesía, admin con más preguntas
create table if not exists public.asistente_accesos (
  id uuid primary key default gen_random_uuid(),
  rol text not null check (rol in ('admin','empresa','estudiante')),
  sujeto text not null,                 -- correo del admin, id de la empresa o id del alumno
  nombre text,
  ilimitado boolean not null default false,
  preguntas_extra int not null default 0,
  vence date,                           -- opcional: fin del acceso pagado
  nota text,
  created_at timestamptz not null default now(),
  unique (rol, sujeto)
);

create table if not exists public.asistente_uso (
  id bigint generated always as identity primary key,
  rol text not null,
  sujeto text not null,
  created_at timestamptz not null default now()
);
create index if not exists asistente_uso_sujeto_idx on public.asistente_uso (rol, sujeto);

alter table public.asistente_config enable row level security;
alter table public.asistente_superadmins enable row level security;
alter table public.asistente_accesos enable row level security;
alter table public.asistente_uso enable row level security;

create or replace function public.asistente_es_superadmin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from asistente_superadmins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

drop policy if exists ac_select on public.asistente_config;      create policy ac_select on public.asistente_config for select to anon, authenticated using (true);
drop policy if exists ac_write on public.asistente_config;       create policy ac_write on public.asistente_config for update to authenticated using (public.asistente_es_superadmin()) with check (public.asistente_es_superadmin());
drop policy if exists asa_select on public.asistente_superadmins; create policy asa_select on public.asistente_superadmins for select to authenticated using (true);
drop policy if exists asa_write on public.asistente_superadmins;  create policy asa_write on public.asistente_superadmins for all to authenticated using (public.asistente_es_superadmin()) with check (public.asistente_es_superadmin());
drop policy if exists aac_select on public.asistente_accesos;    create policy aac_select on public.asistente_accesos for select to authenticated using (true);
drop policy if exists aac_write on public.asistente_accesos;     create policy aac_write on public.asistente_accesos for all to authenticated using (public.asistente_es_superadmin()) with check (public.asistente_es_superadmin());
drop policy if exists au_select on public.asistente_uso;         create policy au_select on public.asistente_uso for select to authenticated using (true);
drop policy if exists au_reset on public.asistente_uso;          create policy au_reset on public.asistente_uso for delete to authenticated using (public.asistente_es_superadmin());
-- Nadie inserta directo en asistente_uso: solo la función asistente_consumir.

-- Estado de un usuario: { ilimitado, limite, usadas, restantes, membresia }
create or replace function public.asistente_estado(p_rol text, p_sujeto text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cfg record; v_acc record; v_sujeto text; v_ilim boolean := false; v_limite int; v_usadas int; v_mem boolean := false;
begin
  select * into v_cfg from asistente_config where id = 1;
  if p_rol = 'admin' then
    if auth.role() <> 'authenticated' then return jsonb_build_object('permitido', false, 'motivo', 'sesion'); end if;
    v_sujeto := lower(coalesce(auth.jwt() ->> 'email', ''));
    v_ilim := exists (select 1 from asistente_superadmins where lower(email) = v_sujeto);
    v_limite := coalesce(v_cfg.limite_admin, 10);
  elsif p_rol = 'empresa' then
    v_sujeto := coalesce(p_sujeto, '');
    v_limite := coalesce(v_cfg.limite_empresa, 3);
  elsif p_rol = 'estudiante' then
    v_sujeto := coalesce(p_sujeto, '');
    v_limite := coalesce(v_cfg.limite_estudiante, 3);
    begin
      v_mem := exists (select 1 from membresias_alumno m where m.participante_id::text = v_sujeto and m.estado = 'activa'
                       and (m.periodo_fin is null or m.periodo_fin::date >= (now() at time zone 'America/Mexico_City')::date));
    exception when undefined_table or undefined_column then v_mem := false; end;
    v_ilim := v_mem;
  else
    return jsonb_build_object('permitido', false, 'motivo', 'rol');
  end if;
  if v_sujeto = '' then return jsonb_build_object('permitido', false, 'motivo', 'sujeto'); end if;

  select * into v_acc from asistente_accesos where rol = p_rol and lower(sujeto) = lower(v_sujeto) and (vence is null or vence >= (now() at time zone 'America/Mexico_City')::date);
  if v_acc.id is not null then
    v_ilim := v_ilim or v_acc.ilimitado;
    v_limite := v_limite + coalesce(v_acc.preguntas_extra, 0);
  end if;
  select count(*) into v_usadas from asistente_uso where rol = p_rol and lower(sujeto) = lower(v_sujeto);
  return jsonb_build_object('permitido', v_ilim or v_usadas < v_limite, 'ilimitado', v_ilim, 'limite', v_limite, 'usadas', v_usadas,
    'restantes', case when v_ilim then null else greatest(v_limite - v_usadas, 0) end, 'membresia', v_mem,
    'mensaje', case when p_rol = 'empresa' then v_cfg.mensaje_limite_empresa end);
end $$;

-- Cuenta una pregunta (si está permitida) y devuelve el estado actualizado
create or replace function public.asistente_consumir(p_rol text, p_sujeto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_est jsonb; v_sujeto text;
begin
  v_est := asistente_estado(p_rol, p_sujeto);
  if not coalesce((v_est ->> 'permitido')::boolean, false) then return v_est; end if;
  v_sujeto := case when p_rol = 'admin' then lower(coalesce(auth.jwt() ->> 'email', '')) else p_sujeto end;
  insert into asistente_uso (rol, sujeto) values (p_rol, v_sujeto);
  return asistente_estado(p_rol, p_sujeto) || jsonb_build_object('permitido', true);
end $$;

-- El primer administrador que lo reclame queda como principal (solo si aún no hay ninguno)
create or replace function public.asistente_reclamar_superadmin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'authenticated' or coalesce(auth.jwt() ->> 'email', '') = '' then return false; end if;
  if exists (select 1 from asistente_superadmins) then return false; end if;
  insert into asistente_superadmins (email) values (lower(auth.jwt() ->> 'email'));
  return true;
end $$;

grant execute on function public.asistente_estado(text, text) to anon, authenticated;
grant execute on function public.asistente_consumir(text, text) to anon, authenticated;
grant execute on function public.asistente_reclamar_superadmin() to authenticated;
grant execute on function public.asistente_es_superadmin() to authenticated;
