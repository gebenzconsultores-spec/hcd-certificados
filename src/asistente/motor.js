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
  cursosImpartidos, crearEmpresaAgente, buscarCursoCatalogo, preguntasDeCurso, generarExamenIA, guardarExamenAgente,
} from './datos.js'
import { extraerCorreo, extraerTelefono } from './texto.js'
import { nuevoFlujo, aplicarMensaje, siguientePregunta, faltantes, filasResumen, datosSolicitud } from './cotizacion.js'
import { interpretarConIA } from './ia.js'
import {
  familiasCursos, adivinarFamilia, crearCursoCatalogo, altaParticipante, prepararAsignacion, guardarAsignacion,
  buscarCursoCampus, crearCupon, elegirEmpresa, rutaSeccion,
} from './agente.js'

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
    '¿Qué cursos hemos dado este año?',
    'Crea el curso Lean Manufacturing de 16 horas con examen de 10 preguntas',
    'Crea un curso en línea de 5S para operadores',
    'Da de alta a Ana Ruiz, ana@novares.com, de Novares',
    'Asigna Core Tools a todos los empleados de Novares',
    'Crea el cupón BIENVENIDA de 20%',
    'Crea el perfil de la empresa Novares',
    'Créame un examen de AMEF de 10 preguntas',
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
  admin: 'Soy tu agente: pídeme lo que necesites y lo hago contigo. Creo cursos del catálogo con su examen, cursos en línea del Campus con IA (escríbeme el tema o adjunta un PDF o Word), doy de alta empresas y alumnos, asigno cursos, creo cupones y abro cualquier sección del panel. También consulto qué cursos hemos dado (por curso, empresa o mes), doy de alta empresas, creo exámenes con IA, te doy el resumen del día, busco participantes, descargo constancias, otorgo tokens, cargo participantes desde Excel y capturo cotizaciones. Antes de guardar cualquier cosa te muestro qué haré para que lo confirmes.',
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
  if (rol === 'admin') {
    const cc = texto.match(/(?:cr[eé]a(?:r|me)?|arma(?:r|me)?|genera(?:r|me)?|haz(?:me)?|dise[ñn]a(?:r|me)?)\s+(?:un |el )?curso\s+(?:en l[ií]nea |online |del campus |autogestivo |virtual )(?:de |sobre |para )?(.+)/i)
    if (cc) return { intencion: 'crear_curso_campus', args: { tema: limpiarNombre(cc[1].replace(/\s+(de|con)\s+\d+\s*horas?.*$/i, '')), horas: Number((texto.match(/(\d{1,2})\s*horas?/) || [])[1]) || null } }
    const cur = texto.match(/(?:cr[eé]a(?:r|me)?|da(?:r)? de alta|agrega(?:r)?|registra(?:r)?)\s+(?:el |un |nuevo )?curso\s+(?:de |llamado |nuevo )?(.+)/i)
    if (cur) {
      const resto = cur[1]
      const horas = Number((resto.match(/(\d{1,3})\s*h(?:oras?|rs?)?\b/) || [])[1]) || null
      const ex = resto.match(/examen(?: de)?\s*(\d{1,2})?/i)
      const nombre = limpiarNombre(resto.split(/\s+(?:de|con|en)\s+\d|\s+con examen|,/i)[0])
      return { intencion: 'crear_curso', args: { nombre, horas, modalidad: /online|en linea|zoom|virtual/.test(n) ? 'online' : 'presencial', examen_preguntas: ex ? Number(ex[1]) || 10 : 0 } }
    }
    const alu = texto.match(/(?:[Dd]a(?:r)? de alta|[Rr]egistra(?:r)?|[Aa]grega(?:r)?|[Cc]rea(?:r)?)\s+(?:al |a la |a |un |una )?(?:alumno|alumna|participante|estudiante)?\s*:?\s*([A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?: [A-ZÁÉÍÓÚÑ][\wáéíóúñ]+){1,4})(.*)$/)
    if (alu && /@|alumn|particip|estudiant|de alta a/i.test(texto) && !/empresa\s/i.test(texto.slice(0, 40))) {
      const emp = (alu[2].match(/(?:^|,|\s)(?:de|en|para) (?:la empresa )?([A-ZÁÉÍÓÚÑ][^,@]{2,50})$/) || [])[1]
      return { intencion: 'alta_participante', args: { nombre: alu[1], correo: extraerCorreo(texto), whatsapp: extraerTelefono(texto), empresa: emp || null } }
    }
    const asg = texto.match(/asigna(?:r|le|les)?\s+(?:el curso (?:de )?)?(.+?)\s+a\s+(?:todos los empleados de |todo el personal de |los empleados de |la empresa )?(.+)$/i)
    if (asg) return { intencion: 'asignar_curso', args: { curso: limpiarNombre(asg[1]), empresa: limpiarNombre(asg[2]) } }
    const cup = texto.match(/cup[oó]n\s+([A-Z0-9_-]{3,20})\b/i)
    if (cup && /(crea|genera|haz|nuevo|da de alta)/.test(n)) {
      const pct = texto.match(/(\d{1,2})\s*%/); const monto = texto.match(/\$\s*(\d+)/)
      return { intencion: 'crear_cupon', args: { codigo: cup[1].toUpperCase(), tipo: monto && !pct ? 'monto' : 'porcentaje', valor: Number((pct || monto || [])[1]) || null, usos: Number((texto.match(/(\d+)\s*usos/) || [])[1]) || null } }
    }
    const ir = texto.match(/(?:ll[eé]vame|ve|vamos|abre|abrir|ir)\s+(?:a|al|a la)?\s*(?:secci[oó]n (?:de )?)?(.+)/i)
    if (ir && rutaSeccion(ir[1])) return { intencion: 'ir_a', args: { seccion: ir[1] } }
    if (/(curso|capacitacion)e?s? .*(hemos|habemos|se han|hayamos|dimos|dado|impartid|realizad)|(hemos|que) (dado|impartido)|cursos (dados|impartidos)/.test(n)) {
      const anio = (texto.match(/\b(20\d\d)\b/) || [])[1]
      const mes = MESES.findIndex(m => n.includes(m))
      const agrupar = /por empresa|que empresas|a que empresa/.test(n) ? 'empresa' : /por mes|cada mes|mensual/.test(n) ? 'mes' : 'curso'
      const emp = texto.match(/(?:a|para|en|de) (?:la empresa )?([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.\- ]{2,40})$/)
      return { intencion: 'cursos_impartidos', args: { anio: anio ? Number(anio) : (/este ano|este año/.test(n) ? new Date().getFullYear() : null), mes: mes >= 0 ? mes : null, agrupar, empresa: emp && !/curso/i.test(emp[1]) ? emp[1].trim() : null } }
    }
    const alta = texto.match(/(?:cr[eé]a(?:r|me)?|da(?:r)? de alta|registra(?:r)?|agrega(?:r)?|nueva?)\s+(?:el |un )?(?:perfil |registro )?(?:de |para )?(?:la |una )?empresa\s*:?\s*(.+)/i)
    if (alta) {
      const resto = alta[1]
      const nombre = limpiarNombre(resto.split(/,| con | contacto | correo | tel[eé]fono | whats/i)[0])
      const contacto = (resto.match(/contacto:?\s+([A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?: [A-ZÁÉÍÓÚÑ][\wáéíóúñ]+){0,3})/) || [])[1] || null
      return { intencion: 'crear_empresa', args: { nombre, contacto, correo: extraerCorreo(resto), whatsapp: extraerTelefono(resto) } }
    }
    const ex = texto.match(/(?:cr[eé]a(?:r|me)?|gen[eé]ra(?:r|me)?|haz(?:me)?|[aá]rma(?:r|me)?|prep[aá]ra(?:r|me)?)\s+(?:un |el )?examen\s+(?:de |del |para |sobre )(?:el curso (?:de )?)?(.+)/i)
    if (ex) {
      const num = (ex[1].match(/(\d{1,2})\s*preguntas?/) || [])[1]
      const curso = limpiarNombre(ex[1].replace(/(de|con)?\s*\d{1,2}\s*preguntas?.*$/i, ''))
      return { intencion: 'crear_examen', args: { curso, preguntas: num ? Number(num) : 10 } }
    }
  }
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
    if (archivo) return await importarArchivo({ archivo, rol, ctx, estado, texto })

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

const ACCIONES_QUE_MODIFICAN = ['crear_empresa', 'crear_examen', 'crear_curso', 'crear_curso_campus', 'alta_participante', 'asignar_curso', 'crear_cupon', 'otorgar_tokens']

async function ejecutar(intencion, args, c) {
  const { rol, ctx, estado } = c
  // Colaboradores del panel: el agente solo crea o modifica si el administrador principal les dio ese permiso
  const p = ctx?.permisos
  if (rol === 'admin' && p && p.rol !== 'principal' && ACCIONES_QUE_MODIFICAN.includes(intencion) && !(p.secciones || []).includes('agente')) {
    return [bot('Tu cuenta puede consultar, pero crear o modificar desde el Asistente lo autoriza el administrador principal (Equipo y permisos → "Agente").')]
  }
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
    case 'cursos_impartidos': return await agenteCursos(args)
    case 'crear_empresa': return await agenteEmpresa(args, c)
    case 'crear_examen': return await agenteExamen(args, c)
    case 'crear_curso': return await agenteCrearCurso(args, c)
    case 'crear_curso_campus': return await agenteCursoCampus(args, c)
    case 'alta_participante': return await agenteAlumno(args, c)
    case 'asignar_curso': return await agenteAsignar(args, c)
    case 'crear_cupon': return await agenteCupon(args, c)
    case 'ir_a': {
      const ruta = rutaSeccion(args.seccion || '')
      if (!ruta) return [bot('¿Qué sección abro? Por ejemplo: empresas, participantes, certificados, cotizaciones o Campus.')]
      ctx.irA?.(ruta)
      return [bot('Listo, te llevé ahí.')]
    }
    default: return [bot(AYUDA[rol])]
  }
}

// ── Agente del administrador ──
async function agenteCursos(a) {
  const agrupar = ['curso', 'empresa', 'mes'].includes(a.agrupar) ? a.agrupar : 'curso'
  const mes = a.mes === undefined || a.mes === '' ? null : a.mes
  const r = await cursosImpartidos({ curso: a.curso, empresa: a.empresa, anio: a.anio, mes, agrupar })
  const filtro = [a.curso && `curso "${a.curso}"`, a.empresa && `empresa "${a.empresa}"`, mes !== null && mes !== undefined && MESES[mes], a.anio].filter(Boolean).join(', ')
  if (!r.lista.length) return [bot(`No encontré cursos impartidos${filtro ? ' con ' + filtro : ''}.`)]
  const titulo = { curso: 'Curso', empresa: 'Empresa', mes: 'Mes' }[agrupar]
  return [bot(`Hemos impartido ${plural(r.totalGrupos, 'grupo', 'grupos')} con ${plural(r.totalPersonas, 'persona', 'personas')}${filtro ? ` (${filtro})` : ''}:`, {
    tabla: { columnas: [titulo, 'Veces', 'Personas', 'Última fecha'], filas: r.lista.slice(0, 25).map(x => [agrupar === 'mes' ? x.clave : x.clave, x.veces, x.personas, fecha(x.ultima + 'T12:00:00')]),
      nota: r.lista.length > 25 ? `Mostrando 25 de ${r.lista.length}. El detalle completo está en el Dashboard.` : 'Cada "vez" es un grupo: mismo curso, fecha y empresa.' },
    sugerencias: agrupar === 'curso' ? ['Cursos que hemos dado por empresa', 'Cursos que hemos dado por mes'] : ['Cursos que hemos dado por curso'],
  })]
}

async function agenteEmpresa(a, c) {
  const nombre = String(a.nombre || '').trim()
  if (!nombre) return [bot('¿Cómo se llama la empresa? Puedes incluir contacto, correo y WhatsApp: "Crea la empresa Novares, contacto Ana Ruiz, ana@novares.com, 4421234567".')]
  const parecidas = await buscarEmpresas(nombre).catch(() => [])
  const aviso = parecidas.length ? `\nOjo: ya existe algo parecido: ${parecidas.slice(0, 3).map(e => `${e.nombre} (${e.id_empresa || 'sin ID'})`).join(', ')}.` : ''
  const filas = [['Empresa', nombre], ['Contacto', a.contacto || '—'], ['Correo', a.correo || '—'], ['WhatsApp', a.whatsapp || '—'], ['Ciudad', a.ciudad || '—']]
  return [bot(`Voy a dar de alta esta empresa con acceso al portal:${aviso}`, {
    tabla: { columnas: ['Dato', 'Valor'], filas },
    acciones: [
      { etiqueta: 'Crear empresa', ejecutar: async () => {
        const e = await crearEmpresaAgente({ nombre, contacto: a.contacto, correo: a.correo, whatsapp: a.whatsapp, ciudad: a.ciudad })
        return [bot(`Listo, quedó dada de alta ${e.nombre}. Comparte sus datos de acceso al portal de empresa:`, {
          tabla: { columnas: ['Dato', 'Valor'], filas: [['ID de empresa', e.id_empresa], ['Contraseña', e.password], ['Portal', `${window.location.origin}/empresa/acceso`]] },
          acciones: [{ etiqueta: 'Ver empresas', ejecutar: async () => { c.ctx.irA?.('/admin/empresas'); return [] } }],
        })]
      } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no creé nada.')] },
    ],
  })]
}

async function agenteExamen(a, c) {
  const nombre = String(a.curso || '').trim()
  if (!nombre) return [bot('¿De qué curso del catálogo hago el examen? Ejemplo: "Créame un examen de AMEF de 10 preguntas".')]
  const n = Math.min(30, Math.max(3, Number(a.preguntas) || 10))
  const encontrados = await buscarCursoCatalogo(nombre)
  if (!encontrados.length) return [bot(`No encontré "${nombre}" en el catálogo de cursos. Créalo primero en Catálogo de cursos o dime el nombre exacto.`)]
  if (encontrados.length > 1 && !encontrados.some(x => normalizar(x.nombre) === normalizar(nombre))) {
    return [bot('¿Para cuál de estos cursos?', { acciones: encontrados.slice(0, 4).map(cu => ({ etiqueta: cu.nombre, ejecutar: async () => agenteExamenCurso(cu, n, a.enfoque, c) })) })]
  }
  return agenteExamenCurso(encontrados.find(x => normalizar(x.nombre) === normalizar(nombre)) || encontrados[0], n, a.enfoque, c)
}

async function agenteExamenCurso(curso, n, enfoque, c) {
  const preguntas = await generarExamenIA({ curso: curso.nombre, temario: [curso.temario, curso.descripcion].filter(Boolean).join('\n'), preguntas: n, enfoque })
  const existentes = await preguntasDeCurso(curso.id)
  const filas = preguntas.map((p, i) => [i + 1, p.pregunta, p.tipo === 'verdadero_falso' ? (p.correcta === 0 ? 'Verdadero' : 'Falso') : `${String.fromCharCode(65 + (Number(p.correcta) || 0))}) ${(p.opciones || [])[Number(p.correcta) || 0] || ''}`])
  return [bot(`Preparé ${plural(preguntas.length, 'pregunta', 'preguntas')} para "${curso.nombre}". Revísalas:${existentes ? `\nEl curso ya tiene ${plural(existentes, 'pregunta', 'preguntas')}; si lo guardas, las reemplaza.` : ''}`, {
    tabla: { columnas: ['#', 'Pregunta', 'Respuesta correcta'], filas },
    acciones: [
      { etiqueta: existentes ? 'Reemplazar el examen' : 'Guardar examen', ejecutar: async () => {
        await guardarExamenAgente(curso.id, preguntas)
        return [bot(`Listo, el examen de "${curso.nombre}" quedó guardado con ${plural(preguntas.length, 'pregunta', 'preguntas')}. Los participantes ya lo pueden presentar.`, { acciones: [{ etiqueta: 'Ver catálogo de cursos', ejecutar: async () => { c.ctx.irA?.('/admin/cursos'); return [] } }] })]
      } },
      { etiqueta: 'Generar otras', secundaria: true, repetible: true, ejecutar: async () => agenteExamenCurso(curso, n, enfoque, c) },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no guardé nada.')] },
    ],
  })]
}

// ── Crear curso del catálogo (con examen opcional) ──
async function agenteCrearCurso(a, c) {
  const nombre = limpiarNombre(a.nombre)
  if (!nombre) return [bot('¿Cómo se llama el curso? Ejemplo: "Crea el curso Lean Manufacturing de 16 horas con examen de 10 preguntas".')]
  const horas = Math.min(200, Math.max(1, Number(a.horas) || 8))
  const familias = await familiasCursos()
  const familia = adivinarFamilia(familias, a.familia, nombre)
  const nExamen = Math.min(30, Math.max(0, Number(a.examen_preguntas) || 0))
  const filas = [['Curso', nombre], ['Duración', `${horas} horas`], ['Modalidad', a.modalidad === 'online' ? 'En línea (Zoom)' : 'Presencial'], ['Familia', familia?.nombre || '—'], ['Examen', nExamen ? `${nExamen} preguntas con IA (las revisas antes de guardar)` : 'Sin examen por ahora']]
  const crear = async fam => {
    const curso = await crearCursoCatalogo({ nombre, horas, modalidad: a.modalidad, familia: fam, temario: a.temario })
    const listo = bot(`Listo, "${curso.nombre}" quedó en el catálogo con la clave ${curso.clave_interna || '—'}.`, {
      acciones: [
        !nExamen && { etiqueta: 'Crearle examen de 10 preguntas', ejecutar: async () => agenteExamenCurso(curso, 10, a.temario, c) },
        { etiqueta: 'Ver catálogo', secundaria: true, ejecutar: async () => { c.ctx.irA?.('/admin/cursos'); return [] } },
      ].filter(Boolean),
    })
    if (!nExamen) return [listo]
    return [listo, ...(await agenteExamenCurso(curso, nExamen, a.temario, c))]
  }
  return [bot('Voy a crear este curso en el catálogo:', {
    tabla: { columnas: ['Dato', 'Valor'], filas },
    acciones: [
      { etiqueta: 'Crear curso', ejecutar: async () => crear(familia) },
      ...familias.filter(f => f.id !== familia?.id).slice(0, 3).map(f => ({ etiqueta: `Usar familia ${f.nombre}`, secundaria: true, ejecutar: async () => crear(f) })),
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no creé nada.')] },
    ],
  })]
}

// ── Curso en línea del Campus con IA ──
async function agenteCursoCampus(a, c, archivos = []) {
  const tema = limpiarNombre(a.tema)
  if (!tema && !archivos.length) return [bot('¿De qué tema hago el curso en línea? También puedes adjuntarme un PDF o Word y escribir "crea el curso".')]
  const horas = Math.min(40, Math.max(1, Number(a.horas) || 3))
  const nivel = ['Básico', 'Intermedio', 'Avanzado'].find(x => normalizar(x) === normalizar(a.nivel || '')) || 'Intermedio'
  const filas = [['Tema', tema || archivos.map(x => x.name).join(', ')], ['Duración', `${horas} horas`], ['Nivel', nivel], ['Fuente', archivos.length ? `Tus documentos (${archivos.length})` : 'Investigación en la web con IA'], ['Incluye', 'Presentaciones narradas, juegos de reforzamiento y caso final']]
  if (a.publico) filas.push(['Dirigido a', a.publico])
  if (a.instrucciones) filas.push(['Enfoque', a.instrucciones])
  return [bot('Voy a crear este curso en línea con IA. Queda como borrador para que lo revises antes de publicarlo:', {
    tabla: { columnas: ['Dato', 'Valor'], filas },
    acciones: [
      { etiqueta: 'Crear curso con IA', ejecutar: async () => {
        const { crearCursoConIA, JUEGOS } = await import('../lib/campusIA.js')
        const r = await crearCursoConIA({
          archivos, titulo: tema, horas, nivel, publico: a.publico || '', juegos: Object.keys(JUEGOS), caso: true, diasParaTerminar: 30,
          web: { activo: !archivos.length, consulta: [tema, a.instrucciones].filter(Boolean).join('. ') },
        })
        return [bot(`Listo, quedó el borrador "${r.curso.titulo}"${r.fallidas ? ` (${r.fallidas} lección(es) quedaron para completar a mano)` : ''}. Revísalo, ajusta lo que quieras y publícalo desde Campus.${r.avisos.length ? `\n${r.avisos.slice(0, 3).join('\n')}` : ''}`, {
          acciones: [{ etiqueta: 'Abrir el Campus', ejecutar: async () => { c.ctx.irA?.('/admin/autogestivos'); return [] } }],
        })]
      } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no creé nada.')] },
    ],
  })]
}

// ── Alta de alumno ──
async function agenteAlumno(a, c) {
  const nombre = limpiarNombre(a.nombre)
  if (!nombre) return [bot('¿Cómo se llama la persona? Ejemplo: "Da de alta a Ana Ruiz, ana@novares.com, 4421234567, de Novares".')]
  const opciones = a.empresa ? await elegirEmpresa(a.empresa) : []
  const mostrar = empresa => [bot('Voy a dar de alta a esta persona con acceso al portal de estudiante:', {
    tabla: { columnas: ['Dato', 'Valor'], filas: [['Nombre', nombre], ['Correo', a.correo || '—'], ['WhatsApp', a.whatsapp || '—'], ['Empresa', empresa?.nombre || 'Particular'], ['Puesto', a.puesto || '—']] },
    acciones: [
      { etiqueta: 'Dar de alta', ejecutar: async () => {
        const p = await altaParticipante({ nombre, correo: a.correo, whatsapp: a.whatsapp, puesto: a.puesto, empresa })
        return [bot(`Listo, ${p.nombre} ya tiene acceso. Compártele sus datos:`, {
          tabla: { columnas: ['Dato', 'Valor'], filas: [['ID', p.id_empleado], ['Contraseña', p.clave], ['Portal', `${window.location.origin}/estudiante/acceso`]] },
        })]
      } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado, no di de alta a nadie.')] },
    ],
  })]
  if (a.empresa && opciones.length > 1 && !opciones.some(e => normalizar(e.nombre) === normalizar(a.empresa))) {
    return [bot(`¿De cuál empresa es ${nombre}?`, { acciones: opciones.slice(0, 4).map(e => ({ etiqueta: e.nombre, ejecutar: async () => mostrar(e) })) })]
  }
  if (a.empresa && !opciones.length) return [bot(`No encontré la empresa "${a.empresa}". Créala primero ("Crea la empresa ${a.empresa}") o dime el nombre como está registrada.`)]
  return mostrar(opciones.find(e => normalizar(e.nombre) === normalizar(a.empresa || '')) || opciones[0] || null)
}

// ── Asignar curso a empleados ──
async function agenteAsignar(a, c) {
  if (!a.curso || !a.empresa) return [bot('Dime el curso y la empresa. Ejemplo: "Asigna Core Tools a todos los empleados de Novares" o "Asigna AMEF a Juan Pérez y Ana Ruiz de Novares".')]
  const cursos = await buscarCursoCatalogo(a.curso)
  if (!cursos.length) return [bot(`No encontré el curso "${a.curso}" en el catálogo.`)]
  const empresas = await elegirEmpresa(a.empresa)
  if (!empresas.length) return [bot(`No encontré la empresa "${a.empresa}".`)]
  const curso = cursos.find(x => normalizar(x.nombre) === normalizar(a.curso)) || cursos[0]
  const empresa = empresas.find(e => normalizar(e.nombre) === normalizar(a.empresa)) || empresas[0]
  const { elegidos, noEncontrados } = await prepararAsignacion({ empresa, curso, personas: a.personas })
  if (!elegidos.length) return [bot(`${empresa.nombre} no tiene empleados registrados${a.personas ? ' con esos nombres' : ''}. Súbelos primero adjuntando su Excel.`)]
  return [bot(`Voy a asignar "${curso.nombre}" a ${plural(elegidos.length, 'persona', 'personas')} de ${empresa.nombre} y darles acceso al examen:${noEncontrados.length ? `\nNo encontré a: ${noEncontrados.join(', ')}.` : ''}`, {
    tabla: { columnas: ['Nombre', 'ID'], filas: elegidos.slice(0, 20).map(e => [e.nombre, e.id_empleado || '—']), nota: elegidos.length > 20 ? `y ${elegidos.length - 20} más` : '' },
    acciones: [
      { etiqueta: 'Asignar', ejecutar: async () => {
        const r = await guardarAsignacion({ empresa, curso, elegidos, fecha: /^\d{4}-\d{2}-\d{2}$/.test(a.fecha || '') ? a.fecha : null })
        return [bot(`Listo: ${plural(r.nuevos, 'asignación nueva', 'asignaciones nuevas')}${r.yaEstaban ? ` (${r.yaEstaban} ya lo tenían)` : ''}. Ya pueden presentar el examen desde su portal.`)]
      } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado.')] },
    ],
  })]
}

// ── Cupón del Campus ──
async function agenteCupon(a, c) {
  const codigo = String(a.codigo || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '')
  const valor = Number(a.valor)
  if (!codigo || !valor) return [bot('Dime el código y el descuento. Ejemplo: "Crea el cupón BIENVENIDA de 20%" o "Crea el cupón HCD500 de $500 con 10 usos".')]
  const tipo = a.tipo === 'monto' ? 'monto' : 'porcentaje'
  if (tipo === 'porcentaje' && valor > 100) return [bot('El porcentaje no puede ser mayor a 100.')]
  const cursos = a.curso ? await buscarCursoCampus(a.curso) : []
  const autogestivo = cursos[0] || null
  return [bot('Voy a crear este cupón del Campus:', {
    tabla: { columnas: ['Dato', 'Valor'], filas: [['Código', codigo], ['Descuento', tipo === 'monto' ? `$${valor}` : `${valor}%`], ['Curso', autogestivo?.titulo || 'Todos'], ['Usos', a.usos || 'Ilimitados'], ['Vigencia', a.vigencia || 'Sin fecha límite']] },
    acciones: [
      { etiqueta: 'Crear cupón', ejecutar: async () => { await crearCupon({ codigo, tipo, valor, autogestivo, usos: a.usos, vigencia: a.vigencia }); return [bot(`Listo, el cupón ${codigo} ya funciona en el Campus.`)] } },
      { etiqueta: 'Cancelar', secundaria: true, ejecutar: async () => [bot('Cancelado.')] },
    ],
  })]
}

// ── Importar empleados desde Excel ──
async function importarArchivo({ archivo, rol, ctx, estado, texto = '' }) {
  if (rol === 'estudiante') return [bot('Desde tu portal no puedo cargar archivos. Si necesitas algo, escríbeme.')]
  if (rol === 'admin' && /\.(pdf|docx|txt|md)$/i.test(archivo.name)) {
    const tema = (texto.match(/curso (?:en l[ií]nea |online )?(?:de |sobre )?(.+?)(?:\s+de\s+\d+\s*horas?|$)/i) || [])[1] || archivo.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
    const horas = Number((texto.match(/(\d{1,2})\s*horas?/) || [])[1]) || 3
    return agenteCursoCampus({ tema: limpiarNombre(tema), horas, instrucciones: texto }, { rol, ctx, estado }, [archivo])
  }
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
  if (rol === 'empresa') {
    const { clavesEmpleados } = await import('../lib/sesion.js')
    const claves = await clavesEmpleados(lista)
    lista = lista.map(p => ({ ...p, portal_password: claves[p.id] || null }))
  }
  return [bot(lista.length === 1 ? 'Esto encontré:' : `Encontré ${lista.length} coincidencias:`, {
    tabla: {
      columnas: rol === 'admin' ? ['Nombre', 'ID de acceso', 'Empresa', 'Tokens'] : ['Nombre', 'ID de acceso', 'Contraseña', 'Puesto'],
      filas: lista.map(p => rol === 'admin'
        ? [p.nombre, p.id_empleado || '—', p.empresa?.nombre || 'Particular', String(p.tokens_balance || 0)]
        : [p.nombre, p.id_empleado || '—', p.portal_password || 'La crea al entrar', p.puesto || '—']),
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

// ── Cotizaciones: siempre gratis (solo capturan la solicitud que llega al administrador) ──
export function esCotizacionGratis(texto, estado) {
  if (estado?.flujo?.tipo === 'cotizacion') return true
  return /(cotiz|presupuesto|cuanto cuesta|precio de|quiero (un|el|tomar) curso|necesito (un|el) curso|capacitacion para|curso para \d+)/.test(normalizar(texto || ''))
}

export async function procesarCotizacion({ texto = '', rol, ctx, estado, historial }) {
  try {
    if (estado.flujo?.tipo === 'cotizacion') return await continuarCotizacion({ texto, ctx, estado, historial })
    estado.flujo = nuevoFlujo(rol, ctx)
    return await continuarCotizacion({ texto, ctx, estado, historial, args: {}, inicio: true })
  } catch (e) {
    return [bot('Algo falló al guardar tu solicitud: ' + (e.message || 'error') + '. Escríbenos por WhatsApp al 222 354 9353.', { error: true })]
  }
}

// Para pruebas: permite que la interfaz muestre el número de personas detectado
export const _interno = { intencionPorReglas, argsConstancia, argsTokens, extraerPersonas }
