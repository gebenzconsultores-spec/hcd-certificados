-- Asistente HCD · Empresas: 5 preguntas de prueba sin costo; después, plan de pago.
-- (El administrador puede cambiar el número en Admin → Configuración → Asistente HCD, o dar acceso ilimitado a una empresa.)
update public.asistente_config set
  limite_empresa = 5,
  mensaje_limite_empresa = 'Usaste tus 5 preguntas de prueba del Asistente HCD. Con el plan de pago lo usas sin límite: carga de empleados por Excel, constancias al instante, rutas de capacitación y cotizaciones. Solicita la activación y un asesor te contacta.',
  updated_at = now()
where id = 1;
select limite_empresa, limite_estudiante from public.asistente_config where id = 1;
