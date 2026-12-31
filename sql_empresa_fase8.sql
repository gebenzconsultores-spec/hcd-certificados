-- ══════════════════════════════════════════════════════════════════════════
-- Portal de empresa · Fase 8: Cumplimiento
-- Matriz de habilidades (puestos con cursos requeridos), preparación para auditoría
-- (auditorías, hallazgos con 8D) e indicadores mensuales (scrap, reclamos, PPM).
-- Se puede correr más de una vez.
-- ══════════════════════════════════════════════════════════════════════════

create table if not exists public.matriz_puestos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nombre text not null,
  area text,
  critico boolean not null default false,
  requisitos jsonb not null default '[]'::jsonb, -- [{curso, curso_id, norma, vigencia_meses, obligatorio}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists matriz_puestos_empresa_idx on public.matriz_puestos (empresa_id);

create table if not exists public.auditorias_empresa (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nombre text,
  tipo text,
  norma text,
  fecha date,
  auditor text,
  notas text,
  created_at timestamptz not null default now()
);
create index if not exists auditorias_empresa_idx on public.auditorias_empresa (empresa_id, fecha);

create table if not exists public.hallazgos_auditoria (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  auditoria_id uuid references public.auditorias_empresa(id) on delete set null,
  descripcion text not null,
  requisito text,
  area text,
  severidad text not null default 'menor' check (severidad in ('mayor', 'menor', 'observacion', 'oportunidad')),
  paso_8d smallint not null default 0 check (paso_8d between 0 and 8),
  responsable text,
  fecha_compromiso date,
  curso_ligado text,
  notas text,
  estado text not null default 'abierto' check (estado in ('abierto', 'cerrado')),
  cerrado_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hallazgos_auditoria_idx on public.hallazgos_auditoria (empresa_id, estado);

create table if not exists public.empresa_indicadores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  mes date not null,
  scrap_pct numeric,
  reclamos integer,
  ppm numeric,
  notas text,
  updated_at timestamptz not null default now(),
  unique (empresa_id, mes)
);

-- Mismo esquema de acceso que el resto del portal de empresa (pendiente: pasar al servidor)
do $$
declare t text;
begin
  foreach t in array array['matriz_puestos', 'auditorias_empresa', 'hallazgos_auditoria', 'empresa_indicadores'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_acceso', t);
    execute format('create policy %I on public.%I for all to anon, authenticated using (true) with check (true)', t || '_acceso', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;
