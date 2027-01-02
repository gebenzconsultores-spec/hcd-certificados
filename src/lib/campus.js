// Campus autogestivo: catálogo público, inscripción, pago por transferencia y comprobantes.
import { supabase } from './supabase'

const FALTA = /does not exist|schema cache|Could not find the function/i
export const CAMPUS_SIN_SQL = 'El Campus todavía no está activado en la base de datos (archivo sql_campus_inscripciones.sql).'

export const dinero = n => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export function sesionEstudiante() {
  try { return JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null') } catch (_) { return null }
}

export async function catalogoCampus() {
  const { data, error } = await supabase.from('autogestivos')
    .select('*, lecciones:autogestivo_lecciones(id, tipo, duracion_min)')
    .eq('activo', true).order('orden').order('created_at')
  if (error) throw FALTA.test(error.message || '') ? new Error(CAMPUS_SIN_SQL) : error
  let inscritos = {}
  try {
    const { data: ins } = await supabase.rpc('campus_inscritos')
    for (const r of ins || []) inscritos[r.autogestivo_id] = Number(r.inscritos) || 0
  } catch (_) {}
  return (data || []).map(c => ({ ...c, inscritos: inscritos[c.id] || 0 }))
}

export async function cursoCampus(slugOId) {
  const esId = /^[0-9a-f-]{36}$/i.test(slugOId)
  const { data, error } = await supabase.from('autogestivos').select('*').eq(esId ? 'id' : 'slug', slugOId).maybeSingle()
  if (error) throw FALTA.test(error.message || '') ? new Error(CAMPUS_SIN_SQL) : error
  if (!data || !data.activo) return null
  const { data: lecciones } = await supabase.from('autogestivo_lecciones')
    .select('id, modulo, titulo, tipo, duracion_min, vista_previa, orden')
    .eq('autogestivo_id', data.id).order('orden').order('created_at')
  // Solo las clases de muestra traen su contenido a la ficha pública (lo entrega el servidor)
  const muestras = (lecciones || []).filter(l => l.vista_previa).map(l => l.id)
  let detalle = []
  if (muestras.length) {
    const srv = await contenidoCampus('muestras', data.id)
    if (srv.ok) detalle = srv.lecciones || []
    else if (srv.sin_servidor) {
      const r = await supabase.from('autogestivo_lecciones').select('id, video_url, contenido, diapositivas, audio_url').in('id', muestras)
      detalle = r.data || []
    }
  }
  return { ...data, lecciones: (lecciones || []).map(l => ({ ...l, ...(detalle.find(d => d.id === l.id) || {}) })) }
}

// Contenido protegido del Campus (ver api/campus.js). Devuelve { sin_servidor: true } si la función no existe.
export async function contenidoCampus(accion, autogestivoId) {
  let pase = ''
  try { pase = sessionStorage.getItem('hcd_pase') || '' } catch (_) {}
  try {
    const r = await fetch('/api/campus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion, autogestivo_id: autogestivoId, pase }) })
    if (r.status === 404 || r.status === 405) return { sin_servidor: true }
    return (await r.json().catch(() => null)) || { sin_servidor: true }
  } catch (_) { return { sin_servidor: true } }
}

export async function configPago() {
  const { data } = await supabase.from('campus_config').select('*').eq('id', 1).maybeSingle()
  return data || {}
}

export async function calcularPrecio(cursoId, cupon) {
  const { data, error } = await supabase.rpc('campus_calcular', { p_autogestivo: cursoId, p_cupon: cupon || null })
  if (error) throw error
  return data
}

export async function inscribir({ cursoId, nombre, correo, whatsapp, cupon, participanteId }) {
  const { data, error } = await supabase.rpc('campus_inscribir', {
    p_autogestivo: cursoId, p_nombre: nombre, p_correo: correo, p_whatsapp: whatsapp || null,
    p_cupon: cupon || null, p_participante: participanteId || null,
  })
  if (error) throw FALTA.test(error.message || '') ? new Error(CAMPUS_SIN_SQL) : error
  if (data?.error) throw new Error(data.error)
  // Si llegó con liga de recomendación, se registra quién lo recomendó (para los premios de la ruleta)
  const ref = refGuardado()
  if (ref && (data?.participante_id || participanteId)) {
    supabase.rpc('campus_asignar_referido', { p_participante: data.participante_id || participanteId, p_codigo: ref }).then(() => {}, () => {})
  }
  return data
}

// Liga de recomendación (?ref=CODIGO): se guarda en el navegador hasta que la persona se inscribe
export function guardarRef() {
  try {
    const ref = new URLSearchParams(window.location.search).get('ref')
    if (ref) localStorage.setItem('hcd_ref', ref.slice(0, 40))
  } catch (_) {}
}
export function refGuardado() {
  try { return localStorage.getItem('hcd_ref') || '' } catch (_) { return '' }
}

export async function subirComprobante({ inscripcionId, participanteId, archivo, referencia }) {
  if (!archivo) throw new Error('Selecciona la imagen o PDF de tu comprobante.')
  if (archivo.size > 10 * 1024 * 1024) throw new Error('El archivo pesa más de 10 MB.')
  if (!/^(image\/|application\/pdf)/.test(archivo.type || '')) throw new Error('Sube una imagen (JPG o PNG) o un PDF.')
  const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  const ruta = `comprobantes/${inscripcionId}/${Date.now()}.${ext}`
  const { error: e1 } = await supabase.storage.from('campus-comprobantes').upload(ruta, archivo, { contentType: archivo.type, upsert: false })
  if (e1) throw new Error('No se pudo subir el archivo: ' + e1.message)
  const { data, error } = await supabase.rpc('campus_enviar_comprobante', { p_inscripcion: inscripcionId, p_participante: participanteId, p_ruta: ruta, p_referencia: referencia || null })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return true
}

export async function misInscripciones(participanteId) {
  const { data, error } = await supabase.rpc('campus_mis_inscripciones', { p_participante: participanteId })
  if (error) return []
  return Array.isArray(data) ? data : []
}

export const ESTADO_INSCRIPCION = {
  pendiente_pago: { etiqueta: 'Pendiente de pago', fondo: '#fdf0d5', color: '#7a4a00' },
  comprobante_enviado: { etiqueta: 'Pago en revisión', fondo: '#e4ecfb', color: '#1d4689' },
  pagado: { etiqueta: 'Pagado · con acceso', fondo: '#d5efe8', color: '#0f5c4b' },
  rechazado: { etiqueta: 'Comprobante rechazado', fondo: '#fbe0dd', color: '#8f1d14' },
  cancelado: { etiqueta: 'Cancelado', fondo: '#ece6e8', color: '#5e4c52' },
}

export const TIPO_LECCION = { presentacion: 'Presentación interactiva', video: 'Video', lectura: 'Lectura', archivo: 'Manual', actividad: 'Actividad', examen: 'Examen', caso: 'Caso práctico' }
