-- ══════════════════════════════════════════════════════════════════════════
-- Seguridad · Segunda parte: cada empresa y cada alumno solo toca lo suyo
-- CÓRRELO SOLO cuando https://certificados.hablandocondatos.com/api/sesion diga  "token_db_ok": true
-- (significa que la base de datos acepta el token de sesión que entrega el servidor al entrar).
-- Si algo falla, sql_seguridad_fase2_revertir.sql lo deja como estaba.
--
-- 1) Funciones que leen quién es la sesión (hcd_tipo = 'empresa' | 'alumno', hcd_id).
-- 2) Tablas solo del administrador: la llave pública ya no las lee ni las cambia.
-- 3) Tablas de la empresa (matriz, auditorías, hallazgos, indicadores, rutas, solicitudes): solo la propia.
-- 4) Avance del Campus: cada alumno solo el suyo (las fichas de la ruleta ya no se pueden inventar).
-- 5) Empleados/alumnos: solo la empresa dueña o el propio alumno pueden cambiarlos o borrarlos.
-- 6) Empresas: la llave pública no puede modificar ni borrar empresas.
-- Se puede correr más de una vez.
-- ══════════════════════════════════════════════════════════════════════════

-- 1) ¿Quién es la sesión?
create or replace function public.hcd_claims() returns jsonb
language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function public.hcd_tipo() returns text
language sql stable as $$ select public.hcd_claims() ->> 'hcd_tipo' $$;
create or replace function public.hcd_id() returns uuid
language sql stable as $$ select case when (public.hcd_claims() ->> 'hcd_id') ~ '^[0-9a-f-]{36}$' then (public.hcd_claims() ->> 'hcd_id')::uuid end $$;
create or replace function public.hcd_rol() returns text
language sql stable as $$ select coalesce(public.hcd_claims() ->> 'role', current_setting('request.jwt.claim.role', true), 'postgres') $$;
grant execute on function public.hcd_claims(), public.hcd_tipo(), public.hcd_id(), public.hcd_rol() to anon, authenticated;

-- Quita todas las reglas de una tabla (para dejar solo las de este archivo)
create or replace function public.hcd_quitar_politicas(p_tabla text) returns void
language plpgsql as $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = p_tabla loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p_tabla);
  end loop;
end $$;

-- 2) Solo administrador
do $$
declare t text;
begin
  foreach t in array array['ruleta_ganados', 'ruleta_movimientos', 'asistente_config', 'asistente_uso', 'asistente_accesos',
    'asistente_superadmins', 'campus_cupones', 'campus_inscripciones', 'campus_recordatorios', 'vendedores', 'equipo',
    'servicios', 'viaticos_zonas', 'dias_curso', 'examenes', 'cupones'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists hcd_admin on public.%I', t);
    execute format('create policy hcd_admin on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- 3) Tablas de la empresa
do $$
declare t text;
begin
  foreach t in array array['matriz_puestos', 'auditorias_empresa', 'hallazgos_auditoria', 'empresa_indicadores', 'empresa_rutas'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    perform public.hcd_quitar_politicas(t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy hcd_admin on public.%I for all to authenticated using (true) with check (true)', t);
    execute format($p$create policy hcd_empresa on public.%I for all to anon
      using (public.hcd_tipo() = 'empresa' and empresa_id = public.hcd_id())
      with check (public.hcd_tipo() = 'empresa' and empresa_id = public.hcd_id())$p$, t);
  end loop;
end $$;

-- Solicitudes del Asistente: cualquiera puede pedir (también desde la página pública), pero solo ve las suyas
drop policy if exists sa_anon_select on public.solicitudes_asistente;
drop policy if exists hcd_empresa_ve on public.solicitudes_asistente;
create policy hcd_empresa_ve on public.solicitudes_asistente for select to anon
  using (public.hcd_tipo() = 'empresa' and empresa_id = public.hcd_id());

-- 4) Avance del Campus (dispara las fichas de la ruleta)
select public.hcd_quitar_politicas('autogestivo_progreso');
alter table public.autogestivo_progreso enable row level security;
create policy hcd_admin on public.autogestivo_progreso for all to authenticated using (true) with check (true);
create policy hcd_alumno on public.autogestivo_progreso for all to anon
  using (public.hcd_tipo() = 'alumno' and participante_id = public.hcd_id())
  with check (public.hcd_tipo() = 'alumno' and participante_id = public.hcd_id());

-- 5) Empleados / alumnos
create or replace function public.hcd_guardia_participantes() returns trigger
language plpgsql as $$
declare v_t text := public.hcd_tipo(); v_i uuid := public.hcd_id();
begin
  if public.hcd_rol() <> 'anon' then return coalesce(new, old); end if;
  if v_t = 'empresa' and (old.empresa_id = v_i or old.registrado_por_empresa = v_i) then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and v_t = 'alumno' then
    if old.id = v_i then return new; end if;
    -- A otra persona solo se le pueden sumar tokens (premio por recomendación)
    if (to_jsonb(new) - array['tokens_balance', 'tokens_referido_otorgado']) = (to_jsonb(old) - array['tokens_balance', 'tokens_referido_otorgado'])
       and coalesce(new.tokens_balance, 0) >= coalesce(old.tokens_balance, 0) then return new; end if;
  end if;
  raise exception 'Tu sesión venció o no tienes permiso para cambiar estos datos. Vuelve a entrar.' using errcode = '42501';
end $$;
drop trigger if exists hcd_guardia_participantes on public.participantes;
create trigger hcd_guardia_participantes before update or delete on public.participantes
  for each row execute function public.hcd_guardia_participantes();

-- 6) Empresas: altas sí (registro de prueba), cambios y bajas solo admin o servidor
revoke update, delete on public.empresas from anon;

-- Comprobación
select
  (select count(*) from pg_policies where schemaname = 'public' and policyname in ('hcd_empresa', 'hcd_alumno')) as reglas_por_sesion,
  (select count(*) from pg_policies where schemaname = 'public' and policyname = 'hcd_admin') as tablas_con_regla_admin,
  exists (select 1 from pg_trigger where tgname = 'hcd_guardia_participantes') as guardia_participantes;
