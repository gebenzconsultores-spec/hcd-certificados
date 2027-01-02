-- ══════════════════════════════════════════════════════════════════════════
-- Campus · Contenido pagado protegido
-- Córrelo DESPUÉS de subir el ZIP (la función /api/campus ya debe existir).
-- Con la llave pública solo se ve el temario (título, módulo, tipo, duración, orden).
-- Videos, diapositivas, narración, juegos, casos, archivos y respuestas los entrega el servidor
-- únicamente a quien tiene la inscripción pagada (o membresía si el curso es de membresía).
-- Se puede correr más de una vez. Para revertir: grant select on public.autogestivo_lecciones to anon;
-- ══════════════════════════════════════════════════════════════════════════
revoke select, insert, update, delete on public.autogestivo_lecciones from anon;
grant select (id, autogestivo_id, modulo, titulo, tipo, duracion_min, vista_previa, orden, created_at)
  on public.autogestivo_lecciones to anon;
-- Administradores (sesión real) conservan todo
grant select, insert, update, delete on public.autogestivo_lecciones to authenticated;

-- Comprobación: debe decir "temario" en anon
select grantee, string_agg(column_name, ', ' order by column_name) as columnas_visibles
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'autogestivo_lecciones' and privilege_type = 'SELECT' and grantee = 'anon'
group by grantee;
