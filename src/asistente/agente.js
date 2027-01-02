// Acciones del agente del administrador (sesión real de Supabase). Cada una se muestra antes y se ejecuta al confirmar.
import { supabase } from '../lib/supabase'
import { buscarParecidos, normalizar } from './texto.js'
import { buscarEmpresas, empleadosDeEmpresa } from './datos.js'

const PREFIJO_FAMILIA = { 'Sistemas de Gestión': 'SG', 'Herramientas Automotrices': 'AUTO', 'Lean Six Sigma': 'LEAN', 'Estadística y Software': 'EST' }
const diasPorHoras = h => { h = Number(h) || 0; return h <= 8 ? 1 : h <= 16 ? 2 : h <= 24 ? 3 : 4 }

// ── Catálogo de cursos ──
export async function familiasCursos() {
  const { data } = await supabase.from('familias').select('id, nombre').order('nombre')
  return data || []
}

// Elige la familia por el nombre que dio o por palabras clave del curso
export function adivinarFamilia(familias, pista, nombreCurso) {
  if (pista) {
    const f = buscarParecidos(pista, familias, x => x.nombre, 0.4)[0]
    if (f) return f.item
  }
  const n = normalizar(`${pista || ''} ${nombreCurso || ''}`)
  const reglas = [
    [/iatf|iso|vda|auditor|gestion|tisax|9001|14001|45001|50001/, 'Sistemas de Gestión'],
    [/amef|fmea|apqp|ppap|msa|spc|core|r&r|repetib|automotri|8d/, 'Herramientas Automotrices'],
    [/lean|six|sigma|kaizen|5s|smed|vsm|tpm|kanban/, 'Lean Six Sigma'],
    [/excel|power bi|estadist|minitab|python|datos|sql/, 'Estadística y Software'],
  ]
  const r = reglas.find(([re]) => re.test(n))
  return (r && familias.find(f => f.nombre === r[1])) || familias[0] || null
}

export async function crearCursoCatalogo({ nombre, horas, modalidad, familia, temario }) {
  const { data: existentes } = await supabase.from('cursos').select('id, nombre, familia_id, clave_interna').limit(3000)
  if ((existentes || []).some(c => normalizar(c.nombre) === normalizar(nombre))) throw new Error(`Ya existe un curso llamado "${nombre}" en el catálogo.`)
  const prefijo = PREFIJO_FAMILIA[familia?.nombre] || 'CUR'
  let max = 0
  ;(existentes || []).filter(c => c.familia_id === familia?.id).forEach(c => {
    const m = String(c.clave_interna || '').match(new RegExp(`${prefijo}-(\\d+)`))
    if (m) max = Math.max(max, parseInt(m[1], 10))
  })
  const base = {
    nombre, duracion: Number(horas) || 8, dias: diasPorHoras(horas), categoria: 'B', familia_id: familia?.id || null,
    clave_interna: `${prefijo}-${String(max + 1).padStart(2, '0')}`, modalidad: modalidad === 'online' ? 'online' : 'presencial',
    activo: true, es_publico: true,
  }
  let r = await supabase.from('cursos').insert(temario ? { ...base, temario } : base).select().single()
  if (r.error && temario && /temario/.test(r.error.message || '')) r = await supabase.from('cursos').insert(base).select().single()
  if (r.error) throw r.error
  return r.data
}

// ── Alumnos ──
export async function siguienteIdAlumno() {
  try {
    const { data } = await supabase.rpc('siguiente_id', { p_prefijo: 'ALU', p_tabla: 'participantes', p_columna: 'id_empleado' })
    if (data) return data
  } catch (_) {}
  const { data } = await supabase.from('participantes').select('id_empleado').not('id_empleado', 'is', null)
  const max = Math.max(0, ...(data || []).map(p => parseInt(String(p.id_empleado || '').replace(/\D/g, ''), 10) || 0))
  return `ALU-${String(max + 1).padStart(4, '0')}`
}

export async function altaParticipante({ nombre, correo, whatsapp, puesto, empresa }) {
  if (correo) {
    const { data: ya } = await supabase.from('participantes').select('id, nombre, id_empleado').ilike('correo', correo).limit(1)
    if (ya?.length) throw new Error(`Ya existe una persona con ese correo: ${ya[0].nombre} (${ya[0].id_empleado || 'sin ID'}).`)
  }
  const id_empleado = await siguienteIdAlumno()
  const clave = `HCD-${Math.floor(1000 + Math.random() * 9000)}`
  const { data, error } = await supabase.from('participantes').insert({
    nombre, correo: correo || `${id_empleado.toLowerCase()}@sin-correo.hcd`, whatsapp: whatsapp || null, puesto: puesto || null, id_empleado,
    portal_password: clave, empresa_id: empresa?.id || null, registrado_por_empresa: empresa?.id || null, tipo: empresa ? 'empresa' : 'individual',
  }).select('id, nombre, id_empleado').single()
  if (error) throw error
  return { ...data, clave }
}

// ── Asignaciones ──
export async function prepararAsignacion({ empresa, curso, personas }) {
  const empleados = await empleadosDeEmpresa(empresa.id)
  if (!personas || !String(personas).trim()) return { elegidos: empleados, noEncontrados: [] }
  const nombres = String(personas).split(/,| y /).map(x => x.trim()).filter(Boolean)
  const elegidos = []; const noEncontrados = []
  for (const n of nombres) {
    const e = buscarParecidos(n, empleados, x => x.nombre, 0.6)[0]
    if (e && !elegidos.includes(e.item)) elegidos.push(e.item); else if (!e) noEncontrados.push(n)
  }
  return { elegidos, noEncontrados, curso }
}

export async function guardarAsignacion({ empresa, curso, elegidos, fecha }) {
  const { data: ya } = await supabase.from('asignaciones').select('empleado_id').eq('curso_id', curso.id).in('empleado_id', elegidos.map(e => e.id))
  const previos = new Set((ya || []).map(a => a.empleado_id))
  const nuevos = elegidos.filter(e => !previos.has(e.id))
  if (nuevos.length) {
    const { error } = await supabase.from('asignaciones').insert(nuevos.map(e => ({
      empresa_id: empresa.id, empleado_id: e.id, empleado_nombre: e.nombre, curso_id: curso.id, curso_nombre: curso.nombre,
      tipo: 'curso', fecha_programada: fecha || null, estado: 'asignado',
    })))
    if (error) throw error
  }
  const { error: e2 } = await supabase.from('participantes').update({ acceso_examen: true }).in('id', elegidos.map(e => e.id))
  if (e2) throw e2
  return { nuevos: nuevos.length, yaEstaban: previos.size }
}

// ── Campus ──
export async function buscarCursoCampus(nombre) {
  const { data } = await supabase.from('autogestivos').select('id, titulo').limit(500)
  return buscarParecidos(nombre, data || [], c => c.titulo, 0.45).map(x => x.item)
}

export async function crearCupon({ codigo, tipo, valor, autogestivo, usos, vigencia }) {
  const { data, error } = await supabase.from('campus_cupones').insert({
    codigo: String(codigo).toUpperCase().replace(/\s+/g, ''), descripcion: 'Creado con el Asistente HCD', tipo: tipo === 'monto' ? 'monto' : 'porcentaje',
    valor: Number(valor), autogestivo_id: autogestivo?.id || null, usos_max: usos ? Number(usos) : null, vigente_hasta: vigencia || null, activo: true,
  }).select().single()
  if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'Ese código de cupón ya existe.' : error.message)
  return data
}

export async function elegirEmpresa(texto) {
  if (!texto) return []
  return buscarEmpresas(texto).catch(() => [])
}

export const SECCIONES_ADMIN = {
  dashboard: '/admin', inicio: '/admin', cursos: '/admin/cursos', catalogo: '/admin/cursos', precios: '/admin/precios', participantes: '/admin/participantes',
  alumnos: '/admin/participantes', certificados: '/admin/certificados', constancias: '/admin/certificados', auditoria: '/admin/auditoria', proximos: '/admin/proximos',
  convocatorias: '/admin/proximos', confirmados: '/admin/confirmados', empresas: '/admin/empresas', candidatos: '/admin/candidatos', vendedores: '/admin/vendedores',
  comisiones: '/admin/comisiones', evaluaciones: '/admin/evaluaciones', cotizaciones: '/admin/cotizaciones', ventas: '/admin/ventas', renta: '/admin/renta',
  compras: '/admin/compras', seguimiento: '/admin/seguimiento', recompensas: '/admin/recompensas', solicitudes: '/admin/solicitudes',
  asistente: '/admin/asistente', configuracion: '/admin/asistente', autogestivos: '/admin/autogestivos', campus: '/admin/autogestivos', equipo: '/admin/equipo',
}
export function rutaSeccion(s) {
  const n = normalizar(s).replace(/\s+/g, '')
  const k = Object.keys(SECCIONES_ADMIN).find(x => n.includes(x))
  return k ? SECCIONES_ADMIN[k] : null
}
