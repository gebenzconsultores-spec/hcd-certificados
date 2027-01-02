-- ══════════════════════════════════════════════════════════════════════════
-- Sitio web + Campus competitivo
-- 1) Foto de perfil del alumno y opción de aparecer o no en el ranking.
-- 2) Ranking del Campus (puntos y cintas) y alumno del mes.
-- 3) Solicitudes desde la página pública (cotizaciones y diagnóstico pre-auditoría) gratis, llegan al admin.
-- Se puede correr más de una vez.
-- ══════════════════════════════════════════════════════════════════════════

-- 1) Perfil
alter table public.participantes add column if not exists foto_url text;
alter table public.participantes add column if not exists ranking_visible boolean not null default true;

-- Fotos: carpeta pública de solo lectura; las sube el servidor (api/sesion) con la llave secreta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];

-- 2) Ranking. Puntos = 10 por lección del Campus terminada + 100 por constancia.
--    periodo: 'total' | 'mes' (mes actual) | 'mes_anterior'. Muestra nombre y primera letra del apellido.
create or replace function public.ranking_campus(p_periodo text default 'mes', p_limite int default 20)
returns table (posicion int, participante_id uuid, nombre text, foto_url text, puntos int, lecciones int, constancias int, cursos text[])
language sql stable security definer set search_path = public as $$
  with rango as (
    select case p_periodo
             when 'mes' then date_trunc('month', now() at time zone 'America/Mexico_City')
             when 'mes_anterior' then date_trunc('month', now() at time zone 'America/Mexico_City') - interval '1 month'
             else timestamp '2000-01-01' end as desde,
           case p_periodo
             when 'mes_anterior' then date_trunc('month', now() at time zone 'America/Mexico_City')
             else timestamp '2100-01-01' end as hasta
  ),
  lec as (
    select g.participante_id, count(*)::int as n
    from autogestivo_progreso g, rango r
    where (g.completada_at at time zone 'America/Mexico_City') >= r.desde and (g.completada_at at time zone 'America/Mexico_City') < r.hasta
    group by g.participante_id
  ),
  con as (
    select c.participante_id, count(distinct coalesce(c.curso_id::text, c.nombre_curso))::int as n
    from certificados c, rango r
    where c.participante_id is not null
      and (coalesce(c.fecha_emision, c.created_at) at time zone 'America/Mexico_City') >= r.desde
      and (coalesce(c.fecha_emision, c.created_at) at time zone 'America/Mexico_City') < r.hasta
    group by c.participante_id
  ),
  pts as (
    select p.id, p.nombre, p.foto_url, coalesce(l.n, 0) as lecciones, coalesce(k.n, 0) as constancias,
           coalesce(l.n, 0) * 10 + coalesce(k.n, 0) * 100 as puntos
    from participantes p
    left join lec l on l.participante_id = p.id
    left join con k on k.participante_id = p.id
    where coalesce(p.ranking_visible, true) and (l.n is not null or k.n is not null)
  ),
  top as (
    select *, row_number() over (order by puntos desc, constancias desc, lecciones desc, nombre) as pos
    from pts order by puntos desc limit greatest(1, least(coalesce(p_limite, 20), 100))
  )
  select t.pos::int, t.id,
         trim(split_part(t.nombre, ' ', 1) || ' ' || coalesce(left(nullif(split_part(t.nombre, ' ', 2), ''), 1) || '.', '')),
         t.foto_url, t.puntos::int, t.lecciones, t.constancias,
         array(select distinct c.nombre_curso from certificados c where c.participante_id = t.id and c.nombre_curso is not null)
  from top t order by t.pos
$$;
grant execute on function public.ranking_campus(text, int) to anon, authenticated;

-- Posición de un alumno (para su portal)
create or replace function public.ranking_mi_posicion(p_participante uuid, p_periodo text default 'mes')
returns table (posicion int, puntos int, total int)
language sql stable security definer set search_path = public as $$
  with r as (select * from public.ranking_campus(p_periodo, 100))
  select (select posicion from r where participante_id = p_participante),
         (select puntos from r where participante_id = p_participante),
         (select count(*)::int from r)
$$;
grant execute on function public.ranking_mi_posicion(uuid, text) to anon, authenticated;

-- 3) Solicitudes públicas
alter table public.solicitudes_asistente drop constraint if exists solicitudes_asistente_origen_rol_check;
alter table public.solicitudes_asistente add constraint solicitudes_asistente_origen_rol_check
  check (origen_rol in ('empresa', 'admin', 'estudiante', 'publico'));
drop policy if exists sa_anon_insert on public.solicitudes_asistente;
create policy sa_anon_insert on public.solicitudes_asistente for insert to anon
  with check (estado = 'nueva' and origen_rol in ('empresa', 'estudiante', 'publico'));
-- El alumno ve sus propias solicitudes (si ya corriste sql_seguridad_fase2.sql)
do $$ begin
  if exists (select 1 from pg_proc where proname = 'hcd_tipo') then
    execute 'drop policy if exists hcd_alumno_ve on public.solicitudes_asistente';
    execute $p$create policy hcd_alumno_ve on public.solicitudes_asistente for select to anon
      using (public.hcd_tipo() = 'alumno' and participante_id = public.hcd_id())$p$;
  end if;
end $$;

select (select count(*) from public.ranking_campus('total', 100)) as alumnos_en_ranking;
