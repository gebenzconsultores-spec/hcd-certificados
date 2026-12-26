-- Asistente HCD · ajuste (19 dic 2026). Ejecutar UNA vez si ya habías corrido sql_asistente_limites.sql.
--  - Alumnos: solo con membresía. Empresas: solo con plan de pago (sin preguntas de prueba).
--  - Nuevo límite: cursos creados con IA por mes (10).
alter table public.asistente_config add column if not exists limite_cursos_ia_mes int not null default 10;
update public.asistente_config set
  limite_empresa = 0,
  limite_estudiante = 0,
  mensaje_limite_empresa = 'El Asistente HCD se activa con un plan de pago para tu empresa: carga de empleados por Excel, constancias al instante y cotizaciones, sin límite. Solicita la activación y un asesor te contacta.',
  updated_at = now()
where id = 1;
