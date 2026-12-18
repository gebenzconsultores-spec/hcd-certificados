// Acceso a datos del Asistente HCD. Todas las consultas se limitan al
// contexto de quien conversa (empresa o participante) cuando aplica.
import { supabase } from '../lib/supabase'
import { buscarParecidos, normalizar } from './texto.js'

let cacheCursos = null
export async function catalogoCursos() {
  if (cacheCursos) return cacheCursos
  const { data, error } = await supabase.from('cursos').select('id, nombre, duracion, modalidad').eq('activo', true).order('nombre')
  if (error) throw error
  cacheCursos = data || []
  return cacheCursos
}

export async function empleadosDeEmpresa(empresaId) {
  const [a, b] = await Promise.all([
    supabase.from('participantes').select('id, nombre, correo, whatsapp, puesto, id_empleado, portal_password, empresa_id').eq('registrado_por_empresa', empresaId),
    supabase.from('participantes').select('id, nombre, correo, whatsapp, puesto, id_empleado, portal_password, empresa_id').eq('empresa_id', empresaId),
  ])
  if (a.error) throw a.error
  const lista = [...(a.data || [])]
  for (const p of b.data || []) if (!lista.find(x => x.id === p.id)) lista.push(p)
  return lista
}

async function siguienteIdEmpleado() {
  try {
    const { data } = await supabase.rpc('siguiente_id', { p_prefijo: 'ALU', p_tabla: 'participantes', p_columna: 'id_empleado' })
    if (data) return data
  } catch (_) {}
  const { data: existentes } = await supabase.from('participantes').select('id_empleado').not('id_empleado', 'is', null)
  let max = 0
  ;(existentes || []).forEach(e => { const m = (e.id_empleado || '').match(/ALU-(\d+)/); if (m) max = Math.max(max, parseInt(m[1], 10)) })
  return `ALU-${String(max + 1).padStart(4, '0')}`
}

// Guarda la lista ya revisada. Crea los nuevos y actualiza los existentes con cambios.
export async function guardarEmpleados({ comparacion, empresa, avisarAdmin = true }) {
  const creados = [], actualizados = [], errores = []
  for (const f of comparacion) {
    try {
      if (f.accion === 'nuevo') {
        const id_empleado = await siguienteIdEmpleado()
        const { error } = await supabase.from('participantes').insert({
          nombre: f.nombre, correo: f.correo || null, whatsapp: f.whatsapp || null, puesto: f.puesto || null,
          id_empleado, empresa_id: empresa.id, registrado_por_empresa: empresa.id, tipo: 'empresa',
        })
        if (error) throw error
        creados.push({ nombre: f.nombre, id_empleado })
      } else if (f.accion === 'actualizar') {
        const { error } = await supabase.from('participantes').update(f.cambios).eq('id', f.existente.id)
        if (error) throw error
        actualizados.push({ nombre: f.nombre })
      }
    } catch (e) {
      errores.push({ nombre: f.nombre || `Fila ${f.fila}`, motivo: e.message || 'error' })
    }
  }
  if (avisarAdmin && (creados.length || actualizados.length)) {
    try {
      await supabase.from('notificaciones').insert({
        tipo: 'empleado', titulo: 'Lista de empleados cargada con el Asistente',
        mensaje: `${empresa.nombre}: ${creados.length} nuevos, ${actualizados.length} actualizados`,
        link: '/admin/participantes',
      })
    } catch (_) {}
  }
  return { creados, actualizados, errores }
}

// Constancias filtradas por empresa o participante, y opcionalmente por nombre y curso.
export async function buscarConstancias({ empresaId, participanteId, nombre, curso, mes } = {}) {
  let q = supabase.from('certificados').select('*, curso:cursos(nombre, aval_institucion, nombre_aval)').order('fecha_emision', { ascending: false }).limit(1000)
  if (participanteId) q = q.eq('participante_id', participanteId)
  if (empresaId) q = q.eq('empresa_id', empresaId)
  const { data, error } = await q
  if (error) throw error
  let lista = data || []
  if (nombre) lista = buscarParecidos(nombre, lista, c => c.nombre_participante, 0.67).map(x => x.item)
  if (curso) {
    const porCurso = buscarParecidos(curso, lista, c => c.nombre_curso, 0.5).map(x => x.item)
    if (porCurso.length) lista = porCurso
  }
  if (mes !== undefined && mes !== null) lista = lista.filter(c => c.fecha_emision && new Date(c.fecha_emision).getMonth() === mes)
  return lista
}

// Asignaciones sin terminar (examen pendiente) de una empresa o de un participante.
export async function pendientesExamen({ empresaId, participanteId, curso } = {}) {
  let q = supabase.from('asignaciones').select('*').order('fecha_programada', { ascending: true })
  if (participanteId) q = q.eq('empleado_id', participanteId)
  if (empresaId) q = q.eq('empresa_id', empresaId)
  const { data, error } = await q
  if (error) throw error
  let lista = (data || []).filter(a => !['completado', 'cancelado', 'aprobado'].includes(a.estado) && (a.curso_id || a.microcurso_id))
  if (lista.length) {
    const ids = [...new Set(lista.map(a => a.empleado_id).filter(Boolean))]
    const { data: certs } = ids.length
      ? await supabase.from('certificados').select('participante_id, curso_id').in('participante_id', ids)
      : { data: [] }
    const hechos = new Set((certs || []).map(c => `${c.participante_id}|${c.curso_id}`))
    lista = lista.filter(a => !a.curso_id || !hechos.has(`${a.empleado_id}|${a.curso_id}`))
  }
  if (curso) {
    const filtrado = buscarParecidos(curso, lista, a => a.curso_nombre || a.microcurso_titulo || '', 0.5).map(x => x.item)
    if (filtrado.length) lista = filtrado
  }
  return lista
}

export async function buscarParticipantes(nombre) {
  const { data, error } = await supabase.from('participantes')
    .select('id, nombre, correo, whatsapp, id_empleado, empresa_id, tokens_balance, empresa:empresas(nombre)')
    .ilike('nombre', `%${String(nombre).trim().split(/\s+/)[0]}%`).limit(200)
  if (error) throw error
  return buscarParecidos(nombre, data || [], p => p.nombre, 0.67).map(x => x.item).slice(0, 8)
}

export async function buscarEmpresas(nombre) {
  const { data, error } = await supabase.from('empresas').select('id, nombre, id_empresa, contacto_nombre, contacto_email, contacto_whatsapp').limit(1000)
  if (error) throw error
  const n = normalizar(nombre)
  const exacta = (data || []).filter(e => normalizar(e.id_empresa) === n)
  if (exacta.length) return exacta
  return buscarParecidos(nombre, data || [], e => e.nombre, 0.6).map(x => x.item).slice(0, 6)
}

export async function crearSolicitud(datos) {
  const { data, error } = await supabase.from('solicitudes_asistente').insert(datos).select().single()
  if (error) {
    if (/solicitudes_asistente/.test(error.message || '') && /(does not exist|schema cache)/i.test(error.message || '')) {
      throw new Error('Falta activar la tabla de solicitudes en la base de datos (archivo sql_asistente_y_seguridad.sql).')
    }
    throw error
  }
  try {
    await supabase.from('notificaciones').insert({
      tipo: 'solicitud_asistente',
      titulo: 'Nueva solicitud de cotización (Asistente)',
      mensaje: `${datos.empresa_nombre || datos.contacto_nombre}: ${datos.curso_nombre}${datos.num_personas ? ' · ' + datos.num_personas + ' personas' : ''}`,
      link: '/admin/solicitudes',
    })
  } catch (_) {}
  return data
}

export async function resumenAdmin() {
  const hoy = new Date()
  const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString()
  const cuenta = (tabla, filtro) => {
    let q = supabase.from(tabla).select('id', { count: 'exact', head: true })
    if (filtro) q = filtro(q)
    return q.then(r => r.count || 0).catch(() => 0)
  }
  const [solicitudes, certMes, participantes, cotEnviadas] = await Promise.all([
    cuenta('solicitudes_asistente', q => q.eq('estado', 'nueva')),
    cuenta('certificados', q => q.gte('created_at', inicioMes)),
    cuenta('participantes'),
    cuenta('cotizaciones_especiales', q => q.eq('estado', 'enviada')),
  ])
  return { solicitudes, certMes, participantes, cotEnviadas }
}
