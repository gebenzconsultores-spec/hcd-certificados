-- ═══════════════════════════════════════════════════════════════════════
--  Campus · Fase 5: cursos diseñados con IA, juegos, caso con decisiones,
--  ruleta de premios por avance y seguimiento de alumnos.
--  Ejecutar completo en Supabase → SQL Editor. Se puede correr más de una vez.
-- ═══════════════════════════════════════════════════════════════════════

-- 1) Cursos: duración capturada a mano, plazo para terminar y revisión de IA
alter table public.autogestivos add column if not exists duracion_manual_min int;           -- si se captura, manda sobre la suma de lecciones
alter table public.autogestivos add column if not exists dias_para_terminar int not null default 30; -- plazo (desde el pago) para ganar fichas y premios
alter table public.autogestivos add column if not exists generado_ia boolean not null default false;
alter table public.autogestivos add column if not exists revision_ia text check (revision_ia in ('pendiente','aprobado'));
alter table public.autogestivos add column if not exists fuente_ia jsonb;                    -- archivos usados, búsqueda web, fecha

-- 2) Lecciones: presentación interactiva, juego de reforzamiento y caso con decisiones
alter table public.autogestivo_lecciones drop constraint if exists autogestivo_lecciones_tipo_check;
alter table public.autogestivo_lecciones add constraint autogestivo_lecciones_tipo_check
  check (tipo in ('video','lectura','archivo','actividad','examen','caso','presentacion'));
alter table public.autogestivo_lecciones add column if not exists diapositivas jsonb;  -- [{plantilla, titulo, texto, puntos[], dato, narracion, audio_url}]
alter table public.autogestivo_lecciones add column if not exists juego jsonb;         -- {tipo: quiz|vf|crucigrama|sopa|memorama|ordenar, ...}
alter table public.autogestivo_lecciones add column if not exists opciones jsonb;      -- caso: [{texto, correcta, retro}]
alter table public.autogestivo_lecciones add column if not exists audio_url text;      -- narración completa subida (opcional)

-- 3) Ruleta: configuración, premios, fichas y premios ganados
create table if not exists public.ruleta_config (
  id int primary key default 1 check (id = 1),
  activa boolean not null default true,
  fichas_por_leccion int not null default 1,
  costo_giro int not null default 3,
  mensaje text,
  plantilla_recordatorio text,
  updated_at timestamptz not null default now()
);
insert into public.ruleta_config (id, mensaje, plantilla_recordatorio) values (1,
  'Cada lección que terminas dentro del plazo te da fichas para girar la ruleta. Tus premios se liberan cuando terminas el curso a tiempo y alguien que recomendaste compra un curso.',
  'Hola {nombre}, vas en {avance}% de tu curso {curso} en el Campus HCD. Te quedan {dias} días para terminarlo a tiempo: cada lección que completes te da fichas para la ruleta de premios (termos, tarjetas de regalo, descuentos y más). Continúa aquí: {liga}')
on conflict (id) do nothing;

create table if not exists public.ruleta_premios (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text,
  tipo text not null default 'fisico' check (tipo in ('fisico','descuento','membresia','tarjeta','experiencia','nada')),
  peso int not null default 10 check (peso >= 0),   -- probabilidad relativa
  stock int,                                        -- null = sin límite
  color text not null default '#8B1A1A',
  activo boolean not null default true,
  orden int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ruleta_movimientos (
  id uuid primary key default gen_random_uuid(),
  participante_id uuid not null references public.participantes(id) on delete cascade,
  delta int not null,
  concepto text,
  autogestivo_id uuid references public.autogestivos(id) on delete set null,
  leccion_id uuid references public.autogestivo_lecciones(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists ruleta_mov_leccion_idx on public.ruleta_movimientos (participante_id, leccion_id) where leccion_id is not null;
create index if not exists ruleta_mov_part_idx on public.ruleta_movimientos (participante_id);

create table if not exists public.ruleta_ganados (
  id uuid primary key default gen_random_uuid(),
  participante_id uuid not null references public.participantes(id) on delete cascade,
  premio_id uuid references public.ruleta_premios(id) on delete set null,
  premio_nombre text not null,
  premio_tipo text not null,
  estado text not null default 'bloqueado' check (estado in ('bloqueado','enviado','cancelado')),
  notas_admin text,
  enviado_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ruleta_ganados_part_idx on public.ruleta_ganados (participante_id);

create table if not exists public.campus_recordatorios (
  id uuid primary key default gen_random_uuid(),
  inscripcion_id uuid references public.campus_inscripciones(id) on delete cascade,
  participante_id uuid references public.participantes(id) on delete cascade,
  canal text not null default 'whatsapp',
  mensaje text,
  created_at timestamptz not null default now()
);

alter table public.ruleta_config enable row level security;
alter table public.ruleta_premios enable row level security;
alter table public.ruleta_movimientos enable row level security;
alter table public.ruleta_ganados enable row level security;
alter table public.campus_recordatorios enable row level security;

drop policy if exists rc_select on public.ruleta_config;      create policy rc_select on public.ruleta_config for select to anon, authenticated using (true);
drop policy if exists rc_admin on public.ruleta_config;       create policy rc_admin on public.ruleta_config for all to authenticated using (true) with check (true);
drop policy if exists rp_select on public.ruleta_premios;     create policy rp_select on public.ruleta_premios for select to anon using (activo);
drop policy if exists rp_admin on public.ruleta_premios;      create policy rp_admin on public.ruleta_premios for all to authenticated using (true) with check (true);
-- Fichas y premios ganados: el alumno solo los ve y mueve por funciones; el admin los administra.
drop policy if exists rm_admin on public.ruleta_movimientos;  create policy rm_admin on public.ruleta_movimientos for all to authenticated using (true) with check (true);
drop policy if exists rg_admin on public.ruleta_ganados;      create policy rg_admin on public.ruleta_ganados for all to authenticated using (true) with check (true);
drop policy if exists cr_admin on public.campus_recordatorios; create policy cr_admin on public.campus_recordatorios for all to authenticated using (true) with check (true);

-- Premios sugeridos (solo si la tabla está vacía)
insert into public.ruleta_premios (nombre, descripcion, tipo, peso, color, orden)
select * from (values
  ('Termo HCD', 'Termo con la marca Hablando con Datos.', 'fisico', 12, '#8B1A1A', 1),
  ('Llavero HCD', 'Llavero de la marca.', 'fisico', 18, '#c9a24a', 2),
  ('15% en tu siguiente curso', 'Descuento en cualquier curso del Campus o presencial.', 'descuento', 16, '#b3263a', 3),
  ('Membresía con 50% de descuento', 'Primer mes de la membresía HCD a mitad de precio.', 'membresia', 12, '#1f1418', 4),
  ('Tarjeta Amazon $200', 'Tarjeta de regalo digital.', 'tarjeta', 4, '#e08a2c', 5),
  ('2 boletos de cine', 'Boletos para cualquier función 2D.', 'experiencia', 6, '#5b3a8a', 6),
  ('Sigue participando', 'Esta vez no tocó premio, ¡gira otra vez!', 'nada', 32, '#9c8a90', 7)
) as v(nombre, descripcion, tipo, peso, color, orden)
where not exists (select 1 from public.ruleta_premios);

-- 4) Fichas automáticas: cada lección terminada dentro del plazo (desde el pago)
create or replace function public.ruleta_fichas_por_leccion() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cfg record; v_ins record; v_tipo text;
begin
  select * into v_cfg from ruleta_config where id = 1;
  if v_cfg.id is null or not v_cfg.activa or coalesce(v_cfg.fichas_por_leccion, 0) <= 0 then return new; end if;
  select tipo into v_tipo from autogestivo_lecciones where id = new.leccion_id and autogestivo_id = new.autogestivo_id;
  if v_tipo is null or v_tipo = 'examen' then return new; end if;
  select i.pagado_at, coalesce(a.dias_para_terminar, 30) as dias, a.titulo into v_ins
    from campus_inscripciones i join autogestivos a on a.id = i.autogestivo_id
    where i.autogestivo_id = new.autogestivo_id and i.participante_id = new.participante_id and i.estado = 'pagado' limit 1;
  if v_ins.pagado_at is null or now() > v_ins.pagado_at + make_interval(days => v_ins.dias) then return new; end if;
  insert into ruleta_movimientos (participante_id, delta, concepto, autogestivo_id, leccion_id)
  values (new.participante_id, v_cfg.fichas_por_leccion, 'Lección terminada a tiempo · ' || v_ins.titulo, new.autogestivo_id, new.leccion_id)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists ruleta_fichas_trg on public.autogestivo_progreso;
create trigger ruleta_fichas_trg after insert on public.autogestivo_progreso for each row execute function public.ruleta_fichas_por_leccion();

-- 5) Condiciones para cobrar un premio
-- a) Terminó a tiempo algún curso del Campus (todas las lecciones, sin contar examen, antes del plazo)
create or replace function public.campus_termino_a_tiempo(p_participante uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from campus_inscripciones i join autogestivos a on a.id = i.autogestivo_id
    where i.participante_id = p_participante and i.estado = 'pagado' and i.pagado_at is not null
      and exists (select 1 from autogestivo_lecciones l where l.autogestivo_id = a.id and l.tipo <> 'examen')
      and not exists (
        select 1 from autogestivo_lecciones l where l.autogestivo_id = a.id and l.tipo <> 'examen'
          and not exists (select 1 from autogestivo_progreso p where p.leccion_id = l.id and p.participante_id = p_participante
                          and p.completada_at <= i.pagado_at + make_interval(days => coalesce(a.dias_para_terminar, 30)))))
$$;

-- b) Alguien a quien recomendó compró un curso del Campus después de ganar el premio
create or replace function public.campus_referido_compro(p_participante uuid, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from participantes r join campus_inscripciones i on i.participante_id = r.id
    where r.referido_por = p_participante and r.id <> p_participante and i.estado = 'pagado' and coalesce(i.pagado_at, i.created_at) >= p_desde)
$$;

-- Vista para el admin con el estado calculado de cada premio
create or replace view public.ruleta_ganados_v with (security_invoker = true) as
select g.*, p.nombre as participante_nombre, p.correo as participante_correo, p.whatsapp as participante_whatsapp, p.id_empleado,
  public.campus_termino_a_tiempo(g.participante_id) as curso_ok,
  public.campus_referido_compro(g.participante_id, g.created_at) as referido_ok
from public.ruleta_ganados g join public.participantes p on p.id = g.participante_id;

-- 6) Funciones del alumno
create or replace function public.ruleta_resumen(p_participante uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_cfg record; v_saldo int; v_premios jsonb; v_codigo text;
begin
  select * into v_cfg from ruleta_config where id = 1;
  select coalesce(sum(delta), 0) into v_saldo from ruleta_movimientos where participante_id = p_participante;
  select codigo_referido into v_codigo from participantes where id = p_participante;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'premio', g.premio_nombre, 'tipo', g.premio_tipo, 'estado', g.estado, 'fecha', g.created_at,
           'curso_ok', campus_termino_a_tiempo(p_participante), 'referido_ok', campus_referido_compro(p_participante, g.created_at)) order by g.created_at desc), '[]'::jsonb)
    into v_premios from ruleta_ganados g where g.participante_id = p_participante and g.premio_tipo <> 'nada' and g.estado <> 'cancelado';
  return jsonb_build_object('saldo', v_saldo, 'costo', coalesce(v_cfg.costo_giro, 3), 'activa', coalesce(v_cfg.activa, false),
    'fichas_por_leccion', coalesce(v_cfg.fichas_por_leccion, 1), 'mensaje', v_cfg.mensaje, 'codigo_referido', v_codigo, 'premios', v_premios);
end $$;

-- El premio se sortea en el servidor (el navegador solo anima la ruleta hacia el resultado)
create or replace function public.ruleta_girar(p_participante uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cfg record; v_saldo int; v_total int; v_r numeric; v_acum int := 0; pr record; v_gan record;
begin
  select * into v_cfg from ruleta_config where id = 1;
  if v_cfg.id is null or not v_cfg.activa then return jsonb_build_object('error', 'La ruleta está en pausa por ahora.'); end if;
  perform 1 from participantes where id = p_participante for update;
  if not found then return jsonb_build_object('error', 'Alumno no encontrado.'); end if;
  select coalesce(sum(delta), 0) into v_saldo from ruleta_movimientos where participante_id = p_participante;
  if v_saldo < v_cfg.costo_giro then return jsonb_build_object('error', 'Aún no tienes fichas suficientes. Termina más lecciones a tiempo.'); end if;
  select coalesce(sum(peso), 0) into v_total from ruleta_premios where activo and peso > 0 and (stock is null or stock > 0);
  if v_total = 0 then return jsonb_build_object('error', 'No hay premios disponibles en este momento.'); end if;
  v_r := random() * v_total;
  for pr in select * from ruleta_premios where activo and peso > 0 and (stock is null or stock > 0) order by orden, created_at loop
    v_acum := v_acum + pr.peso;
    if v_r < v_acum then exit; end if;
  end loop;
  insert into ruleta_movimientos (participante_id, delta, concepto) values (p_participante, -v_cfg.costo_giro, 'Giro de ruleta: ' || pr.nombre);
  if pr.stock is not null then update ruleta_premios set stock = stock - 1 where id = pr.id; end if;
  insert into ruleta_ganados (participante_id, premio_id, premio_nombre, premio_tipo, estado)
  values (p_participante, pr.id, pr.nombre, pr.tipo, case when pr.tipo = 'nada' then 'cancelado' else 'bloqueado' end) returning * into v_gan;
  if pr.tipo <> 'nada' then
    insert into notificaciones (tipo, titulo, mensaje, link)
    values ('ruleta', 'Premio en la ruleta', (select nombre from participantes where id = p_participante) || ' ganó: ' || pr.nombre, '/admin/autogestivos');
  end if;
  return jsonb_build_object('premio_id', pr.id, 'premio', pr.nombre, 'tipo', pr.tipo, 'descripcion', pr.descripcion, 'saldo', v_saldo - v_cfg.costo_giro);
end $$;

-- Liga de recomendación: registra quién recomendó al alumno (solo si aún no tiene y no es él mismo)
create or replace function public.campus_asignar_referido(p_participante uuid, p_codigo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ref uuid;
begin
  if coalesce(trim(p_codigo), '') = '' then return; end if;
  select id into v_ref from participantes where upper(codigo_referido) = upper(trim(p_codigo)) limit 1;
  if v_ref is null or v_ref = p_participante then return; end if;
  update participantes set referido_por = v_ref where id = p_participante and referido_por is null;
end $$;

grant execute on function public.ruleta_resumen(uuid) to anon, authenticated;
grant execute on function public.ruleta_girar(uuid) to anon, authenticated;
grant execute on function public.campus_asignar_referido(uuid, text) to anon, authenticated;
grant execute on function public.campus_termino_a_tiempo(uuid) to authenticated;
grant execute on function public.campus_referido_compro(uuid, timestamptz) to authenticated;
grant select on public.ruleta_ganados_v to authenticated;
