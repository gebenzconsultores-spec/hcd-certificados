-- ════════════════════════════════════════════════════════════════════
-- Campus · cursos autogestivos (videos dentro de la plataforma) · cintas
-- Ejecutar UNA vez en Supabase → SQL Editor (se puede volver a correr).
-- ════════════════════════════════════════════════════════════════════

-- 1) Cursos autogestivos
create table if not exists public.autogestivos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descripcion text,
  imagen_url text,
  duracion_min int,
  nivel text,                                   -- Básico, Intermedio, Avanzado
  curso_id uuid references public.cursos(id) on delete set null, -- examen final (opcional) = examen de este curso
  solo_membresia boolean not null default false, -- true: solo alumnos con membresía activa
  activo boolean not null default false,         -- borrador hasta publicarlo
  orden int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.autogestivo_lecciones (
  id uuid primary key default gen_random_uuid(),
  autogestivo_id uuid not null references public.autogestivos(id) on delete cascade,
  modulo text,                                  -- nombre del módulo (agrupa lecciones)
  titulo text not null,
  tipo text not null default 'video' check (tipo in ('video','lectura','archivo')),
  video_url text,                               -- YouTube, Vimeo, Drive o archivo subido
  archivo_url text,                             -- PDF / material descargable
  contenido text,                               -- texto de la lección
  duracion_min int,
  orden int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists autogestivo_lecciones_curso_idx on public.autogestivo_lecciones (autogestivo_id, orden);

create table if not exists public.autogestivo_progreso (
  id uuid primary key default gen_random_uuid(),
  participante_id uuid not null references public.participantes(id) on delete cascade,
  autogestivo_id uuid not null references public.autogestivos(id) on delete cascade,
  leccion_id uuid not null references public.autogestivo_lecciones(id) on delete cascade,
  completada_at timestamptz not null default now(),
  unique (participante_id, leccion_id)
);
create index if not exists autogestivo_progreso_part_idx on public.autogestivo_progreso (participante_id, autogestivo_id);

-- 2) Niveles (cintas)
create table if not exists public.niveles_cinta (
  id uuid primary key default gen_random_uuid(),
  orden int not null,
  nombre text not null,
  color text not null,            -- color de la cinta
  min_cursos int not null default 0,
  requisitos text[] not null default '{}', -- palabras clave de cursos obligatorios (todas deben cumplirse)
  descripcion text,
  created_at timestamptz not null default now()
);
insert into public.niveles_cinta (orden, nombre, color, min_cursos, requisitos, descripcion)
select * from (values
  (1, 'Cinta blanca',   '#f4f1ea', 1, '{}'::text[], 'Tu primer curso aprobado.'),
  (2, 'Cinta amarilla', '#f2c230', 2, '{}'::text[], 'Dos cursos aprobados.'),
  (3, 'Cinta naranja',  '#ee8a2e', 3, '{}'::text[], 'Tres cursos aprobados.'),
  (4, 'Cinta verde',    '#2f9e5a', 5, '{}'::text[], 'Cinco cursos aprobados.'),
  (5, 'Cinta azul',     '#2370cd', 7, '{}'::text[], 'Siete cursos aprobados.'),
  (6, 'Cinta café',     '#7a4b2a', 9, '{}'::text[], 'Nueve cursos aprobados.'),
  (7, 'Cinta negra',    '#1a1517', 0, array['Core Tools','APQP','PPAP','AMEF','MSA','Plan de Control','SPC'], 'Dominas las Core Tools: el curso completo y cada herramienta por separado.')
) as v(orden, nombre, color, min_cursos, requisitos, descripcion)
where not exists (select 1 from public.niveles_cinta);

-- 3) Seguridad: todos leen; el admin (sesión iniciada) edita; el alumno solo marca su avance
alter table public.autogestivos enable row level security;
alter table public.autogestivo_lecciones enable row level security;
alter table public.autogestivo_progreso enable row level security;
alter table public.niveles_cinta enable row level security;

drop policy if exists ag_select on public.autogestivos;
drop policy if exists ag_admin on public.autogestivos;
create policy ag_select on public.autogestivos for select to anon, authenticated using (true);
create policy ag_admin on public.autogestivos for all to authenticated using (true) with check (true);

drop policy if exists agl_select on public.autogestivo_lecciones;
drop policy if exists agl_admin on public.autogestivo_lecciones;
create policy agl_select on public.autogestivo_lecciones for select to anon, authenticated using (true);
create policy agl_admin on public.autogestivo_lecciones for all to authenticated using (true) with check (true);

drop policy if exists agp_select on public.autogestivo_progreso;
drop policy if exists agp_insert on public.autogestivo_progreso;
drop policy if exists agp_delete on public.autogestivo_progreso;
drop policy if exists agp_admin on public.autogestivo_progreso;
create policy agp_select on public.autogestivo_progreso for select to anon, authenticated using (true);
create policy agp_insert on public.autogestivo_progreso for insert to anon with check (true);
create policy agp_delete on public.autogestivo_progreso for delete to anon using (true);
create policy agp_admin on public.autogestivo_progreso for all to authenticated using (true) with check (true);

drop policy if exists nc_select on public.niveles_cinta;
drop policy if exists nc_admin on public.niveles_cinta;
create policy nc_select on public.niveles_cinta for select to anon, authenticated using (true);
create policy nc_admin on public.niveles_cinta for all to authenticated using (true) with check (true);

-- 4) Almacenamiento para videos, imágenes y material (público para reproducirlos)
insert into storage.buckets (id, name, public)
values ('autogestivos', 'autogestivos', true)
on conflict (id) do update set public = true;

drop policy if exists "autogestivos lectura" on storage.objects;
drop policy if exists "autogestivos admin sube" on storage.objects;
drop policy if exists "autogestivos admin cambia" on storage.objects;
drop policy if exists "autogestivos admin borra" on storage.objects;
create policy "autogestivos lectura" on storage.objects for select to anon, authenticated using (bucket_id = 'autogestivos');
create policy "autogestivos admin sube" on storage.objects for insert to authenticated with check (bucket_id = 'autogestivos');
create policy "autogestivos admin cambia" on storage.objects for update to authenticated using (bucket_id = 'autogestivos');
create policy "autogestivos admin borra" on storage.objects for delete to authenticated using (bucket_id = 'autogestivos');
