-- ════════════════════════════════════════════════════════════════════
-- Campus autogestivo · inscripciones, pagos por transferencia, cupones
-- y contenido inicial de 5 cursos (Core Tools, AMEF, RyR, TISAX, MSA).
-- Requiere haber ejecutado antes sql_campus_autogestivos_cintas.sql.
-- Ejecutar UNA vez en Supabase → SQL Editor (se puede volver a correr).
-- ════════════════════════════════════════════════════════════════════

-- 1) Más datos para la ficha pública del curso
alter table public.autogestivos add column if not exists slug text;
alter table public.autogestivos add column if not exists subtitulo text;
alter table public.autogestivos add column if not exists precio numeric(10,2);        -- null = aún no está a la venta
alter table public.autogestivos add column if not exists precio_antes numeric(10,2);  -- precio tachado (opcional)
alter table public.autogestivos add column if not exists que_aprenderas text[] not null default '{}';
alter table public.autogestivos add column if not exists dirigido_a text;
alter table public.autogestivos add column if not exists requisitos text;
alter table public.autogestivos add column if not exists instructor text;
alter table public.autogestivos add column if not exists video_promo_url text;
create unique index if not exists autogestivos_slug_idx on public.autogestivos (slug) where slug is not null;

-- 2) Lecciones: actividades, examen y caso con resolución; vista previa gratis
alter table public.autogestivo_lecciones drop constraint if exists autogestivo_lecciones_tipo_check;
alter table public.autogestivo_lecciones add constraint autogestivo_lecciones_tipo_check
  check (tipo in ('video','lectura','archivo','actividad','examen','caso'));
alter table public.autogestivo_lecciones add column if not exists resolucion text;      -- solo para tipo 'caso'
alter table public.autogestivo_lecciones add column if not exists vista_previa boolean not null default false;
alter table public.autogestivo_progreso add column if not exists respuesta text;        -- respuesta del alumno al caso / actividad
drop policy if exists agp_update on public.autogestivo_progreso;
create policy agp_update on public.autogestivo_progreso for update to anon using (true) with check (true);

-- 3) Datos de pago (una sola fila, editable desde el admin)
create table if not exists public.campus_config (
  id int primary key default 1 check (id = 1),
  banco text, titular text, clabe text, cuenta text,
  instrucciones text,
  whatsapp text, correo text,
  mercadopago_activo boolean not null default false,
  mercadopago_link text,
  updated_at timestamptz not null default now()
);
insert into public.campus_config (id, instrucciones, whatsapp)
values (1, 'Haz tu transferencia por el monto exacto y sube tu comprobante. Activamos tu acceso en cuanto lo validemos.', '522223549353')
on conflict (id) do nothing;

-- 4) Cupones y códigos de promoción
create table if not exists public.campus_cupones (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  descripcion text,
  tipo text not null default 'porcentaje' check (tipo in ('porcentaje','monto')),
  valor numeric(10,2) not null check (valor > 0),
  autogestivo_id uuid references public.autogestivos(id) on delete cascade, -- null = todos los cursos
  usos_max int,
  usos int not null default 0,
  vigente_hasta date,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists campus_cupones_codigo_idx on public.campus_cupones (upper(codigo));

-- 5) Inscripciones
create table if not exists public.campus_inscripciones (
  id uuid primary key default gen_random_uuid(),
  folio text unique,
  autogestivo_id uuid not null references public.autogestivos(id) on delete cascade,
  participante_id uuid not null references public.participantes(id) on delete cascade,
  nombre text, correo text, whatsapp text,
  precio_lista numeric(10,2) not null default 0,
  descuento numeric(10,2) not null default 0,
  monto numeric(10,2) not null default 0,
  cupon_codigo text,
  metodo text not null default 'transferencia' check (metodo in ('transferencia','mercadopago','cupon','gratis','cortesia')),
  estado text not null default 'pendiente_pago' check (estado in ('pendiente_pago','comprobante_enviado','pagado','rechazado','cancelado')),
  comprobante_ruta text,
  referencia text,
  notas_admin text,
  pagado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (autogestivo_id, participante_id)
);
create index if not exists campus_inscripciones_estado_idx on public.campus_inscripciones (estado, created_at desc);
create sequence if not exists public.campus_inscripciones_folio_seq start 1;
create or replace function public.campus_inscripciones_antes()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and (new.folio is null or new.folio = '') then
    new.folio := 'CAM-' || lpad(nextval('public.campus_inscripciones_folio_seq')::text, 4, '0');
  end if;
  if new.estado = 'pagado' and new.pagado_at is null then new.pagado_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_campus_inscripciones_antes on public.campus_inscripciones;
create trigger trg_campus_inscripciones_antes before insert or update on public.campus_inscripciones
  for each row execute function public.campus_inscripciones_antes();

-- 6) Seguridad
alter table public.campus_config enable row level security;
alter table public.campus_cupones enable row level security;
alter table public.campus_inscripciones enable row level security;
drop policy if exists cfg_select on public.campus_config;
drop policy if exists cfg_admin on public.campus_config;
create policy cfg_select on public.campus_config for select to anon, authenticated using (true);
create policy cfg_admin on public.campus_config for all to authenticated using (true) with check (true);
-- Cupones e inscripciones: solo el admin los lee directo; el público usa las funciones de abajo
drop policy if exists cup_admin on public.campus_cupones;
create policy cup_admin on public.campus_cupones for all to authenticated using (true) with check (true);
drop policy if exists ins_admin on public.campus_inscripciones;
create policy ins_admin on public.campus_inscripciones for all to authenticated using (true) with check (true);

-- Comprobantes: carpeta PRIVADA. El alumno sube; solo el admin puede verlos.
insert into storage.buckets (id, name, public) values ('campus-comprobantes', 'campus-comprobantes', false)
on conflict (id) do update set public = false;
drop policy if exists "campus comprobantes sube" on storage.objects;
drop policy if exists "campus comprobantes admin" on storage.objects;
create policy "campus comprobantes sube" on storage.objects for insert to anon, authenticated with check (bucket_id = 'campus-comprobantes');
create policy "campus comprobantes admin" on storage.objects for select to authenticated using (bucket_id = 'campus-comprobantes');

-- 7) Funciones públicas (se ejecutan con permisos controlados)
create or replace function public.campus_calcular(p_autogestivo uuid, p_cupon text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; cup record; v_desc numeric := 0; v_msg text := null; v_ok boolean := false;
begin
  select id, precio, activo into c from autogestivos where id = p_autogestivo;
  if c.id is null or not c.activo then return jsonb_build_object('error', 'Curso no disponible'); end if;
  if c.precio is null then return jsonb_build_object('error', 'Este curso aún no está a la venta'); end if;
  if coalesce(trim(p_cupon), '') <> '' then
    select * into cup from campus_cupones where upper(codigo) = upper(trim(p_cupon)) limit 1;
    if cup.id is null or not cup.activo then v_msg := 'El código no existe o ya no está activo.';
    elsif cup.vigente_hasta is not null and cup.vigente_hasta < (now() at time zone 'America/Mexico_City')::date then v_msg := 'El código ya venció.';
    elsif cup.usos_max is not null and cup.usos >= cup.usos_max then v_msg := 'El código ya alcanzó su límite de usos.';
    elsif cup.autogestivo_id is not null and cup.autogestivo_id <> p_autogestivo then v_msg := 'El código no aplica para este curso.';
    else
      v_ok := true;
      v_desc := case when cup.tipo = 'porcentaje' then round(c.precio * least(cup.valor, 100) / 100, 2) else least(cup.valor, c.precio) end;
      v_msg := 'Código aplicado.';
    end if;
  end if;
  return jsonb_build_object('precio', c.precio, 'descuento', v_desc, 'total', greatest(c.precio - v_desc, 0),
    'cupon_valido', v_ok, 'mensaje', v_msg);
end $$;

create or replace function public.campus_inscribir(p_autogestivo uuid, p_nombre text, p_correo text, p_whatsapp text, p_cupon text, p_participante uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  calc jsonb; v_correo text := lower(trim(coalesce(p_correo, ''))); v_part record; v_nuevo boolean := false;
  v_pass text := null; v_id_emp text; v_ins record; v_total numeric; v_titulo text;
begin
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then return jsonb_build_object('error', 'Escribe un correo válido.'); end if;
  if length(trim(coalesce(p_nombre, ''))) < 3 then return jsonb_build_object('error', 'Escribe tu nombre completo.'); end if;
  calc := campus_calcular(p_autogestivo, p_cupon);
  if calc ? 'error' then return calc; end if;
  if coalesce(trim(p_cupon), '') <> '' and not (calc->>'cupon_valido')::boolean then
    return jsonb_build_object('error', calc->>'mensaje');
  end if;
  select titulo into v_titulo from autogestivos where id = p_autogestivo;

  select * into v_part from participantes where id = p_participante;
  if v_part.id is null then
    select * into v_part from participantes where lower(correo) = v_correo order by created_at limit 1;
  end if;
  if v_part.id is null then
    v_id_emp := siguiente_id('ALU', 'participantes', 'id_empleado');
    v_pass := substr(md5(random()::text || clock_timestamp()::text), 1, 6);
    insert into participantes (nombre, correo, whatsapp, tipo, id_empleado, portal_password)
    values (trim(p_nombre), v_correo, nullif(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), ''), 'individual', v_id_emp, v_pass)
    returning * into v_part;
    v_nuevo := true;
  elsif v_part.id_empleado is null then
    v_id_emp := siguiente_id('ALU', 'participantes', 'id_empleado');
    update participantes set id_empleado = v_id_emp where id = v_part.id;
  end if;

  select * into v_ins from campus_inscripciones where autogestivo_id = p_autogestivo and participante_id = v_part.id;
  if v_ins.id is null then
    v_total := (calc->>'total')::numeric;
    insert into campus_inscripciones (autogestivo_id, participante_id, nombre, correo, whatsapp, precio_lista, descuento, monto, cupon_codigo, metodo, estado)
    values (p_autogestivo, v_part.id, trim(p_nombre), v_correo, nullif(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), ''),
      (calc->>'precio')::numeric, (calc->>'descuento')::numeric, v_total,
      case when (calc->>'cupon_valido')::boolean then upper(trim(p_cupon)) end,
      case when v_total = 0 then (case when (calc->>'cupon_valido')::boolean then 'cupon' else 'gratis' end) else 'transferencia' end,
      case when v_total = 0 then 'pagado' else 'pendiente_pago' end)
    returning * into v_ins;
    if (calc->>'cupon_valido')::boolean then
      update campus_cupones set usos = usos + 1 where upper(codigo) = upper(trim(p_cupon));
    end if;
    insert into notificaciones (tipo, titulo, mensaje, link)
    values ('campus', 'Nueva inscripción al Campus', trim(p_nombre) || ' se inscribió a ' || v_titulo ||
      case when v_total = 0 then ' (acceso inmediato)' else ' · $' || v_total || ' pendiente de pago' end, '/admin/autogestivos');
  end if;

  return jsonb_build_object(
    'inscripcion_id', v_ins.id, 'folio', v_ins.folio, 'estado', v_ins.estado, 'monto', v_ins.monto,
    'precio', v_ins.precio_lista, 'descuento', v_ins.descuento,
    'cuenta_nueva', v_nuevo,
    -- Solo a una cuenta recién creada se le devuelven sus datos de acceso
    'id_empleado', case when v_nuevo then v_part.id_empleado end,
    'password', v_pass,
    'participante_id', case when v_nuevo or p_participante is not null then v_part.id end
  );
end $$;

create or replace function public.campus_enviar_comprobante(p_inscripcion uuid, p_participante uuid, p_ruta text, p_referencia text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_ins record;
begin
  select * into v_ins from campus_inscripciones where id = p_inscripcion and participante_id = p_participante;
  if v_ins.id is null then return jsonb_build_object('error', 'No encontramos tu inscripción.'); end if;
  if v_ins.estado not in ('pendiente_pago', 'rechazado', 'comprobante_enviado') then return jsonb_build_object('error', 'Esta inscripción ya no requiere comprobante.'); end if;
  if coalesce(p_ruta, '') !~ '^comprobantes/' then return jsonb_build_object('error', 'Archivo no válido.'); end if;
  update campus_inscripciones set comprobante_ruta = p_ruta, referencia = nullif(trim(coalesce(p_referencia, '')), ''), estado = 'comprobante_enviado'
  where id = v_ins.id;
  insert into notificaciones (tipo, titulo, mensaje, link)
  values ('campus', 'Comprobante de pago recibido', coalesce(v_ins.nombre, 'Un alumno') || ' subió su comprobante (' || v_ins.folio || ')', '/admin/autogestivos');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.campus_mis_inscripciones(p_participante uuid)
returns setof public.campus_inscripciones language sql security definer set search_path = public as $$
  select * from campus_inscripciones where participante_id = p_participante order by created_at desc;
$$;

-- Conteo público de inscritos por curso (para mostrar en el catálogo)
create or replace function public.campus_inscritos()
returns table (autogestivo_id uuid, inscritos bigint) language sql security definer set search_path = public as $$
  select autogestivo_id, count(*) from campus_inscripciones where estado = 'pagado' group by 1;
$$;

grant execute on function public.campus_calcular(uuid, text) to anon, authenticated;
grant execute on function public.campus_inscribir(uuid, text, text, text, text, uuid) to anon, authenticated;
grant execute on function public.campus_enviar_comprobante(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.campus_mis_inscripciones(uuid) to anon, authenticated;
grant execute on function public.campus_inscritos() to anon, authenticated;

-- 8) Contenido inicial de los 5 cursos (se crea solo si no existe; todo se edita desde el admin).
--    Precio vacío = "Próximamente": define el precio en el admin para abrir inscripciones.
do $$
declare v uuid;
begin
-- ───────── CORE TOOLS ─────────
if not exists (select 1 from autogestivos where slug = 'core-tools') then
  insert into autogestivos (slug, titulo, subtitulo, descripcion, nivel, activo, orden, instructor, curso_id, duracion_min,
    que_aprenderas, dirigido_a, requisitos)
  values ('core-tools', 'Core Tools', 'APQP, PPAP, AMEF, MSA y SPC con enfoque AIAG e IATF 16949',
    'Domina las cinco herramientas que la industria automotriz exige a sus proveedores. Aprenderás a planear el lanzamiento de un producto, aprobar partes, analizar riesgos, validar tus sistemas de medición y controlar tus procesos con estadística.',
    'Intermedio', true, 1, 'Hablando con Datos', (select id from cursos where nombre = 'Core Tools' limit 1), 420,
    array['Planear un lanzamiento con las 5 fases del APQP','Preparar un PPAP completo y elegir el nivel de sometimiento','Construir un AMEF con el método AIAG-VDA de 7 pasos','Validar un sistema de medición (MSA) e interpretar un estudio R&R','Leer gráficos de control y calcular Cp y Cpk'],
    'Ingenieros de calidad, procesos, manufactura y proveedores de la industria automotriz.',
    'Conocimientos básicos de procesos de manufactura. No se requiere experiencia previa en estadística.')
  returning id into v;
  insert into autogestivo_lecciones (autogestivo_id, modulo, titulo, tipo, contenido, resolucion, duracion_min, vista_previa, orden) values
  (v,'Módulo 1 · Introducción','Bienvenida y cómo usar el Campus','video','Conoce la ruta del curso, cómo marcar tus lecciones, dónde descargar los manuales y cómo presentar el examen final para obtener tu constancia.',null,5,true,1),
  (v,'Módulo 1 · Introducción','Qué son las Core Tools y por qué las exige IATF 16949','video','Las Core Tools son los métodos de referencia de la AIAG para planear, validar y controlar la calidad de un producto. IATF 16949 las exige a la cadena de suministro automotriz.',null,12,true,2),
  (v,'Módulo 1 · Introducción','Manual del participante','archivo','Descarga el manual del curso: lo usarás en las actividades de cada módulo.',null,2,false,3),
  (v,'Módulo 2 · APQP','Las 5 fases del APQP','video','Planeación, diseño del producto, diseño del proceso, validación y retroalimentación. Qué entra y qué sale de cada fase.',null,18,false,4),
  (v,'Módulo 2 · APQP','Entregables y revisiones de fase','lectura','Cada fase cierra con entregables concretos (DFMEA, diagrama de flujo, PFMEA, plan de control, estudios preliminares de capacidad) y una revisión con la dirección. Sin entregables completos no se avanza de fase.',null,10,false,5),
  (v,'Módulo 2 · APQP','Actividad: arma el cronograma APQP de tu producto','actividad','Elige un producto de tu empresa y arma su cronograma APQP: fases, entregables, responsable y fecha. Usa la plantilla del manual y anota aquí tus dudas o conclusiones.',null,30,false,6),
  (v,'Módulo 3 · PPAP','Los 18 elementos del PPAP','video','Del registro de diseño al certificado de sometimiento de partes (PSW): qué es cada elemento y cómo se evidencia.',null,20,false,7),
  (v,'Módulo 3 · PPAP','Niveles de sometimiento 1 a 5','lectura','El nivel lo define el cliente. El nivel 3 (PSW, muestras y documentación completa) es el predeterminado. Conserva siempre la documentación completa aunque sometas un nivel menor.',null,8,false,8),
  (v,'Módulo 3 · PPAP','Actividad: checklist de tu PPAP','actividad','Con el checklist del manual, revisa un PPAP real o de ejemplo e identifica qué elementos faltan o están incompletos.',null,25,false,9),
  (v,'Módulo 4 · AMEF','AMEF AIAG-VDA en 7 pasos','video','Planeación, estructura, funciones, fallas, riesgos, optimización y documentación. Cómo pasar del RPN a la prioridad de acción (AP).',null,25,false,10),
  (v,'Módulo 4 · AMEF','Prioridad de acción (AP)','lectura','La AP combina severidad, ocurrencia y detección en tablas definidas: Alta, Media o Baja. La severidad pesa más: un efecto de seguridad con ocurrencia moderada exige acción aunque la detección sea buena.',null,10,false,11),
  (v,'Módulo 5 · MSA y SPC','Estudios de MSA: sesgo, linealidad, estabilidad y R&R','video','Antes de confiar en un dato, valida el instrumento. Criterios del %GRR y del número de categorías distintas (ndc).',null,22,false,12),
  (v,'Módulo 5 · MSA y SPC','Gráficos de control y capacidad Cp / Cpk','video','Gráficos X-R e I-MR, reglas de fuera de control y cálculo de capacidad. Cpk ≥ 1.33 como criterio habitual del cliente.',null,25,false,13),
  (v,'Módulo 5 · MSA y SPC','Actividad: calcula Cp y Cpk','actividad','Con los 25 subgrupos del manual calcula la media, la desviación estándar, Cp y Cpk. Escribe aquí tus resultados y si el proceso es capaz.',null,30,false,14),
  (v,'Módulo 6 · Caso final','Caso: reclamo del cliente en el lanzamiento','caso',
   'Tu planta lanzó un soporte metálico hace 6 semanas. El cliente reporta 3 reclamos por barrenos fuera de posición. El PPAP se aprobó en nivel 3, el Cpk del barreno fue 1.45 en la corrida de producción, pero el estudio R&R del calibrador dio 38 % y nadie lo atendió. El PFMEA tiene la operación de barrenado con S=7, O=2, D=3. ¿Qué pasó y qué acciones tomas con cada Core Tool?',
   'Causa raíz probable: el sistema de medición no era confiable (R&R de 38 %, inaceptable > 30 %), por lo que el Cpk de 1.45 no era creíble y la detección real era mucho peor que D=3. Acciones: 1) MSA: contener con un calibrador validado y repetir el R&R hasta < 10–30 %. 2) SPC: recalcular la capacidad con datos de un sistema válido y vigilar con gráfico X-R. 3) AMEF: revaluar ocurrencia y detección y actualizar la AP; agregar el control de medición. 4) Plan de control: incluir la verificación del calibrador y la frecuencia. 5) PPAP: notificar al cliente el cambio y someter de nuevo los elementos afectados. 6) APQP: registrar la lección aprendida para que ningún R&R fuera de criterio pase la fase 4.',
   40,false,15),
  (v,'Módulo 6 · Caso final','Examen final','examen','Presenta el examen para obtener tu constancia con folio y código QR. Necesitas haber completado las lecciones anteriores.',null,20,false,16);
end if;

-- ───────── AMEF ─────────
if not exists (select 1 from autogestivos where slug = 'amef') then
  insert into autogestivos (slug, titulo, subtitulo, descripcion, nivel, activo, orden, instructor, curso_id, duracion_min, que_aprenderas, dirigido_a, requisitos)
  values ('amef', 'AMEF AIAG-VDA', 'Análisis de modo y efecto de falla de diseño y de proceso en 7 pasos',
    'Aprende a anticipar fallas antes de que lleguen al cliente con el método armonizado AIAG-VDA: estructura, funciones, cadena de falla, prioridad de acción y optimización.',
    'Básico', true, 2, 'Hablando con Datos', (select id from cursos where nombre like 'AMEF (An%' limit 1), 300,
    array['Distinguir AMEF de diseño, de proceso y de monitoreo','Construir la cadena modo → efecto → causa','Asignar severidad, ocurrencia y detección con las tablas AIAG-VDA','Priorizar con la AP en lugar del RPN','Definir acciones de optimización y darles seguimiento'],
    'Ingenieros de diseño, procesos y calidad; equipos multidisciplinarios de mejora.', 'Ninguno.')
  returning id into v;
  insert into autogestivo_lecciones (autogestivo_id, modulo, titulo, tipo, contenido, resolucion, duracion_min, vista_previa, orden) values
  (v,'Módulo 1 · Fundamentos','Bienvenida al curso','video','Qué vas a lograr, cómo están organizados los módulos y cómo obtener tu constancia.',null,4,true,1),
  (v,'Módulo 1 · Fundamentos','AMEF de diseño, de proceso y de monitoreo','video','Para qué sirve cada tipo, quién lo elabora y cuándo se actualiza.',null,14,true,2),
  (v,'Módulo 1 · Fundamentos','Manual y formato AMEF AIAG-VDA','archivo','Descarga el manual del curso y el formato de trabajo.',null,2,false,3),
  (v,'Módulo 2 · Pasos 1 a 3','Paso 1: planeación y preparación (5T)','video','Intención, tiempos, equipo, tareas y herramientas: define el alcance antes de llenar el formato.',null,12,false,4),
  (v,'Módulo 2 · Pasos 1 a 3','Pasos 2 y 3: estructura y funciones','video','Árbol de estructura (sistema, elemento, componente o paso del proceso) y las funciones de cada nivel.',null,18,false,5),
  (v,'Módulo 3 · Pasos 4 y 5','Paso 4: análisis de fallas','video','Cómo escribir modo, efecto y causa sin confundirlos y ligarlos en una cadena de falla.',null,18,false,6),
  (v,'Módulo 3 · Pasos 4 y 5','Paso 5: severidad, ocurrencia y detección','lectura','Usa las tablas del manual. La severidad se califica sobre el efecto más grave; la ocurrencia, sobre la causa con sus controles de prevención; la detección, sobre los controles de detección.',null,12,false,7),
  (v,'Módulo 4 · Pasos 6 y 7','Paso 6: optimización y prioridad de acción','video','Cuándo la AP es Alta, Media o Baja y qué acciones reducen realmente el riesgo.',null,16,false,8),
  (v,'Módulo 4 · Pasos 6 y 7','Paso 7: documentación de resultados','lectura','Comunica qué se analizó, qué acciones se tomaron y el riesgo remanente. El AMEF es un documento vivo: se revisa ante cambios y reclamos.',null,8,false,9),
  (v,'Módulo 4 · Pasos 6 y 7','Actividad: elabora tu AMEF de proceso','actividad','Toma una operación de tu planta y llena los 7 pasos en el formato. Anota aquí la falla con la AP más alta y la acción que propones.',null,45,false,10),
  (v,'Módulo 5 · Caso final','Caso: soldadura con poros','caso',
   'En una celda de soldadura MIG aparecen poros en el 2 % de las piezas. El efecto en el cliente es fractura del soporte bajo carga (seguridad). Hoy se controla con inspección visual al 100 %. Califica S, O y D, obtén la AP y propone acciones.',
   'Severidad 9–10 por afectar seguridad. Ocurrencia alrededor de 6 por el 2 % de defecto. La inspección visual es un control de detección débil: D ≈ 7. Con S alta la AP es Alta y obliga a actuar. Acciones de prevención (las más eficaces): controlar flujo y pureza del gas protector, limpieza del material y mantenimiento de la boquilla con frecuencia definida. Acciones de detección: prueba destructiva por lote o ultrasonido en lugar de solo visual. Después recalcula O y D y documenta el riesgo remanente.',
   35,false,11),
  (v,'Módulo 5 · Caso final','Examen final','examen','Presenta el examen para obtener tu constancia.',null,20,false,12);
end if;

-- ───────── RyR ─────────
if not exists (select 1 from autogestivos where slug = 'ryr') then
  insert into autogestivos (slug, titulo, subtitulo, descripcion, nivel, activo, orden, instructor, duracion_min, que_aprenderas, dirigido_a, requisitos)
  values ('ryr', 'Repetibilidad y Reproducibilidad (R&R)', 'Estudios R&R por promedios y rangos y por ANOVA, paso a paso',
    'Aprende a planear, ejecutar e interpretar un estudio R&R para saber si tu sistema de medición sirve para controlar tu proceso.',
    'Intermedio', true, 3, 'Hablando con Datos', 240,
    array['Separar la variación del equipo, de los operadores y de las piezas','Planear un estudio 10 piezas × 3 operadores × 3 ensayos','Calcular el %GRR por promedios y rangos y por ANOVA','Interpretar el número de categorías distintas (ndc)','Decidir si el sistema se acepta, se condiciona o se rechaza'],
    'Metrólogos, técnicos e ingenieros de calidad y laboratorio.', 'Manejo básico de Excel.')
  returning id into v;
  insert into autogestivo_lecciones (autogestivo_id, modulo, titulo, tipo, contenido, resolucion, duracion_min, vista_previa, orden) values
  (v,'Módulo 1 · Fundamentos','Bienvenida y para qué sirve un R&R','video','La variación que ves es la del proceso más la de tu medición. El R&R te dice cuánta es de la medición.',null,8,true,1),
  (v,'Módulo 1 · Fundamentos','Repetibilidad, reproducibilidad y variación de partes','video','EV (equipo), AV (operadores) y PV (piezas): qué representa cada una.',null,14,true,2),
  (v,'Módulo 1 · Fundamentos','Manual y plantilla de cálculo','archivo','Descarga el manual y la plantilla de Excel del estudio.',null,2,false,3),
  (v,'Módulo 2 · Método de promedios y rangos','Cómo planear el estudio','lectura','Selecciona 10 piezas que cubran el rango del proceso, 3 operadores que usen el equipo normalmente y 3 ensayos a ciegas y en orden aleatorio.',null,10,false,4),
  (v,'Módulo 2 · Método de promedios y rangos','Cálculo paso a paso','video','Rangos por operador, promedio de rangos, constantes K1, K2 y K3 y cálculo del %GRR contra la variación total o la tolerancia.',null,22,false,5),
  (v,'Módulo 3 · Método ANOVA','R&R por ANOVA e interacción operador-pieza','video','Cuándo usar ANOVA y cómo leer la tabla y los componentes de varianza.',null,20,false,6),
  (v,'Módulo 4 · Interpretación','%GRR, ndc y decisión','lectura','Menor a 10 %: aceptable. 10–30 %: aceptable según la aplicación y el costo. Mayor a 30 %: no aceptable. El ndc debe ser 5 o mayor.',null,10,false,7),
  (v,'Módulo 4 · Interpretación','Actividad: tu estudio R&R','actividad','Con los datos de 10 piezas, 3 operadores y 3 ensayos del manual calcula el %GRR y el ndc. Escribe aquí tus resultados y tu decisión.',null,40,false,8),
  (v,'Módulo 5 · Caso final','Caso: el calibrador que no distingue','caso',
   'Un estudio R&R dio %GRR = 27 %, con EV = 24 % y AV = 11 %, y ndc = 4. La tolerancia de la característica es ±0.05 mm y la resolución del calibrador es 0.01 mm. ¿El sistema sirve? ¿Qué atacas primero?',
   'No se acepta tal cual: el ndc de 4 es menor a 5 y el %GRR está en zona condicionada. Domina la repetibilidad (EV), así que el problema es el equipo y no los operadores. La resolución de 0.01 mm es apenas 1/10 de la tolerancia total (0.10 mm), en el límite. Acciones: usar un instrumento con resolución de 0.001–0.002 mm o un dispositivo de fijación, revisar desgaste y calibración del equipo, y repetir el estudio. Solo si el EV baja tiene sentido trabajar en método y capacitación de operadores.',
   30,false,9),
  (v,'Módulo 5 · Caso final','Examen final','examen','Presenta el examen para obtener tu constancia. (El administrador debe ligar el examen de este curso).',null,20,false,10);
end if;

-- ───────── TISAX ─────────
if not exists (select 1 from autogestivos where slug = 'tisax') then
  insert into autogestivos (slug, titulo, subtitulo, descripcion, nivel, activo, orden, instructor, curso_id, duracion_min, que_aprenderas, dirigido_a, requisitos)
  values ('tisax', 'TISAX', 'Seguridad de la información para la industria automotriz con VDA ISA',
    'Entiende qué pide TISAX, cómo se organiza el catálogo VDA ISA y cómo prepararte para la evaluación y obtener tus etiquetas.',
    'Básico', true, 4, 'Hablando con Datos', (select id from cursos where nombre = 'TISAX' limit 1), 240,
    array['Qué es TISAX y el papel de ENX','Cómo está organizado el catálogo VDA ISA','Diferencias entre niveles de evaluación AL1, AL2 y AL3','Qué etiquetas pedir según tus clientes','Cómo hacer tu autoevaluación y plan de acciones'],
    'Responsables de TI, seguridad de la información, calidad y dirección de proveedores automotrices.', 'Ninguno.')
  returning id into v;
  insert into autogestivo_lecciones (autogestivo_id, modulo, titulo, tipo, contenido, resolucion, duracion_min, vista_previa, orden) values
  (v,'Módulo 1 · Introducción','Bienvenida y qué es TISAX','video','TISAX es el mecanismo de evaluación e intercambio de resultados de seguridad de la información de la industria automotriz, administrado por ENX.',null,10,true,1),
  (v,'Módulo 1 · Introducción','Manual del participante','archivo','Descarga el manual con la guía de autoevaluación.',null,2,false,2),
  (v,'Módulo 2 · VDA ISA','Estructura del catálogo VDA ISA','video','Seguridad de la información, protección de prototipos y protección de datos; controles y niveles de madurez de 0 a 5.',null,20,false,3),
  (v,'Módulo 2 · VDA ISA','Niveles de madurez','lectura','La meta habitual es nivel 3 (establecido): el proceso está documentado, se aplica y se revisa. Un nivel 2 o menor en un control requerido es un hallazgo.',null,10,false,4),
  (v,'Módulo 3 · Evaluación','Niveles de evaluación AL1, AL2 y AL3','video','Autoevaluación, evaluación remota con evidencia o evaluación en sitio, según la necesidad de protección.',null,16,false,5),
  (v,'Módulo 3 · Evaluación','Etiquetas TISAX','lectura','Información con necesidad de protección alta o muy alta, prototipos (partes, vehículos, pruebas, eventos) y datos personales. Pide solo las que tus clientes requieren.',null,10,false,6),
  (v,'Módulo 4 · Proceso','Registro, evaluación y plan de acciones','video','Registro en el portal de ENX, elección del proveedor de auditoría, evaluación, plan de acciones y publicación de resultados.',null,18,false,7),
  (v,'Módulo 4 · Proceso','Actividad: tu autoevaluación','actividad','Llena la autoevaluación VDA ISA del manual para tu empresa. Escribe aquí los 3 controles con menor madurez.',null,45,false,8),
  (v,'Módulo 5 · Caso final','Caso: proveedor que recibe planos de un prototipo','caso',
   'Tu empresa maquila piezas y tu cliente te enviará planos y piezas físicas de un prototipo aún no presentado al público. Hoy no tienes control de acceso al área de producción ni política de dispositivos móviles. ¿Qué etiquetas y nivel de evaluación necesitas y qué haces primero?',
   'Necesitas la etiqueta de información con protección alta o muy alta (según el cliente) y la de protección de prototipos para partes y componentes; esta última exige evaluación AL3 en sitio. Prioridades: delimitar un área de prototipos con control de acceso y registro de visitantes, prohibir o controlar cámaras y teléfonos en esa área, clasificar y controlar los planos (acceso por necesidad, cifrado, destrucción segura) y firmar acuerdos de confidencialidad. Después registra la evaluación en ENX y prepara la evidencia de nivel de madurez 3.',
   30,false,9),
  (v,'Módulo 5 · Caso final','Examen final','examen','Presenta el examen para obtener tu constancia.',null,20,false,10);
end if;

-- ───────── MSA ─────────
if not exists (select 1 from autogestivos where slug = 'msa') then
  insert into autogestivos (slug, titulo, subtitulo, descripcion, nivel, activo, orden, instructor, curso_id, duracion_min, que_aprenderas, dirigido_a, requisitos)
  values ('msa', 'MSA · Análisis de Sistemas de Medición', 'Sesgo, linealidad, estabilidad, R&R y atributos según AIAG',
    'Asegura que tus decisiones se basen en datos confiables. Aprende a evaluar tus sistemas de medición por variables y por atributos.',
    'Intermedio', true, 5, 'Hablando con Datos', (select id from cursos where nombre like 'MSA (An%' limit 1), 300,
    array['Conceptos de exactitud, precisión y resolución','Estudios de sesgo, linealidad y estabilidad','Estudio R&R e interpretación de %GRR y ndc','Estudios por atributos: acuerdo y kappa','Elegir el estudio correcto para cada característica'],
    'Personal de metrología, calidad, laboratorio y producción.', 'Estadística básica (media y desviación estándar).')
  returning id into v;
  insert into autogestivo_lecciones (autogestivo_id, modulo, titulo, tipo, contenido, resolucion, duracion_min, vista_previa, orden) values
  (v,'Módulo 1 · Conceptos','Bienvenida y qué es un sistema de medición','video','El sistema de medición incluye instrumento, método, operador, ambiente y la pieza.',null,8,true,1),
  (v,'Módulo 1 · Conceptos','Exactitud, precisión y la regla 10 a 1','video','Por qué la resolución debe ser al menos una décima de la tolerancia o de la variación del proceso.',null,14,true,2),
  (v,'Módulo 1 · Conceptos','Manual del participante','archivo','Descarga el manual con las plantillas de cada estudio.',null,2,false,3),
  (v,'Módulo 2 · Estudios de ubicación','Sesgo y linealidad','video','Compara contra un valor de referencia y revisa si el sesgo cambia a lo largo del rango.',null,18,false,4),
  (v,'Módulo 2 · Estudios de ubicación','Estabilidad','lectura','Mide periódicamente un patrón y grafica los resultados en un gráfico de control. Puntos fuera de control indican que el sistema cambió con el tiempo.',null,10,false,5),
  (v,'Módulo 3 · Estudios de variación','Estudio R&R','video','Repetibilidad, reproducibilidad, %GRR y ndc con el método de promedios y rangos.',null,22,false,6),
  (v,'Módulo 4 · Atributos','Estudios por atributos','video','Acuerdo dentro y entre evaluadores, contra el estándar, y estadístico kappa.',null,18,false,7),
  (v,'Módulo 4 · Atributos','Actividad: elige el estudio correcto','actividad','Para cinco características de tu planta indica si son variables o atributos y qué estudio MSA aplicarías a cada una. Escribe aquí tu tabla.',null,30,false,8),
  (v,'Módulo 5 · Caso final','Caso: inspección visual de pintura','caso',
   'Tres inspectores revisan 50 piezas pintadas dos veces cada uno. El acuerdo contra el estándar es 78 %, con kappa de 0.62. Uno de ellos rechaza el doble que los demás. ¿El sistema es aceptable y qué harías?',
   'No es aceptable: una efectividad menor a 80 % y un kappa menor a 0.75 indican acuerdo insuficiente. Que un inspector rechace el doble sugiere un criterio distinto. Acciones: definir catálogos de defectos con fotos y límites, mejorar la iluminación de la estación, recalibrar a los inspectores con piezas patrón y repetir el estudio hasta superar 90 % de acuerdo y kappa de 0.75.',
   30,false,9),
  (v,'Módulo 5 · Caso final','Examen final','examen','Presenta el examen para obtener tu constancia.',null,20,false,10);
end if;
end $$;
