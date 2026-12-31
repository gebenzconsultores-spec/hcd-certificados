// Cumplimiento de capacitación de una empresa: puestos con cursos requeridos (por norma),
// constancias emitidas por HCD y su vigencia. Lo usan la Matriz de habilidades, las alertas,
// el paquete de evidencias y el tablero de preparación para auditoría.
import { supabase } from './supabase'

export const DIAS_AVISO = 60 // "por vencer" cuando faltan 60 días o menos
const DIAS_NUEVO_INGRESO = 90

export const ESTADOS = {
  ok: { etiqueta: 'Vigente', corto: '✓', color: '#0f7a63', fondo: '#e3f4ee' },
  por_vencer: { etiqueta: 'Por vencer', corto: '!', color: '#8a5a00', fondo: '#fdf0d2' },
  vencido: { etiqueta: 'Vencido', corto: '✕', color: '#b42318', fondo: '#fde4e1' },
  falta: { etiqueta: 'Falta', corto: '—', color: '#b42318', fondo: '#fff1ef' },
}

export const VIGENCIAS = [
  { meses: 0, etiqueta: 'No vence' },
  { meses: 12, etiqueta: '1 año' },
  { meses: 24, etiqueta: '2 años' },
  { meses: 36, etiqueta: '3 años' },
]

export const NORMAS_MATRIZ = ['IATF 16949', 'ISO 9001', 'VDA 6.3', 'CSR de cliente', 'ISO 14001', 'ISO 45001', 'TISAX', 'Interna']

// Plantillas de requisitos por norma (se ligan a tu catálogo cuando el nombre coincide)
export const PLANTILLAS = {
  'IATF 16949': [
    { curso: 'Interpretación IATF 16949', claves: ['iatf'], vigencia_meses: 36 },
    { curso: 'Core Tools (APQP, PPAP, AMEF, MSA, SPC)', claves: ['core tools', 'core'], vigencia_meses: 36 },
    { curso: 'AMEF AIAG-VDA', claves: ['amef', 'fmea'], vigencia_meses: 24 },
    { curso: 'MSA - Análisis de Sistemas de Medición', claves: ['msa', 'medicion', 'r&r', 'repetibilidad'], vigencia_meses: 24 },
    { curso: 'Auditor interno IATF 16949', claves: ['auditor interno iatf', 'auditor'], vigencia_meses: 36, solo: ['Calidad'] },
  ],
  'VDA 6.3': [
    { curso: 'Auditor de proceso VDA 6.3', claves: ['vda 6.3', 'auditor de proceso'], vigencia_meses: 36 },
    { curso: 'AMEF AIAG-VDA', claves: ['amef', 'fmea'], vigencia_meses: 24 },
  ],
  'ISO 9001': [
    { curso: 'Interpretación ISO 9001', claves: ['9001'], vigencia_meses: 36 },
    { curso: 'Auditor interno ISO 9001', claves: ['auditor interno iso 9001', 'auditor interno'], vigencia_meses: 36 },
  ],
  'ISO 45001': [{ curso: 'Interpretación ISO 45001', claves: ['45001'], vigencia_meses: 36 }],
  'ISO 14001': [{ curso: 'Interpretación ISO 14001', claves: ['14001'], vigencia_meses: 36 }],
  'TISAX': [{ curso: 'TISAX y seguridad de la información', claves: ['tisax'], vigencia_meses: 24 }],
}

export const normalizar = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim()

export function sumarMeses(fecha, meses) {
  const d = new Date(fecha)
  d.setMonth(d.getMonth() + Number(meses || 0))
  return d
}

const diasEntre = (a, b) => Math.round((b - a) / 86400000)
export const fechaCorta = f => f ? new Date(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : ''

// Une un requisito con las constancias de una persona
function constanciaDe(req, certsPersona) {
  const nombreReq = normalizar(req.curso)
  const coincide = certsPersona.filter(c => {
    if (req.curso_id && c.curso_id === req.curso_id) return true
    const n = normalizar(c.nombre_curso)
    return n && nombreReq && (n === nombreReq || n.includes(nombreReq) || nombreReq.includes(n))
  })
  return coincide.sort((a, b) => String(b.fecha_emision || b.created_at || '').localeCompare(String(a.fecha_emision || a.created_at || '')))[0] || null
}

export function estadoRequisito(req, certsPersona, hoy = new Date()) {
  const cert = constanciaDe(req, certsPersona)
  if (!cert) return { estado: 'falta', cert: null, vence: null }
  const meses = Number(req.vigencia_meses || 0)
  if (!meses) return { estado: 'ok', cert, vence: null }
  const vence = sumarMeses(cert.fecha_emision || cert.created_at, meses)
  const dias = diasEntre(hoy, vence)
  return { estado: dias < 0 ? 'vencido' : dias <= DIAS_AVISO ? 'por_vencer' : 'ok', cert, vence, dias }
}

export const puestoDe = (emp, puestos) => {
  const n = normalizar(emp.puesto)
  return n ? puestos.find(p => normalizar(p.nombre) === n) || null : null
}

// Evaluación completa
export function evaluar({ empleados = [], certs = [], puestos = [] }, hoy = new Date()) {
  const certsPorPersona = {}
  certs.forEach(c => { if (c.participante_id) (certsPorPersona[c.participante_id] ||= []).push(c) })

  const filas = []
  const sinPuesto = []
  const alertas = []
  const totales = { ok: 0, por_vencer: 0, vencido: 0, falta: 0 }

  for (const emp of empleados) {
    const puesto = puestoDe(emp, puestos)
    if (!puesto) { sinPuesto.push(emp); continue }
    const reqs = Array.isArray(puesto.requisitos) ? puesto.requisitos : []
    const celdas = reqs.map(req => ({ req, ...estadoRequisito(req, certsPorPersona[emp.id] || [], hoy) }))
    celdas.forEach(c => {
      totales[c.estado]++
      if (c.estado === 'vencido' || c.estado === 'por_vencer') alertas.push({ tipo: c.estado, emp, puesto, req: c.req, vence: c.vence, dias: c.dias })
    })
    const esNuevo = emp.created_at && diasEntre(new Date(emp.created_at), hoy) <= DIAS_NUEVO_INGRESO
    if (esNuevo && puesto.critico) {
      celdas.filter(c => c.estado === 'falta' && c.req.obligatorio !== false).forEach(c => alertas.push({ tipo: 'nuevo', emp, puesto, req: c.req }))
    }
    const cumplidas = celdas.filter(c => c.estado === 'ok' || c.estado === 'por_vencer').length
    filas.push({ emp, puesto, celdas, pct: celdas.length ? Math.round((cumplidas / celdas.length) * 100) : 100 })
  }

  const porPuesto = puestos.map(p => {
    const fs = filas.filter(f => f.puesto.id === p.id)
    const celdas = fs.flatMap(f => f.celdas)
    const ok = celdas.filter(c => c.estado === 'ok' || c.estado === 'por_vencer').length
    return { puesto: p, filas: fs, pct: celdas.length ? Math.round((ok / celdas.length) * 100) : null, huecos: celdas.filter(c => c.estado === 'falta' || c.estado === 'vencido') }
  })

  const total = totales.ok + totales.por_vencer + totales.vencido + totales.falta
  const orden = { vencido: 0, nuevo: 1, por_vencer: 2 }
  alertas.sort((a, b) => (orden[a.tipo] - orden[b.tipo]) || ((a.dias ?? 0) - (b.dias ?? 0)))
  return {
    filas, porPuesto, sinPuesto, alertas, totales,
    pct: total ? Math.round(((totales.ok + totales.por_vencer) / total) * 100) : null,
  }
}

const SIN_TABLA = /does not exist|schema cache|Could not find/i

// Carga todo lo necesario para evaluar a la empresa
export async function cargarCumplimiento(empresa) {
  const id = empresa.id
  const [a, b, pu, cu] = await Promise.all([
    supabase.from('participantes').select('id, nombre, correo, whatsapp, puesto, id_empleado, created_at').eq('registrado_por_empresa', id),
    supabase.from('participantes').select('id, nombre, correo, whatsapp, puesto, id_empleado, created_at').eq('empresa_id', id),
    supabase.from('matriz_puestos').select('*').eq('empresa_id', id).order('nombre'),
    supabase.from('cursos').select('id, nombre, duracion').eq('activo', true).order('nombre'),
  ])
  const empleados = [...(a.data || [])]
  for (const p of b.data || []) if (!empleados.find(x => x.id === p.id)) empleados.push(p)
  empleados.sort((x, y) => String(x.nombre || '').localeCompare(String(y.nombre || ''), 'es'))

  const campos = '*' // la constancia completa (se usa para generar el PDF)
  const certs = []
  const vistos = new Set()
  const agregar = lista => (lista || []).forEach(c => { if (!vistos.has(c.id)) { vistos.add(c.id); certs.push(c) } })
  const porEmpresa = await supabase.from('certificados').select(campos).eq('empresa_id', id).limit(5000)
  agregar(porEmpresa.data)
  const ids = empleados.map(e => e.id)
  for (let i = 0; i < ids.length; i += 150) {
    const r = await supabase.from('certificados').select(campos).in('participante_id', ids.slice(i, i + 150)).limit(5000)
    agregar(r.data)
  }
  return {
    empleados, certs,
    puestos: pu.data || [],
    sinTabla: !!(pu.error && SIN_TABLA.test(pu.error.message || '')),
    cursos: cu.data || [],
  }
}

export async function guardarPuesto(puesto) {
  const { id, ...datos } = puesto
  datos.updated_at = new Date().toISOString()
  const q = id ? supabase.from('matriz_puestos').update(datos).eq('id', id).select().single()
    : supabase.from('matriz_puestos').insert(datos).select().single()
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function borrarPuesto(id) {
  const { error } = await supabase.from('matriz_puestos').delete().eq('id', id)
  if (error) throw error
}

// Liga una plantilla con el catálogo: si existe un curso con ese nombre usa su id y nombre real
export function requisitosDePlantilla(norma, cursos, area) {
  const vistos = new Set()
  return (PLANTILLAS[norma] || [])
    .filter(p => !p.solo || !area || p.solo.includes(area))
    .map(p => {
      const c = cursos.find(x => p.claves.some(k => normalizar(x.nombre).includes(k)))
      return { curso: c ? c.nombre : p.curso, curso_id: c ? c.id : null, norma, vigencia_meses: p.vigencia_meses, obligatorio: true }
    })
    .filter(r => { const k = normalizar(r.curso); if (vistos.has(k)) return false; vistos.add(k); return true })
}

// Liga de WhatsApp para recordar a una persona
export function ligaWhatsApp(telefono, texto) {
  let t = String(telefono || '').replace(/\D/g, '')
  if (!t) return null
  if (t.length === 10) t = '52' + t
  return `https://wa.me/${t}?text=${encodeURIComponent(texto)}`
}
