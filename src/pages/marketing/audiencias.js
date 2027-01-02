// Audiencias para campañas: de dónde salen los correos y WhatsApp (sesión de administrador).
import { supabase } from '../../lib/supabase'

export const AUDIENCIAS = [
  { id: 'alumnos', label: 'Todos los alumnos' },
  { id: 'miembros', label: 'Alumnos con membresía activa' },
  { id: 'no_miembros', label: 'Alumnos sin membresía (para ofrecerla)' },
  { id: 'campus', label: 'Alumnos del Campus en línea' },
  { id: 'curso', label: 'Alumnos con constancia de un curso…', conCurso: true },
  { id: 'empresas', label: 'Contactos de empresas cliente' },
  { id: 'prospectos', label: 'Prospectos (cotizaciones y diagnósticos)' },
  { id: 'manual', label: 'Pegar una lista (Excel o texto)' },
]

const valido = c => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c || '').trim()) && !/@sin-correo\.hcd$/i.test(c)
const tel = w => { let t = String(w || '').replace(/\D/g, ''); if (t.length === 10) t = '52' + t; return t.length >= 12 ? t : '' }

async function todo(consulta) {
  const filas = []
  for (let desde = 0; desde < 20000; desde += 1000) {
    const { data, error } = await consulta().range(desde, desde + 999)
    if (error) throw error
    filas.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return filas
}

// Pega texto de Excel: detecta correos y teléfonos por renglón
export function leerLista(texto) {
  return String(texto || '').split(/\r?\n/).map(l => {
    const correo = (l.match(/[^\s,;<>"]+@[^\s,;<>"]+\.[a-z]{2,}/i) || [])[0] || ''
    const numero = (l.replace(correo, '').match(/\+?\d[\d\s-]{8,}\d/) || [])[0] || ''
    const nombre = l.replace(correo, '').replace(numero, '').replace(/[\t,;]+/g, ' ').replace(/\s+/g, ' ').trim()
    return { nombre, correo, whatsapp: numero }
  }).filter(x => x.correo || x.whatsapp)
}

export async function cargarAudiencia(tipo, { curso = '', pegado = '' } = {}) {
  let gente = []
  if (tipo === 'manual') gente = leerLista(pegado)
  else if (tipo === 'empresas') {
    const e = await todo(() => supabase.from('empresas').select('nombre, contacto_nombre, contacto_email, contacto_whatsapp').eq('activo', true))
    gente = e.map(x => ({ nombre: x.contacto_nombre || x.nombre, correo: x.contacto_email, whatsapp: x.contacto_whatsapp, extra: x.nombre }))
  } else if (tipo === 'prospectos') {
    const s = await todo(() => supabase.from('solicitudes_asistente').select('contacto_nombre, contacto_correo, contacto_whatsapp, empresa_nombre, curso_nombre').order('created_at', { ascending: false }))
    gente = s.map(x => ({ nombre: x.contacto_nombre, correo: x.contacto_correo, whatsapp: x.contacto_whatsapp, extra: x.curso_nombre }))
  } else {
    const p = await todo(() => supabase.from('participantes').select('id, nombre, correo, whatsapp'))
    let ids = null
    if (tipo === 'miembros' || tipo === 'no_miembros') {
      const hoy = new Date().toISOString().slice(0, 10)
      const m = await todo(() => supabase.from('membresias_alumno').select('participante_id, periodo_fin').eq('estado', 'activa'))
      const activos = new Set(m.filter(x => !x.periodo_fin || String(x.periodo_fin).slice(0, 10) >= hoy).map(x => x.participante_id))
      ids = tipo === 'miembros' ? activos : new Set(p.filter(x => !activos.has(x.id)).map(x => x.id))
    } else if (tipo === 'campus') {
      const i = await todo(() => supabase.from('campus_inscripciones').select('participante_id').eq('estado', 'pagado'))
      ids = new Set(i.map(x => x.participante_id))
    } else if (tipo === 'curso') {
      const c = await todo(() => supabase.from('certificados').select('participante_id').ilike('nombre_curso', `%${curso.replace(/[%_]/g, '')}%`))
      ids = new Set(c.map(x => x.participante_id))
    }
    gente = p.filter(x => !ids || ids.has(x.id)).map(x => ({ nombre: x.nombre, correo: x.correo, whatsapp: x.whatsapp }))
  }
  // Quitar duplicados y a quienes pidieron no recibir correos
  let bajas = new Set()
  try { const b = await todo(() => supabase.from('mk_bajas').select('correo')); bajas = new Set(b.map(x => x.correo)) } catch (_) {}
  const vistos = new Set(); const vistosTel = new Set()
  const lista = []
  for (const g of gente) {
    const correo = valido(g.correo) ? String(g.correo).trim().toLowerCase() : ''
    const wa = tel(g.whatsapp)
    const clave = correo || wa
    if (!clave || vistos.has(clave) || (wa && !correo && vistosTel.has(wa))) continue
    vistos.add(clave); if (wa) vistosTel.add(wa)
    lista.push({ nombre: String(g.nombre || '').trim(), correo: bajas.has(correo) ? '' : correo, whatsapp: wa, extra: g.extra || '', baja: bajas.has(correo) })
  }
  return lista
}

export function descargarCSV(lista, nombre = 'audiencia') {
  const filas = [['Nombre', 'Correo', 'WhatsApp', 'Detalle'], ...lista.map(x => [x.nombre, x.correo, x.whatsapp, x.extra || ''])]
  const csv = '\uFEFF' + filas.map(f => f.map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `${nombre}.csv`; a.click()
}
