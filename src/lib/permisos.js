// Permisos del panel: el administrador principal tiene todo; los colaboradores (ej. el director) solo sus secciones.
import { supabase } from './supabase'

export const SECCIONES_ADMIN = [
  ['inicio', 'Dashboard'], ['cursos', 'Catálogo de cursos'], ['confirmados', 'Calendario de cursos'], ['proximos', 'Próximos cursos'],
  ['participantes', 'Participantes'], ['certificados', 'Certificados'], ['autogestivos', 'Campus autogestivo'], ['comunidad', 'Comunidad de alumnos'],
  ['evaluaciones', 'Evaluaciones'], ['auditoria', 'Auditoría / ZIP'], ['empresas', 'Empresas'], ['solicitudes', 'Solicitudes del asistente'],
  ['cotizador-especial', 'Cotizador especial'], ['cotizaciones', 'Cotizaciones'], ['compras', 'Compras y solicitudes'], ['seguimiento', 'Seguimiento comercial'],
  ['ventas', 'Ventas y cobranza'], ['candidatos', 'Candidatos'], ['marketing', 'Marketing'], ['recompensas', 'Recompensas y membresías'],
  ['vendedores', 'Vendedores'], ['comisiones', 'Comisiones'], ['renta', 'Renta de plataforma'], ['precios', 'Precios y catálogo'],
  ['cotizador-config', 'Config. cotizador'], ['asistente', 'Asistente HCD (configuración)'], ['agente', 'Agente: crear y modificar desde el Asistente'],
]

export async function cargarPermisos() {
  const { data, error } = await supabase.rpc('admin_mis_permisos')
  // Sin el SQL de la fase 11 todo sigue como antes (acceso completo)
  if (error || !data?.rol) return { rol: 'principal', secciones: ['*'], activo: true, sinSQL: true }
  return { ...data, secciones: data?.secciones || [] }
}

export const puede = (p, seccion) => !!p && p.activo !== false && (p.rol === 'principal' || (p.secciones || []).includes('*') || (p.secciones || []).includes(seccion))
export const esPrincipal = p => p?.rol === 'principal'

export function seccionDeRuta(pathname) {
  const m = String(pathname).match(/^\/admin\/?([^/?#]*)/)
  return m && m[1] ? m[1] : 'inicio'
}

// ── Una sola sesión abierta por cuenta ──
const LLAVE = 'hcd_admin_sesion_id'
export async function registrarSesionAdmin() {
  const id = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random()
  try { localStorage.setItem(LLAVE, id) } catch (_) {}
  await supabase.rpc('admin_registrar_sesion', { p_sesion: id }).then(() => {}, () => {})
}
export async function sesionAdminVigente() {
  let id = null
  try { id = localStorage.getItem(LLAVE) } catch (_) {}
  if (!id) { await registrarSesionAdmin(); return true }
  const { data, error } = await supabase.rpc('admin_sesion_vigente', { p_sesion: id })
  if (error) return true
  return data !== false
}
export const olvidarSesionAdmin = () => { try { localStorage.removeItem(LLAVE) } catch (_) {} }
