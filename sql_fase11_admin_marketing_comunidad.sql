-- ══════════════════════════════════════════════════════════════════════════
-- Fase 11: permisos del panel (principal + colaboradores), una sola sesión por cuenta,
-- Marketing (campañas de correo y WhatsApp) y Comunidad de alumnos.
-- Requiere haber corrido sql_asistente_limites.sql (define quién es el administrador principal).
-- Se puede correr más de una vez.
-- ══════════════════════════════════════════════════════════════════════════

-- ── 1) Permisos del panel ──
create table if not exists public.admin_permisos (
  email text primary key,
  nombre text,
  secciones text[] not null default '{}',
  activo boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.admin_permisos enable row level security;
revoke all on public.admin_permisos from anon;

-- Secciones que tiene un colaborador si el principal aún no lo configura
create or replace function public.admin_secciones_base() returns text[] language sql immutable as $$
  select array['inicio','cursos','confirmados','participantes','certificados','autogestivos','evaluaciones','auditoria',
               'empresas','solicitudes','cotizaciones','compras','seguimiento','candidatos','comunidad']
$$;

create or replace function public.admin_es_principal() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from asistente_superadmins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

create or replace function public.admin_mis_permisos() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when public.admin_es_principal() then jsonb_build_object('rol', 'principal', 'activo', true, 'secciones', '["*"]'::jsonb)
    else coalesce(
      (select jsonb_build_object('rol', 'colaborador', 'activo', p.activo, 'secciones', to_jsonb(p.secciones), 'nombre', p.nombre)
       from admin_permisos p where lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', ''))),
      jsonb_build_object('rol', 'colaborador', 'activo', true, 'secciones', to_jsonb(public.admin_secciones_base())))
  end
$$;

create or replace function public.admin_puede(p_seccion text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.role(), '') = 'authenticated' and (
    public.admin_es_principal()
    or exists (select 1 from admin_permisos p where lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', '')) and p.activo and p_seccion = any(p.secciones))
    or (not exists (select 1 from admin_permisos p where lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', ''))) and p_seccion = any(public.admin_secciones_base()))
  )
$$;
grant execute on function public.admin_mis_permisos(), public.admin_puede(text), public.admin_es_principal() to authenticated;

drop policy if exists ap_ver on public.admin_permisos;
drop policy if exists ap_principal on public.admin_permisos;
create policy ap_ver on public.admin_permisos for select to authenticated using (public.admin_es_principal() or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy ap_principal on public.admin_permisos for all to authenticated using (public.admin_es_principal()) with check (public.admin_es_principal());
grant select, insert, update, delete on public.admin_permisos to authenticated;

-- Tablas sensibles: solo con el permiso de su sección (la base de datos lo hace cumplir, no solo el menú)
do $$
declare r record;
begin
  for r in select * from (values
    ('vendedores', 'vendedores'), ('equipo', 'equipo'), ('asistente_config', 'asistente'), ('asistente_accesos', 'asistente'),
    ('asistente_uso', 'asistente'), ('campus_cupones', 'autogestivos')
  ) as t(tabla, seccion) loop
    if to_regclass('public.' || r.tabla) is null then continue; end if;
    execute format('alter table public.%I enable row level security', r.tabla);
    execute format('drop policy if exists hcd_admin on public.%I', r.tabla);
    execute format('drop policy if exists hcd_seccion on public.%I', r.tabla);
    execute format('create policy hcd_seccion on public.%I for all to authenticated using (public.admin_puede(%L)) with check (public.admin_puede(%L))', r.tabla, r.seccion, r.seccion);
  end loop;
end $$;
-- ── 2) Una sola sesión abierta por cuenta de administrador ──
create table if not exists public.admin_sesiones (
  email text primary key,
  sesion_id text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_sesiones enable row level security;
revoke all on public.admin_sesiones from anon, authenticated;

create or replace function public.admin_registrar_sesion(p_sesion text) returns void
language sql security definer set search_path = public as $$
  insert into admin_sesiones (email, sesion_id, updated_at)
  values (lower(auth.jwt() ->> 'email'), p_sesion, now())
  on conflict (email) do update set sesion_id = excluded.sesion_id, updated_at = now()
$$;
create or replace function public.admin_sesion_vigente(p_sesion text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select sesion_id = p_sesion from admin_sesiones where email = lower(auth.jwt() ->> 'email')), true)
$$;
grant execute on function public.admin_registrar_sesion(text), public.admin_sesion_vigente(text) to authenticated;

-- ── 3) Marketing ──
create table if not exists public.mk_campanas (
  id uuid primary key default gen_random_uuid(),
  canal text not null default 'correo' check (canal in ('correo', 'whatsapp')),
  nombre text not null,
  asunto text,
  mensaje text,
  audiencia text,
  destinatarios int not null default 0,
  enviados int not null default 0,
  fallidos int not null default 0,
  estado text not null default 'borrador' check (estado in ('borrador', 'enviando', 'enviada')),
  creado_por text,
  created_at timestamptz not null default now(),
  enviada_at timestamptz
);
create table if not exists public.mk_bajas (
  correo text primary key,
  created_at timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['mk_campanas', 'mk_bajas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists hcd_marketing on public.%I', t);
    execute format('create policy hcd_marketing on public.%I for all to authenticated using (public.admin_puede(''marketing'')) with check (public.admin_puede(''marketing''))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ── 4) Comunidad de alumnos (todo pasa por el servidor: api/comunidad.js) ──
create table if not exists public.com_temas (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid references public.participantes(id) on delete cascade,
  titulo text not null check (char_length(titulo) between 5 and 160),
  cuerpo text not null check (char_length(cuerpo) between 5 and 4000),
  etiqueta text,
  resuelto boolean not null default false,
  mejor_respuesta_id uuid,
  fijado boolean not null default false,
  oculto boolean not null default false,
  votos int not null default 0,
  respuestas int not null default 0,
  ultima_actividad timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists com_temas_actividad_idx on public.com_temas (oculto, fijado desc, ultima_actividad desc);
create table if not exists public.com_respuestas (
  id uuid primary key default gen_random_uuid(),
  tema_id uuid not null references public.com_temas(id) on delete cascade,
  autor_id uuid references public.participantes(id) on delete cascade,
  autor_hcd text,              -- nombre del consultor cuando responde HCD desde el panel
  cuerpo text not null check (char_length(cuerpo) between 2 and 4000),
  votos int not null default 0,
  oculto boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists com_respuestas_tema_idx on public.com_respuestas (tema_id, created_at);
create table if not exists public.com_votos (
  tipo text not null check (tipo in ('tema', 'respuesta')),
  objeto_id uuid not null,
  participante_id uuid not null references public.participantes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tipo, objeto_id, participante_id)
);
do $$
declare t text;
begin
  foreach t in array array['com_temas', 'com_respuestas', 'com_votos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('drop policy if exists hcd_comunidad on public.%I', t);
    execute format('create policy hcd_comunidad on public.%I for all to authenticated using (public.admin_puede(''comunidad'')) with check (public.admin_puede(''comunidad''))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Contadores automáticos
create or replace function public.com_contar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'com_respuestas' then
    update com_temas set respuestas = (select count(*) from com_respuestas where tema_id = coalesce(new.tema_id, old.tema_id) and not oculto),
      ultima_actividad = now() where id = coalesce(new.tema_id, old.tema_id);
  elsif tg_table_name = 'com_votos' then
    if coalesce(new.tipo, old.tipo) = 'tema' then
      update com_temas set votos = (select count(*) from com_votos where tipo = 'tema' and objeto_id = coalesce(new.objeto_id, old.objeto_id)) where id = coalesce(new.objeto_id, old.objeto_id);
    else
      update com_respuestas set votos = (select count(*) from com_votos where tipo = 'respuesta' and objeto_id = coalesce(new.objeto_id, old.objeto_id)) where id = coalesce(new.objeto_id, old.objeto_id);
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists com_respuestas_contar on public.com_respuestas;
create trigger com_respuestas_contar after insert or update of oculto or delete on public.com_respuestas for each row execute function public.com_contar();
drop trigger if exists com_votos_contar on public.com_votos;
create trigger com_votos_contar after insert or delete on public.com_votos for each row execute function public.com_contar();

-- Ranking: también suma la Comunidad (25 por mejor respuesta, 2 por cada voto "me sirvió" recibido)
create or replace function public.ranking_campus(p_periodo text default 'mes', p_limite int default 20)
returns table (posicion int, participante_id uuid, nombre text, foto_url text, puntos int, lecciones int, constancias int, cursos text[])
language sql stable security definer set search_path = public as $$
  with rango as (
    select case p_periodo
             when 'mes' then date_trunc('month', now() at time zone 'America/Mexico_City')
             when 'mes_anterior' then date_trunc('month', now() at time zone 'America/Mexico_City') - interval '1 month'
             else timestamp '2000-01-01' end as desde,
           case p_periodo when 'mes_anterior' then date_trunc('month', now() at time zone 'America/Mexico_City') else timestamp '2100-01-01' end as hasta
  ),
  lec as (
    select g.participante_id, count(*)::int as n from autogestivo_progreso g, rango r
    where (g.completada_at at time zone 'America/Mexico_City') >= r.desde and (g.completada_at at time zone 'America/Mexico_City') < r.hasta
    group by g.participante_id
  ),
  con as (
    select c.participante_id, count(distinct coalesce(c.curso_id::text, c.nombre_curso))::int as n from certificados c, rango r
    where c.participante_id is not null
      and (coalesce(c.fecha_emision, c.created_at) at time zone 'America/Mexico_City') >= r.desde
      and (coalesce(c.fecha_emision, c.created_at) at time zone 'America/Mexico_City') < r.hasta
    group by c.participante_id
  ),
  com as (
    select x.autor_id as participante_id, sum(x.p)::int as n from (
      select rr.autor_id, 25 as p from com_temas t join com_respuestas rr on rr.id = t.mejor_respuesta_id, rango r
        where rr.autor_id is not null and (rr.created_at at time zone 'America/Mexico_City') >= r.desde and (rr.created_at at time zone 'America/Mexico_City') < r.hasta
      union all
      select rr.autor_id, 2 * rr.votos from com_respuestas rr, rango r
        where rr.autor_id is not null and not rr.oculto and (rr.created_at at time zone 'America/Mexico_City') >= r.desde and (rr.created_at at time zone 'America/Mexico_City') < r.hasta
    ) x group by x.autor_id
  ),
  pts as (
    select p.id, p.nombre, p.foto_url, coalesce(l.n, 0) as lecciones, coalesce(k.n, 0) as constancias,
           coalesce(l.n, 0) * 10 + coalesce(k.n, 0) * 100 + coalesce(m.n, 0) as puntos
    from participantes p
    left join lec l on l.participante_id = p.id
    left join con k on k.participante_id = p.id
    left join com m on m.participante_id = p.id
    where coalesce(p.ranking_visible, true) and (l.n is not null or k.n is not null or m.n is not null)
  ),
  top as (
    select *, row_number() over (order by puntos desc, constancias desc, lecciones desc, nombre) as pos
    from pts where puntos > 0 order by puntos desc limit greatest(1, least(coalesce(p_limite, 20), 100))
  )
  select t.pos::int, t.id,
         trim(split_part(t.nombre, ' ', 1) || ' ' || coalesce(left(nullif(split_part(t.nombre, ' ', 2), ''), 1) || '.', '')),
         t.foto_url, t.puntos::int, t.lecciones, t.constancias,
         array(select distinct c.nombre_curso from certificados c where c.participante_id = t.id and c.nombre_curso is not null)
  from top t order by t.pos
$$;
grant execute on function public.ranking_campus(text, int) to anon, authenticated;

select public.admin_mis_permisos() as mis_permisos_en_el_editor;
