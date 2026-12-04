// Flujo conversacional para capturar una solicitud de cotización.
// No calcula precios: junta los datos y genera la solicitud para el admin.
import {
  mencionado, extraerPersonas, extraerModalidad, extraerCorreo, extraerTelefono,
  pareceFecha, normalizar, MODALIDAD_TEXTO,
} from './texto.js'

export const CAMPOS = {
  curso: { etiqueta: 'Curso', pregunta: '¿Qué curso necesitas? Puedes escribir el nombre aunque no sea exacto.' },
  personas: { etiqueta: 'Personas', pregunta: '¿Para cuántas personas sería?' },
  empresa: { etiqueta: 'Empresa', pregunta: '¿Para qué empresa es la cotización?' },
  modalidad: { etiqueta: 'Modalidad', pregunta: '¿Lo prefieren presencial, en línea o híbrido?' },
  fechas: { etiqueta: 'Fechas', pregunta: '¿Para qué fechas lo necesitan? Por ejemplo: "segunda quincena de enero" o "lo antes posible".' },
  contacto: { etiqueta: 'Contacto', pregunta: '¿A nombre de quién va la cotización?' },
  medio: { etiqueta: 'Correo o WhatsApp', pregunta: '¿A qué correo o WhatsApp enviamos la cotización?' },
}

export function nuevoFlujo(rol, ctx) {
  const s = { curso: null, curso_id: null, personas: null, empresa: null, empresa_id: null, modalidad: null, fechas: null, contacto: null, correo: null, whatsapp: null, notas: [] }
  if (rol === 'empresa' && ctx.empresa) {
    s.empresa = ctx.empresa.nombre; s.empresa_id = ctx.empresa.id
    s.contacto = ctx.empresa.contacto_nombre || null
    s.correo = ctx.empresa.contacto_email || ctx.empresa.correo || null
    s.whatsapp = ctx.empresa.contacto_whatsapp || null
  }
  if (rol === 'estudiante' && ctx.estudiante) {
    const e = ctx.estudiante
    s.empresa = e.empresa_manual || null
    s.contacto = e.nombre || null
    s.correo = e.correo || null
    s.whatsapp = e.whatsapp || null
  }
  return { tipo: 'cotizacion', rol, slots: s, esperando: null, confirmando: false }
}

function camposRequeridos(rol) {
  const base = ['curso', 'personas', 'modalidad', 'fechas', 'contacto', 'medio']
  return rol === 'admin' ? ['curso', 'personas', 'empresa', ...base.slice(2)] : base
}

function lleno(s, campo) {
  if (campo === 'medio') return !!(s.correo || s.whatsapp)
  return s[campo] !== null && s[campo] !== undefined && s[campo] !== ''
}

export function faltantes(flujo) {
  return camposRequeridos(flujo.rol).filter(c => !lleno(flujo.slots, c))
}

// Aplica al flujo todo lo que se pueda entender del mensaje.
export function aplicarMensaje(flujo, texto, { cursos = [], args = {} } = {}) {
  const s = flujo.slots
  const esperando = flujo.esperando
  const n = normalizar(texto)
  let entendio = false

  // Datos que vienen ya extraídos por la IA (si está conectada)
  if (args.curso) { const c = mencionado(args.curso, cursos, x => x.nombre, 0.6); s.curso = c ? c.nombre : args.curso; s.curso_id = c ? c.id : null; entendio = true }
  if (args.personas) { s.personas = Number(args.personas) || s.personas; entendio = true }
  if (args.modalidad) { s.modalidad = extraerModalidad(args.modalidad) || s.modalidad; entendio = true }
  if (args.fechas) { s.fechas = args.fechas; entendio = true }
  if (args.empresa && flujo.rol === 'admin') { s.empresa = args.empresa; s.empresa_id = null; entendio = true }
  if (args.contacto) { s.contacto = args.contacto; entendio = true }
  if (args.correo) { s.correo = args.correo; entendio = true }
  if (args.whatsapp) { s.whatsapp = String(args.whatsapp).replace(/\D/g, '').slice(-10); entendio = true }

  const curso = mencionado(texto, cursos, x => x.nombre)
  if (curso) { s.curso = curso.nombre; s.curso_id = curso.id; entendio = true }

  const personas = extraerPersonas(texto, esperando === 'personas')
  if (personas && personas > 0 && personas <= 5000) { s.personas = personas; entendio = true }

  const modalidad = extraerModalidad(texto)
  if (modalidad) { s.modalidad = modalidad; entendio = true }

  const correo = extraerCorreo(texto)
  if (correo) { s.correo = correo; entendio = true }
  const tel = extraerTelefono(texto.replace(RE_SIN_CORREO, ' '))
  if (tel && (esperando === 'medio' || /whats|cel|tel/.test(n))) { s.whatsapp = tel; entendio = true }

  // Respuestas libres a la pregunta que se hizo
  if (!entendio || esperando === 'fechas' || esperando === 'contacto' || esperando === 'empresa' || esperando === 'curso') {
    const libre = limpiarRespuesta(texto)
    const otros = !!(personas || modalidad || correo || tel || (pareceFecha(texto) && esperando !== 'fechas'))
    if (esperando === 'curso' && !curso && !otros && libre.length >= 3) { s.curso = libre; s.curso_id = null; entendio = true }
    else if (esperando === 'fechas' && libre.length >= 3 && !personas && !modalidad) { s.fechas = libre; entendio = true }
    else if (esperando === 'contacto' && libre.length >= 3 && !correo && !tel && !personas) { s.contacto = libre.replace(/^(soy|me llamo|a nombre de)\s+/i, ''); entendio = true }
    else if (esperando === 'empresa' && libre.length >= 2 && !otros) { s.empresa = libre.replace(/^(es para|para)\s+/i, ''); s.empresa_id = null; entendio = true }
  }
  if (!s.fechas && pareceFecha(texto) && esperando !== 'curso') { s.fechas = limpiarRespuesta(texto); entendio = true }

  if (!entendio && texto.trim().length > 3) s.notas.push(texto.trim())
  return entendio
}

const RE_SIN_CORREO = /[^\s@]+@[^\s@]+/g

function limpiarRespuesta(t) {
  return String(t || '').trim().replace(/[.!]+$/, '').slice(0, 200)
}

export function siguientePregunta(flujo) {
  const f = faltantes(flujo)
  flujo.esperando = f[0] || null
  return f[0] ? CAMPOS[f[0]].pregunta : null
}

export function filasResumen(flujo) {
  const s = flujo.slots
  const medio = [s.correo, s.whatsapp].filter(Boolean).join(' · ')
  const filas = [
    ['Curso', s.curso],
    ['Personas', s.personas ? String(s.personas) : null],
    ['Empresa', s.empresa || (flujo.rol === 'estudiante' ? 'Particular' : null)],
    ['Modalidad', s.modalidad ? MODALIDAD_TEXTO[s.modalidad] : null],
    ['Fechas', s.fechas],
    ['Contacto', s.contacto],
    ['Correo / WhatsApp', medio || null],
  ]
  return filas.map(([k, v]) => ({ campo: k, valor: v || 'Pendiente', listo: !!v }))
}

export function datosSolicitud(flujo, ctx, historial) {
  const s = flujo.slots
  return {
    origen_rol: flujo.rol,
    empresa_id: s.empresa_id || (flujo.rol === 'estudiante' ? (ctx.estudiante?.empresa_id || null) : null),
    participante_id: flujo.rol === 'estudiante' ? ctx.estudiante?.id || null : null,
    empresa_nombre: s.empresa || null,
    contacto_nombre: s.contacto,
    contacto_correo: s.correo || null,
    contacto_whatsapp: s.whatsapp || null,
    curso_id: s.curso_id || null,
    curso_nombre: s.curso,
    num_personas: s.personas || null,
    modalidad: s.modalidad,
    fechas_deseadas: s.fechas,
    notas: s.notas.join('\n') || null,
    resumen: `${s.curso} · ${s.personas} personas · ${MODALIDAD_TEXTO[s.modalidad] || s.modalidad} · ${s.fechas}`,
    conversacion: (historial || []).slice(-40),
    estado: 'nueva',
  }
}
