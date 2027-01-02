-- Deshace sql_seguridad_fase2.sql (solo si algo dejó de funcionar). Se puede correr más de una vez.
do $$
declare t text;
begin
  foreach t in array array['ruleta_ganados', 'ruleta_movimientos', 'asistente_config', 'asistente_uso', 'asistente_accesos',
    'asistente_superadmins', 'campus_cupones', 'campus_inscripciones', 'campus_recordatorios', 'vendedores', 'equipo',
    'servicios', 'viaticos_zonas', 'dias_curso', 'examenes', 'cupones'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('grant select, insert, update, delete on public.%I to anon', t);
  end loop;
  foreach t in array array['matriz_puestos', 'auditorias_empresa', 'hallazgos_auditoria', 'empresa_indicadores', 'empresa_rutas', 'autogestivo_progreso'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists hcd_empresa on public.%I', t);
    execute format('drop policy if exists hcd_alumno on public.%I', t);
    execute format('drop policy if exists hcd_abierto on public.%I', t);
    execute format('create policy hcd_abierto on public.%I for all to anon using (true) with check (true)', t);
  end loop;
end $$;
drop policy if exists hcd_empresa_ve on public.solicitudes_asistente;
drop policy if exists sa_anon_select on public.solicitudes_asistente;
create policy sa_anon_select on public.solicitudes_asistente for select to anon using (true);
drop trigger if exists hcd_guardia_participantes on public.participantes;
grant update, delete on public.empresas to anon;
select 'revertido' as estado;
