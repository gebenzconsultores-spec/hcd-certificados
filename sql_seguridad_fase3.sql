-- ══════════════════════════════════════════════════════════════════════════
-- Seguridad · Fase 3: exámenes y constancias solo desde el servidor
-- CÓRRELO después de subir el ZIP (debe existir /api/examen) y con /api/sesion en "configurado": true.
-- 1) La llave pública ya no ve la respuesta correcta de las preguntas.
-- 2) La llave pública ya no puede crear, cambiar ni borrar resultados de examen ni constancias
--    (solo puede sumar el contador de descargas de una constancia).
-- 3) El folio consecutivo solo lo mueven el servidor y el administrador.
-- Se puede correr más de una vez. Reversa al final del archivo (comentada).
-- ══════════════════════════════════════════════════════════════════════════

-- 1) Preguntas: todas las columnas menos respuesta_correcta
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'preguntas' and column_name <> 'respuesta_correcta';
  execute 'revoke select, insert, update, delete on public.preguntas from anon';
  execute format('grant select (%s) on public.preguntas to anon', cols);
end $$;
grant select, insert, update, delete on public.preguntas to authenticated;

-- 2) Resultados y constancias
revoke insert, update, delete on public.resultados_examen from anon;
grant select, insert, update, delete on public.resultados_examen to authenticated;

revoke insert, update, delete on public.certificados from anon;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'certificados' and column_name = 'descargas_count') then
    execute 'grant update (descargas_count, primera_descarga) on public.certificados to anon';
  end if;
end $$;
grant select, insert, update, delete on public.certificados to authenticated;

-- 3) Folios
revoke insert, update, delete on public.consecutivos from anon;
grant select, insert, update, delete on public.consecutivos to authenticated;

-- Comprobación: la respuesta correcta no debe aparecer para anon
select exists (
  select 1 from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'preguntas' and column_name = 'respuesta_correcta' and grantee = 'anon' and privilege_type = 'SELECT'
) as anon_ve_respuesta_correcta;

-- REVERSA (solo si algo falla):
-- grant select, insert, update, delete on public.preguntas, public.resultados_examen, public.certificados, public.consecutivos to anon;
