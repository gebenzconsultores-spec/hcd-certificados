// Motor del Asistente HCD.
// 1) Si la IA está conectada (/api/asistente), ella interpreta la intención.
// 2) Si no, se usan reglas en español ("modo de prueba").
// Las acciones que escriben datos SIEMPRE se muestran primero y se ejecutan solo al confirmar.
import { generarYAbrirCertificado } from '../lib/certificado'
import { otorgarTokens } from '../lib/tokens'
import { normalizar, esNegacion, esAfirmacion, plural, extraerPersonas } from './texto.js'
import { leerArchivoEmpleados, compararConExistentes, ETIQUETA_ACCION, descargarPlantillaEmpleados } from './excel.js'
import {
  catalogoCursos, empleadosDeEmpresa, guardarEmpleados, buscarConstancias, pendientesExamen,
  buscarParticipantes, buscarEmpresas, crearSolicitud, resumenAdmin,
} from './datos.js'
import { nuevoFlujo, aplicarMensaje, siguientePregunta, faltantes, filasResumen, datosSolicitud } from './cotizacion.js'
import { interpretarConIA } from './ia.js'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const fecha = d => d ? new Date(d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

let siguienteId = 1
export const bot = (texto, extra = {}) => ({ id: siguienteId++, de: 'bot', texto, ...extra })
export const yo = (texto, extra = {}) => ({ id: siguienteId++, de: 'yo', texto, ...extra })

// ── Sugerencias por rol ──
export const SUGERENCIAS = {
  empresa: [
    'Sube mi lista de empleados (adjunta tu Excel)',
    'Descarga la constancia de Juan Pérez',
    '¿Quién tiene examen pendiente?',
    'Quiero cotizar un curso para 15 personas',
    '¿Cuál es el ID de acceso de María López?',
  ],
  admin: [
    'Resumen de hoy',
    'Busca a Juan Pérez',
    'Descarga la constancia de María López',
    'Da 100 tokens a Ana Méndez por participación',
    'Captura una cotización para Grupo Bajío',
  ],
  estudiante: [
    'Mis constancias',
    '¿Tengo exámenes pendientes?',
    '¿Cuántos tokens tengo?',
    'Quiero cotizar un curso',
  ],
}

const AYUDA = {
  empresa: 'Puedo subir tu lista de empleados desde Excel, buscar y descargar la constancia de un empleado, decirte quién tiene examen pendiente, darte el ID de acceso de un empleado y tomar los datos para una cotización. Todo lo que guarde te lo muestro antes para que lo confirmes.',
  admin: 'Puedo darte el resumen del día, buscar participantes, descargar constancias, otorgar tokens, cargar participantes de una empresa desde Excel y capturar los datos de una cotización para que aparezca en Solicitudes del asistente.',
  estudiante: 'Puedo mostrarte tus constancias, decirte qué exámenes tienes pendientes, cuántos tokens tienes y tomar tus datos para cotizar un curso.',
}

export function saludo(rol, ctx) {
  const nombre = rol === 'empresa' ? ctx.empresa?.contacto_nombre || ctx.empresa?.nombre
    : rol === 'estudiante' ? (ctx.estudiante?.nombre || '').split(' ')[0] : ''
  return bot(`Hola${nombre ? ', ' + nombre : ''}. Soy el Asistente HCD. ${AYUDA[rol]}`)
}

// ── Detección de intención por reglas ──
function intencionPorReglas(texto, rol) {
  const n = normalizar(texto)
  if (/^(hola|buen[oa]s|hey|que tal|ayuda|menu|que puedes|que haces|como funcionas)/.test(n)) return { intencion: 'ayuda' }
  if (/(cotiz|presupuesto|cuanto cuesta|precio de|quiero (un|el|tomar) curso|necesito (un|el) curso|capacitacion para|curso para \d+)/.test(n)) return { intencion: 'cotizacion' }
  if (/(constancia|certificado|diploma|dc ?3)/.test(n)) return { intencion: 'constancias', args: argsConstancia(texto) }
  if (rol !== 'estudiante' && /\b(sube|subir|subo|sub[ae]me|importa|importar|carga|cargar|cargo|agrega|agregar|registra|registrar|dar de alta|da de alta|alta de)\b.*(emplead|lista|excel|personal|participant|alumn|trabajador|csv)/.test(n)) return { intencion: 'importar' }
  if (/(pendient|no ha(n)? (presentado|hecho|terminado)|falta(n)? .*examen|quien(es)? .*examen|examen(es)?)/.test(n)) return { intencion: 'pendientes', args: { curso: despuesDe(texto, /examen(es)? (de|del)\s+/i) } }
  if (rol === 'admin' && /token/.test(n) && /(da|dale|otorga|regala|carga|abona|suma|asigna|agrega|deposita)/.test(n)) return { intencion: 'otorgar_tokens', args: argsTokens(texto) }
  if (rol === 'estudiante' && /(token|puntos|recompensa|saldo)/.test(n)) return { intencion: 'tokens' }
  if (rol === 'admin' && /(resumen|como vamos|reporte|estadistic|que hay de nuevo|hoy)/.test(n)) return { intencion: 'resumen' }
  if (rol === 'admin' && /solicitud/.test(n)) return { intencion: 'ir_solicitudes' }
  if (rol === 'empresa' && /(cuantos empleados|mis empleados|total de empleados)/.test(n)) return { intencion: 'contar_empleados' }
  const buscar = texto.match(/(?:busca(?:r|me)?|encuentra|datos de|id(?: de acceso)? de|acceso de|contrasena de|contraseña de|quien es)\s+(?:a\s+|al\s+|la\s+|el\s+)?(.+)/i)
  if (buscar && rol !== 'estudiante') return { intencion: 'buscar_persona', args: { nombre: limpiarNombre(buscar[1]) } }
  if (rol === 'estudiante' && /(verific|qr|autentic)/.test(n)) return { intencion: 'verificar' }
  return null
}

function despuesDe(texto, re) {
  const m = texto.match(re)
  return m ? texto.slice(m.index + m[0].length).replace(/[?.!]+$/, '').trim() || null : null
}

function limpiarNombre(s) {
  return String(s || '').replace(/[?.!]+$/, '').replace(/\s+(por favor|porfa|pls)$/i, '').trim()
}

function argsConstancia(texto) {
  const n = normalizar(texto)
  const mes = MESES.findIndex(m => n.includes(m))
  const todas = /(todas|todos|zip|masiv|del mes|de mi (empresa|personal))/.test(n)
  let resto = texto.replace(/^.*?(constancias?|certificados?|diplomas?|dc-?3)\s*/i, '')
  resto = resto.replace(/^(de|del|para|a)\s+/i, '')
  let nombre = resto, curso = null
  const corte = resto.match(/\s+(?:del curso de|del curso|en el curso de|en el curso|curso de|del taller de|del taller|de curso|del|en)\s+/i)
  if (corte) { nombre = resto.slice(0, corte.index); curso = resto.slice(corte.index + corte[0].length) }
  nombre = limpiarNombre(nombre)
  if (/^(mis|mi|todas|todos|las|los|de mi)\b/i.test(nombre) || MESES.includes(normalizar(nombre))) nombre = null
  return { nombre: nombre || null, curso: curso ? limpiarNombre(curso) : null, mes: mes >= 0 ? mes : null, todas }
}

function argsTokens(texto) {
  const m = texto.match(/(\d{1,6})\s*tokens?/i)
  const cantidad = m ? parseInt(m[1], 10) : null
  let nombre = null, concepto = null
  const a = texto.match(/tokens?\s+(?:a|al|para)\s+(.+)/i)
  if (a) {
    const resto = a[1]
    const p = resto.match(/\s+(?:por|como|concepto:?)\s+/i)
    nombre = limpiarNombre(p ? resto.slice(0, p.index) : resto)
    concepto = p ? limpiarNombre(resto.slice(p.index + p[0].length)) : null
  }
  return { cantidad, nombre, concepto }
}

// ── Punto de entrada ──
// estado: objeto mutable que vive mientras dure la conversación.
export async function procesar({ texto = '', archivo = null, rol, ctx, estado, historial }) {
  try {
    if (archivo) return await importarArchivo({ archivo, rol, ctx, estado })

    // ¿Hay una pregunta abierta del asistente?
    if (estado.esperandoEmpresaImport && rol === 'admin') return await elegirEmpresaImport({ texto, ctx, estado })
    if (estado.flujo?.tipo === 'cotizacion') return await continuarCotizacion({ texto, ctx, estado, historial })

    let r = null
    try { r = await interpretarConIA({ texto, rol, historial, ctx }) } catch (_) { r = null }
    if (r?.respuesta && !r.intencion) return [bot(r.respuesta)]
    if (!r?.intencion) r = intencionPorReglas(texto, rol)
    if (!r) {
      const n = normalizar(texto)
      if (esAfirmacion(n) || esNegacion(n)) return [bot('De acuerdo. ¿En qué más te ayudo?')]
      return [bot('No estoy seguro de haber entendido. ' + AYUDA[rol], { sugerencias: SUGERENCIAS[rol].slice(0, 3) })]
    }
    return await ejecutar(r.intencion, r.args || {}, { texto, rol, ctx, estado, historial })
  } catch (e) {
    return [bot('Algo falló al hacer eso: ' + (e.message || 'error desconocido') + '. Intenta de nuevo en un momento.', { error: true })]
  }
}

async function ejecutar(intencion, args, c) {
  const { rol, ctx, estado } = c
  switch (intencion) {
    case 'ayuda': return [bot(AYUDA[rol], { sugerencias: SUGERENCIAS[rol] })]
    case 'cotizacion': {
      estado.flujo = nuevoFlujo(rol, ctx)
      return await continuarCotizacion({ texto: c.texto, ctx, estado, historial: c.historial, args, inicio: true })
    }
    case 'importar':
      return [bot('Claro. Adjunta tu archivo de Excel o CSV con el botón del clip. Necesito al menos una columna de nombre; también reconozco correo, puesto y WhatsApp.', {
        acciones: [{ etiqueta: 'Descargar plantilla', secundaria: true, ejecutar: async () => { descargarPlantillaEmpleados(); return [bot('Listo, se descargó la plantilla. Llénala y adjúntala aquí.')] } }],
      })]
    case 'constancias': return await constancias(args, c)
    case 'pendientes': return await pendientes(args, c)
    case 'otorgar_tokens': return await tokensAdmin(args, c)
    case 'tokens': {
      const saldo = ctx.estudiante?.tokens_balance || 0
      return [bot(`Tienes ${plural(saldo, 'token', 'tokens')}. Puedes canjearlos en la pestaña de Recompensas.`, {
        acciones: ctx.irA ? [{ etiqueta: 'Ir a Recompensas', ejecutar: async () => { ctx.irA('recompensas'); return [] } }] : undefined,
      })]
    }
    case 'verificar':
      return [bot('Cada constancia tiene un código QR y un folio. Quien la reciba puede escanear el QR o entrar a certificados.hablandocondatos.com/verificar/ seguido del folio para comprobar que es auténtica.')]
    case 'resumen': {
      const r = await resumenAdmin()
      return [bot('Así va todo:', {
        tabla: { columnas: ['Indicador', 'Valor'], filas: [
          ['Solicitudes nuevas del asistente', r.solicitudes], ['Constancias emitidas este mes', r.certMes],
          ['Participantes registrados', r.participantes], ['Cotizaciones especiales enviadas', r.cotEnviadas],
        ] },
        acciones: r.solicitudes ? [{ etiqueta: 'Ver solicitudes', ejecutar: async () => { ctx.irA?.('/admin/solicitudes'); return [] } }] : undefined,
      })]
    }
    case 'ir_solicitudes':
      ctx.irA?.('/admin/solicitudes')
      return [bot('Te llevé a Solicitudes del asistente.')]
    case 'contar_empleados': {
      const lista = await empleadosDeEmpresa(ctx.empresa.id)
      return [bot(`Tienes ${plural(lista.length, 'empleado registrado', 'empleados registrados')}.`)]
    }
    case 'buscar_persona': return await buscarPersona(args, c)
    default: return [bot(AYUDA[rol])]
  }
}

// ── Importar empleados desde Excel ──
async function importarArchivo({ archivo, rol, ctx, estado }) {
  if (rol === 'estudiante') return [bot('Desde tu portal no puedo cargar archivos. Si necesitas algo, escríbeme.')]
  if (!/\.(xlsx|xls|csv)$/i.test(archivo.name)) return [bot('Solo puedo leer archivos de Excel (.xlsx, .xls) o CSV.')]
  if (archivo.size > 5 * 1024 * 1024) return [bot('El archivo pesa más de 5 MB. Divide la lista en partes más pequeñas.')]
  const { filas } = await leerArchivoEmpleados(archivo)
  if (!filas.length) return [bot('No encontré filas con datos en el archivo.')]
  if (filas.length > 1000) return [bot(`El archivo tiene ${filas.length} filas. Por seguridad cargo máximo 1,000 por vez.`)]

  if (rol === 'admin') {
    estado.importPendiente = { filas, archivo: archivo.name }
    estado.esperandoEmpresaImport = true
    return [bot(`Leí ${plural(filas.length, 'persona', 'personas')} en "${archivo.name}". ¿A qué empresa pertenecen? Escribe su nombre o su ID (EMP-0000).`)]
  }
  return await previsualizarImport({ filas, empresa: ctx.empresa, ctx })
}

async function elegirEmpresaImport({ texto, ctx, estado }) {
  if (esNegacion(texto)) { estado.esperandoEmpresaImport = false; estado.importPendiente = null; return [bot('Cancelé la carga del archivo.')] }
  const opciones = await buscarEmpresas(texto)
  if (!opciones.length) return [bot('No encontré esa empresa. Escribe el nombre como está registrado o su ID (EMP-0000), o escribe "cancelar".')]
  const usar = async (empresa) => {
    const { filas } = estado.importPendiente
    estado.esperandoEmpresaImport = false
    estado.importPendiente = null
    return await previsualizarImport({ filas, empresa, ctx })
  }
  if (opciones.length === 1) return await usar(opciones[0])
  return [bot('Encontré varias empresas. ¿Cuál es?', {
    acciones: opciones.map(e => ({ etiqueta: `${e.nombre}${e.id_empresa ? ' · ' + e.id_empresa : ''}`, secundaria: true, ejecutar: () => usar(e) })),
  })]
}

async function previsualizarImport({ filas, empresa, ctx }) {
  const existentes = await empleadosDeEmpresa(empresa.id)
  const comp = compararConExistentes(filas, existentes)
  const cuenta = k => comp.filter(f => f.accion === k).length
  const nuevos = cuenta('nuevo'), act = cuenta('actualizar'), iguales = cuenta('sin_cambios'), malos = cuenta('error') + cuenta('repetido')
  const avisos = comp.filter(f => f.problemas.length && f.accion !== 'error').length
  const partes = [`${plural(nuevos, 'es nuevo', 'son nuevos')}`]
  if (act) partes.push(`${plural(act, 'ya existe y se actualiza', 'ya existen y se actualizan')}`)
  if (iguales) partes.push(`${plural(iguales, 'ya estaba igual', 'ya estaban iguales')}`)
  if (malos) partes.push(`${plural(malos, 'fila no se puede cargar', 'filas no se pueden cargar')}`)
  const filasTabla = comp.slice(0, 8).map(f => [f.nombre || `Fila ${f.fila}`, f.correo || (f.whatsapp ? 'WhatsApp ' + f.whatsapp : 'Sin contacto'), f.puesto || '—', ETIQUETA_ACCION[f.accion]])
  const porGuardar = nuevos + act
  return [bot(`Revisé la lista para ${empresa.nombre}: ${partes.join(', ')}.`, {
    tabla: {
      columnas: ['Nombre', 'Contacto', 'Puesto', 'Acción'], filas: filasTabla,
      nota: (comp.length > 8 ? `Y ${comp.length - 8} más. ` : '') + (avisos ? `${plural(avisos, 'persona no tiene', 'personas no tienen')} correo; se registran con lo que haya.` : ''),
    },
    acciones: porGuardar ? [
      { etiqueta: `Confirmar y guardar ${porGuardar}`, ejecutar: async () => {
        const r = await guardarEmpleados({ comparacion: comp, empresa, avisarAdmin: true })
        ctx.alCambiarDatos?.()
        const msgs = [bot(`Listo: ${plural(r.creados.length, 'empleado nuevo', 'empleados nuevos')} y ${plural(r.actualizados.length, 'actualizado', 'actualizados')}.` + (r.errores.length ? ` ${plural(r.errores.length, 'fila tuvo', 'filas tuvieron')} error.` : ''), {
          tabla: r.creados.length ? { columnas: ['Empleado', 'ID de acceso'], filas: r.creados.slice(0, 10).map(x => [x.nombre, x.id_empleado]), nota: r.creados.length > 10 ? `Y ${r.creados.length - 10} más. Los ves todos en Empleados.` : 'Con este ID entran al portal de estudiante.' } : undefined,
        })]
        if (r.errores.length) msgs.push(bot('No se guardaron: ' + r.errores.slice(0, 5).map(e => `${e.nombre} (${e.motivo})`).join('; ')))
        return msgs
      } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no guardé nada.')] },
    ] : undefined,
  })]
}

// ── Constancias ──
async function constancias(args, { rol, ctx }) {
  const filtro = { nombre: args.nombre, curso: args.curso, mes: args.mes }
  if (rol === 'empresa') filtro.empresaId = ctx.empresa.id
  if (rol === 'estudiante') { filtro.participanteId = ctx.estudiante.id; filtro.nombre = null }

  if (rol === 'empresa' && args.todas && !args.nombre) {
    return [bot('Para descargar varias constancias juntas (ZIP) usa la sección Constancias y auditoría, ahí puedes filtrarlas por curso y fecha.', {
      acciones: ctx.irA ? [{ etiqueta: 'Ir a Constancias y auditoría', ejecutar: async () => { ctx.irA('auditoria'); return [] } }] : undefined,
    })]
  }
  if (rol !== 'estudiante' && !args.nombre && args.mes === null && !args.curso) {
    return [bot('¿De quién necesitas la constancia? Por ejemplo: "constancia de Juan Pérez del curso de Excel".')]
  }

  const lista = await buscarConstancias(filtro)
  if (!lista.length) {
    const quien = args.nombre ? ` de ${args.nombre}` : ''
    return [bot(rol === 'estudiante' ? 'Todavía no tienes constancias emitidas.' : `No encontré constancias${quien}${args.curso ? ' del curso ' + args.curso : ''}. Revisa cómo está escrito el nombre.`)]
  }
  const mostrar = lista.slice(0, 6)
  const descargar = ctx.descargarConstancia || (cert => generarYAbrirCertificado(cert))
  return [bot(lista.length === 1 ? 'Encontré esta constancia:' : `Encontré ${lista.length} constancias${lista.length > 6 ? '; te muestro las 6 más recientes' : ''}:`, {
    tarjetas: mostrar.map(cert => ({
      titulo: cert.nombre_curso,
      detalle: `${cert.nombre_participante} · Folio ${cert.id_unico} · ${fecha(cert.fecha_emision)}`,
      acciones: [
        { etiqueta: 'Descargar PDF', ejecutar: async () => { const aviso = await descargar(cert); return aviso ? [bot(aviso)] : [] }, repetible: true },
        { etiqueta: 'Verificar', enlace: `/verificar/${cert.id_unico}`, secundaria: true },
      ],
    })),
  })]
}

// ── Exámenes pendientes ──
async function pendientes(args, { rol, ctx }) {
  const filtro = { curso: args.curso }
  if (rol === 'empresa') filtro.empresaId = ctx.empresa.id
  if (rol === 'estudiante') filtro.participanteId = ctx.estudiante.id
  const lista = await pendientesExamen(filtro)
  if (!lista.length) return [bot(rol === 'estudiante' ? 'No tienes exámenes pendientes.' : 'No hay exámenes pendientes' + (args.curso ? ` del curso ${args.curso}.` : '.'))]
  if (rol === 'estudiante') {
    return [bot(`Tienes ${plural(lista.length, 'examen pendiente', 'exámenes pendientes')}:`, {
      tarjetas: lista.slice(0, 6).map(a => ({
        titulo: a.curso_nombre || a.microcurso_titulo,
        detalle: a.fecha_programada ? `Programado para el ${fecha(a.fecha_programada + 'T12:00:00')}` : 'Sin fecha programada',
        acciones: a.curso_id ? [{ etiqueta: 'Presentar examen', enlace: `/examen/${a.curso_id}` }] : [],
      })),
    })]
  }
  return [bot(`${plural(lista.length, 'persona tiene', 'personas tienen')} examen pendiente:`, {
    tabla: {
      columnas: ['Empleado', 'Curso', 'Fecha'],
      filas: lista.slice(0, 15).map(a => [a.empleado_nombre || '—', a.curso_nombre || a.microcurso_titulo || '—', a.fecha_programada ? fecha(a.fecha_programada + 'T12:00:00') : 'Sin fecha']),
      nota: lista.length > 15 ? `Y ${lista.length - 15} más.` : '',
    },
  })]
}

// ── Buscar persona (empresa: solo sus empleados; admin: todos) ──
async function buscarPersona(args, { rol, ctx }) {
  if (!args.nombre) return [bot('¿A quién busco? Escribe su nombre.')]
  let lista
  if (rol === 'empresa') {
    const { buscarParecidos } = await import('./texto.js')
    lista = buscarParecidos(args.nombre, await empleadosDeEmpresa(ctx.empresa.id), p => p.nombre, 0.67).map(x => x.item).slice(0, 6)
  } else {
    lista = await buscarParticipantes(args.nombre)
  }
  if (!lista.length) return [bot(`No encontré a "${args.nombre}".`)]
  return [bot(lista.length === 1 ? 'Esto encontré:' : `Encontré ${lista.length} coincidencias:`, {
    tabla: {
      columnas: rol === 'admin' ? ['Nombre', 'ID de acceso', 'Empresa', 'Tokens'] : ['Nombre', 'ID de acceso', 'Contraseña', 'Puesto'],
      filas: lista.map(p => rol === 'admin'
        ? [p.nombre, p.id_empleado || '—', p.empresa?.nombre || 'Particular', String(p.tokens_balance || 0)]
        : [p.nombre, p.id_empleado || '—', p.portal_password || 'Sin contraseña', p.puesto || '—']),
      nota: rol === 'empresa' ? 'Con el ID entran a certificados.hablandocondatos.com como estudiantes.' : '',
    },
  })]
}

// ── Tokens (admin) ──
async function tokensAdmin(args, { ctx }) {
  if (!args.cantidad || args.cantidad <= 0) return [bot('¿Cuántos tokens y a quién? Por ejemplo: "da 100 tokens a Ana Méndez por participación".')]
  if (args.cantidad > 5000) return [bot('Por seguridad otorgo máximo 5,000 tokens por movimiento.')]
  if (!args.nombre) return [bot(`¿A quién le doy los ${args.cantidad} tokens?`)]
  const lista = await buscarParticipantes(args.nombre)
  if (!lista.length) return [bot(`No encontré a "${args.nombre}".`)]
  const concepto = args.concepto || 'Ajuste manual (Asistente HCD)'
  const accionPara = p => ({
    etiqueta: lista.length === 1 ? `Confirmar ${args.cantidad} tokens` : `${p.nombre}${p.empresa?.nombre ? ' · ' + p.empresa.nombre : ''}`,
    secundaria: lista.length > 1,
    ejecutar: async () => {
      const saldo = await otorgarTokens(p.id, args.cantidad, concepto, null, 'admin')
      ctx.alCambiarDatos?.()
      return [bot(`Listo: ${p.nombre} recibió ${args.cantidad} tokens por "${concepto}". Su saldo ahora es ${saldo}.`)]
    },
  })
  if (lista.length === 1) {
    const p = lista[0]
    return [bot(`Voy a dar ${args.cantidad} tokens a ${p.nombre} (saldo actual: ${p.tokens_balance || 0}) por "${concepto}".`, {
      acciones: [accionPara(p), { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado.')] }],
    })]
  }
  return [bot(`Hay varias personas con ese nombre. ¿A quién le doy ${args.cantidad} tokens?`, { acciones: lista.map(accionPara) })]
}

// ── Cotización por chat ──
async function continuarCotizacion({ texto, ctx, estado, historial, args = {}, inicio = false }) {
  const flujo = estado.flujo
  if (!inicio && esNegacion(texto) && !flujo.confirmando) {
    estado.flujo = null
    return [bot('Cancelé la solicitud de cotización. ¿Te ayudo con algo más?')]
  }
  const cursos = await catalogoCursos().catch(() => [])
  if (flujo.confirmando && esAfirmacion(texto)) return await enviarSolicitud({ ctx, estado, historial })
  if (flujo.confirmando && esNegacion(texto)) return [bot('Dime qué quieres cambiar. Por ejemplo: "son 20 personas" o "mejor en línea".')]

  // En el primer mensaje no tomamos el texto como respuesta libre (solo extraemos datos claros)
  if (inicio) {
    const esperandoAntes = flujo.esperando
    flujo.esperando = '__inicio'
    aplicarMensaje(flujo, texto, { cursos, args })
    flujo.esperando = esperandoAntes
    if (flujo.slots.notas.length) flujo.slots.notas = []
    if (flujo.rol === 'admin' && !flujo.slots.empresa) {
      const m = texto.match(/(?:para|de)\s+(?:la empresa\s+)?([A-ZÁÉÍÓÚÑ][^,.;:\d]{2,60})/)
      if (m && !/^(un|una|el|la|los|las)\b/i.test(m[1])) {
        const op = await buscarEmpresas(m[1].trim()).catch(() => [])
        if (op.length === 1) flujo.slots.empresa = op[0].nombre
      }
    }
  } else {
    aplicarMensaje(flujo, texto, { cursos, args })
  }

  // Admin: si la empresa escrita existe, la ligamos
  if (flujo.rol === 'admin' && flujo.slots.empresa && !flujo.slots.empresa_id) {
    const op = await buscarEmpresas(flujo.slots.empresa).catch(() => [])
    if (op.length === 1) {
      const e = op[0]
      Object.assign(flujo.slots, { empresa: e.nombre, empresa_id: e.id })
      if (!flujo.slots.contacto && e.contacto_nombre) flujo.slots.contacto = e.contacto_nombre
      if (!flujo.slots.correo && e.contacto_email) flujo.slots.correo = e.contacto_email
      if (!flujo.slots.whatsapp && e.contacto_whatsapp) flujo.slots.whatsapp = e.contacto_whatsapp
    }
  }

  const pregunta = siguientePregunta(flujo)
  const total = flujo.rol === 'admin' ? 7 : 6
  const listos = total - faltantes(flujo).length
  if (pregunta) {
    flujo.confirmando = false
    const prefijo = inicio ? 'Con gusto tomo los datos para tu cotización. ' : ''
    const extra = {}
    if (flujo.esperando === 'modalidad') extra.sugerencias = ['Presencial', 'En línea', 'Híbrido']
    if (flujo.esperando === 'curso' && cursos.length && cursos.length <= 12) extra.sugerencias = cursos.map(c => c.nombre).slice(0, 6)
    return [bot(prefijo + pregunta, { progreso: `${listos} de ${total} datos`, ...extra })]
  }
  flujo.confirmando = true
  return [bot('Revisa tu solicitud. Si algo no está bien, escríbeme el cambio.', {
    resumen: filasResumen(flujo),
    acciones: [
      { etiqueta: 'Enviar solicitud', ejecutar: () => enviarSolicitud({ ctx, estado, historial }) },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => { estado.flujo = null; return [bot('Cancelé la solicitud.')] } },
    ],
  })]
}

async function enviarSolicitud({ ctx, estado, historial }) {
  const flujo = estado.flujo
  if (!flujo) return [bot('Esa solicitud ya se envió o se canceló.')]
  const datos = datosSolicitud(flujo, ctx, historial)
  if (flujo.rol === 'admin') datos.origen_rol = 'admin'
  const sol = await crearSolicitud(datos)
  estado.flujo = null
  const destino = flujo.rol === 'admin'
    ? 'Ya está en Solicitudes del asistente; desde ahí la conviertes en cotización especial.'
    : 'Un asesor de Hablando con Datos te enviará la cotización formal por correo o WhatsApp.'
  return [bot(`Solicitud ${sol.folio || ''} enviada. ${destino}`, {
    acciones: flujo.rol === 'admin' && ctx.irA ? [{ etiqueta: 'Abrir solicitudes', secundaria: true, ejecutar: async () => { ctx.irA('/admin/solicitudes'); return [] } }] : undefined,
  })]
}

// Para pruebas: permite que la interfaz muestre el número de personas detectado
export const _interno = { intencionPorReglas, argsConstancia, argsTokens, extraerPersonas }
