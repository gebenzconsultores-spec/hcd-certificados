-- ══════════════════════════════════════════════════════════════════════════
-- Seguridad · Contraseñas de empresa y alumno fuera del alcance de la llave pública
-- CÓRRELO SOLO DESPUÉS de comprobar que
--   https://certificados.hablandocondatos.com/api/sesion
-- muestra  "configurado": true, "llave_ok": true, "coincide_con_portal": true
-- y de entrar una vez al portal de empresa y al de alumno.
--
-- Qué hace:
-- 1) Mueve las contraseñas a la tabla privada claves_portal (solo la leen los administradores
--    y el servidor). En empresas/participantes la columna queda como '••••'.
-- 2) Un disparador guarda ahí cualquier contraseña nueva (altas, cambios del admin, del servidor).
-- 3) Con la llave pública ya no se puede CAMBIAR la contraseña de nadie.
-- 4) Girar la ruleta y gastar preguntas del Asistente como empresa/alumno solo desde el servidor.
-- Se puede correr más de una vez.
-- ══════════════════════════════════════════════════════════════════════════

create table if not exists public.claves_portal (
  tabla text not null check (tabla in ('empresas', 'participantes')),
  fila_id uuid not null,
  clave text not null,
  updated_at timestamptz not null default now(),
  primary key (tabla, fila_id)
);
alter table public.claves_portal enable row level security;
revoke all on public.claves_portal from anon;
drop policy if exists claves_portal_admin on public.claves_portal;
create policy claves_portal_admin on public.claves_portal for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.claves_portal to authenticated;

-- 1) Migrar las contraseñas actuales (antes de crear el disparador)
drop trigger if exists empresas_clave_trg on public.empresas;
drop trigger if exists participantes_clave_trg on public.participantes;

insert into public.claves_portal (tabla, fila_id, clave)
select 'empresas', id, portal_password from public.empresas
where portal_password is not null and portal_password <> '••••' and trim(portal_password) <> ''
on conflict (tabla, fila_id) do update set clave = excluded.clave, updated_at = now();

insert into public.claves_portal (tabla, fila_id, clave)
select 'participantes', id, portal_password from public.participantes
where portal_password is not null and portal_password <> '••••' and trim(portal_password) <> ''
on conflict (tabla, fila_id) do update set clave = excluded.clave, updated_at = now();

update public.empresas set portal_password = '••••'
where portal_password is not null and portal_password <> '••••' and trim(portal_password) <> '';
update public.participantes set portal_password = '••••'
where portal_password is not null and portal_password <> '••••' and trim(portal_password) <> '';

-- 2) y 3) Disparador
create or replace function public.guardar_clave_portal() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_rol text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                               (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), 'postgres');
begin
  if tg_op = 'UPDATE' then
    if new.portal_password is not distinct from old.portal_password then return new; end if;
    -- Con la llave pública no se cambian contraseñas (se hace en el servidor o desde el panel de admin)
    if v_rol = 'anon' or new.portal_password = '••••' then
      new.portal_password := old.portal_password;
      return new;
    end if;
  end if;
  if new.portal_password is null or trim(new.portal_password) = '' then
    if tg_op = 'UPDATE' then delete from claves_portal where tabla = tg_table_name and fila_id = new.id; end if;
    new.portal_password := null;
    return new;
  end if;
  if new.portal_password = '••••' then return new; end if;
  insert into claves_portal (tabla, fila_id, clave) values (tg_table_name, new.id, new.portal_password)
  on conflict (tabla, fila_id) do update set clave = excluded.clave, updated_at = now();
  new.portal_password := '••••';
  return new;
end $$;

create trigger empresas_clave_trg before insert or update of portal_password on public.empresas
  for each row execute function public.guardar_clave_portal();
create trigger participantes_clave_trg before insert or update of portal_password on public.participantes
  for each row execute function public.guardar_clave_portal();

-- Si se borra la empresa o el alumno, se borra su contraseña
create or replace function public.borrar_clave_portal() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from claves_portal where tabla = tg_table_name and fila_id = old.id; return old; end $$;
drop trigger if exists empresas_clave_del on public.empresas;
drop trigger if exists participantes_clave_del on public.participantes;
create trigger empresas_clave_del after delete on public.empresas for each row execute function public.borrar_clave_portal();
create trigger participantes_clave_del after delete on public.participantes for each row execute function public.borrar_clave_portal();

-- 4) Ruleta y cuota del Asistente: solo servidor y administradores
revoke execute on function public.ruleta_girar(uuid) from public, anon;
grant execute on function public.ruleta_girar(uuid) to authenticated, service_role;
revoke execute on function public.asistente_consumir(text, text) from public, anon;
grant execute on function public.asistente_consumir(text, text) to authenticated, service_role;

-- Comprobación: debe decir 0 contraseñas visibles
select
  (select count(*) from public.empresas where portal_password is not null and portal_password <> '••••') as empresas_con_clave_visible,
  (select count(*) from public.participantes where portal_password is not null and portal_password <> '••••') as alumnos_con_clave_visible,
  (select count(*) from public.claves_portal) as claves_protegidas;
