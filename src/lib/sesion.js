// Sesión de empresa y alumno validada en el servidor (/api/sesion).
// El "pase" firmado vive solo en esta pestaña (sessionStorage) y se manda en las acciones que cuidan algo.
import { supabase } from './supabase'

const LLAVE_PASE = 'hcd_pase'
const LLAVE_TOKEN_DB = 'hcd_token_db'
const LLAVE_INICIO = 'hcd_sesion_inicio'
export const HORAS_SESION = 2 // empresa, alumno y administrador: la sesión se cierra a las 2 horas
export const MARCA_CLAVE = '••••' // así queda la columna portal_password cuando la contraseña ya está protegida

export const obtenerPase = () => { try { return sessionStorage.getItem(LLAVE_PASE) || '' } catch (_) { return '' } }
export const guardarPase = p => { try { p ? sessionStorage.setItem(LLAVE_PASE, p) : sessionStorage.removeItem(LLAVE_PASE) } catch (_) {} }
export const borrarPase = () => {
  guardarPase('')
  try { sessionStorage.removeItem(LLAVE_TOKEN_DB); sessionStorage.removeItem(LLAVE_INICIO) } catch (_) {}
}

// Token para la base de datos: solo se usa mientras no haya vencido
export function tokenBaseDatos() {
  try {
    const t = sessionStorage.getItem(LLAVE_TOKEN_DB)
    if (!t) return ''
    const exp = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp
    return exp * 1000 > Date.now() ? t : ''
  } catch (_) { return '' }
}
export const olvidarTokenBaseDatos = () => { try { sessionStorage.removeItem(LLAVE_TOKEN_DB) } catch (_) {} }

function guardarSesionServidor(r) {
  guardarPase(r.pase)
  try {
    if (r.token_db) sessionStorage.setItem(LLAVE_TOKEN_DB, r.token_db); else sessionStorage.removeItem(LLAVE_TOKEN_DB)
    sessionStorage.setItem(LLAVE_INICIO, String(Date.now()))
  } catch (_) {}
}

// Momento en que empezó la sesión de empresa/alumno (si no hay, empieza a contar ahora)
export function inicioSesionPortal() {
  try {
    let v = Number(sessionStorage.getItem(LLAVE_INICIO))
    if (!v) { v = Date.now(); sessionStorage.setItem(LLAVE_INICIO, String(v)) }
    return v
  } catch (_) { return Date.now() }
}

// Administrador: la sesión de Supabase se cierra a las 2 horas de haber entrado
const LLAVE_ADMIN = 'hcd_admin_inicio'
export const marcarInicioAdmin = () => { try { localStorage.setItem(LLAVE_ADMIN, String(Date.now())) } catch (_) {} }
export const borrarInicioAdmin = () => { try { localStorage.removeItem(LLAVE_ADMIN) } catch (_) {} }
export function inicioAdmin() {
  try {
    let v = Number(localStorage.getItem(LLAVE_ADMIN))
    if (!v) { v = Date.now(); localStorage.setItem(LLAVE_ADMIN, String(v)) }
    return v
  } catch (_) { return Date.now() }
}
export const vencida = inicio => Date.now() - inicio > HORAS_SESION * 3600e3

// Llama al servidor. Devuelve { sin_servidor: true } si la función no existe o no está configurada,
// para que el portal use su método anterior mientras tanto.
export async function servidor(accion, datos = {}) {
  try {
    const r = await fetch('/api/sesion', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...datos, accion, pase: obtenerPase() }),
    })
    if (r.status === 404 || r.status === 405) return { sin_servidor: true }
    const j = await r.json().catch(() => null)
    if (!j) return { sin_servidor: true }
    if (r.status === 429) return { error: j.error || 'Demasiados intentos. Espera unos minutos.' }
    return j
  } catch (_) { return { sin_servidor: true } }
}

const sinClaveLocal = fila => { if (!fila) return fila; const { portal_password, ...resto } = fila; return { ...resto, tiene_clave: !!portal_password } }

// ── Empresa ───────────────────────────────────────────────────────────────
export async function entrarEmpresa(idEmpresa, clave) {
  const r = await servidor('login_empresa', { id_empresa: idEmpresa, clave })
  if (!r.sin_servidor) {
    if (r.ok) guardarSesionServidor(r)
    return r
  }
  // Método anterior (solo mientras el servidor no esté configurado)
  const { data: emp } = await supabase.from('empresas').select('*').eq('id_empresa', String(idEmpresa).toUpperCase().trim()).maybeSingle()
  if (!emp) return { error: 'No existe una empresa con ese ID. Verifica que sea correcto (ej. EMP-0001).' }
  const guardada = String(emp.portal_password || '').trim()
  if (!guardada || guardada === MARCA_CLAVE || guardada !== String(clave).trim()) return { error: 'La contraseña es incorrecta. Verifica tus datos o contacta a soporte.' }
  if (emp.activo === false) return { error: 'Esta cuenta está inactiva. Contacta a Hablando con Datos.' }
  borrarPase(); inicioSesionPortal()
  return { ok: true, perfil: sinClaveLocal(emp) }
}

// ── Alumno ────────────────────────────────────────────────────────────────
// Respuestas posibles: { ok, perfil } · { crear_clave: true, nombre } · { error }
export async function entrarAlumno(usuario, clave, nueva) {
  const r = await servidor('login_alumno', { usuario, clave, nueva })
  if (!r.sin_servidor) {
    if (r.ok) guardarSesionServidor(r)
    return r
  }
  const valor = String(usuario).trim()
  let part = null
  if (valor.includes('@')) {
    const { data } = await supabase.from('participantes').select('*')
      .ilike('correo', valor.replace(/[%_\\]/g, '\\$&')).order('created_at', { ascending: true }).limit(1)
    part = data && data[0]
  } else {
    const { data } = await supabase.from('participantes').select('*').eq('id_empleado', valor.toUpperCase()).maybeSingle()
    part = data
  }
  if (!part) return { error: valor.includes('@') ? 'No encontramos una cuenta con ese correo.' : 'ID no encontrado. Si no recuerdas tu ID, solicítalo a Hablando con Datos.' }
  if (part.portal_password) {
    if (part.portal_password === MARCA_CLAVE) return { error: 'No pudimos validar tu contraseña en este momento. Intenta en unos minutos.' }
    if (!clave) return { error: 'Escribe tu contraseña.' }
    if (clave !== part.portal_password) return { error: 'Contraseña incorrecta.' }
  }
  borrarPase(); inicioSesionPortal()
  return { ok: true, perfil: sinClaveLocal(part) }
}

export async function cambiarClave(actual, nueva, { tabla, id, guardadaLocal } = {}) {
  const r = await servidor('cambiar_clave', { actual, nueva })
  if (!r.sin_servidor) return r
  if (guardadaLocal !== undefined && String(actual || '').trim() !== String(guardadaLocal || '').trim()) return { error: 'La contraseña actual no es correcta.' }
  const { error } = await supabase.from(tabla).update({ portal_password: String(nueva).trim() }).eq('id', id)
  return error ? { error: 'No se pudo cambiar: ' + error.message } : { ok: true }
}

// Contraseñas de los empleados de la empresa (para entregárselas). Devuelve { id: clave }.
export async function clavesEmpleados(empleados = []) {
  const r = await servidor('claves_empleados')
  if (r.ok) return r.claves || {}
  // Método anterior: la columna todavía trae la contraseña
  return Object.fromEntries(empleados.map(e => [e.id, e.portal_password && e.portal_password !== MARCA_CLAVE ? e.portal_password : null]))
}

// Contraseñas para el panel de administración (sesión real de Supabase). Devuelve { id: clave }.
export async function clavesAdmin(tabla, filas = []) {
  const mapa = Object.fromEntries(filas.map(f => [f.id, f.portal_password && f.portal_password !== MARCA_CLAVE ? f.portal_password : null]))
  const ids = filas.filter(f => f.portal_password === MARCA_CLAVE).map(f => f.id)
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from('claves_portal').select('fila_id, clave').eq('tabla', tabla).in('fila_id', ids.slice(i, i + 150))
    if (error) break
    ;(data || []).forEach(c => { mapa[c.fila_id] = c.clave })
  }
  return mapa
}

export async function claveAdmin(tabla, fila) {
  if (!fila) return null
  return (await clavesAdmin(tabla, [fila]))[fila.id] || null
}

// Foto de perfil del alumno: se recorta cuadrada a 512 px en el navegador y la sube el servidor
export async function subirFotoPerfil(archivo) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type || '') && !/\.(jpe?g|png|webp)$/i.test(archivo.name || '')) return { error: 'Elige una foto JPG, PNG o WebP.' }
  const url = URL.createObjectURL(archivo)
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la foto.')); i.src = url })
    const lado = Math.min(img.naturalWidth, img.naturalHeight)
    const c = document.createElement('canvas'); c.width = 512; c.height = 512
    c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 512, 512)
    let datos = c.toDataURL('image/webp', 0.85)
    if (!datos.startsWith('data:image/webp')) datos = c.toDataURL('image/jpeg', 0.85)
    const r = await servidor('foto', { imagen: datos })
    if (r.sin_servidor) return { error: 'La subida de fotos se activa en cuanto el servidor esté configurado.' }
    return r
  } catch (e) { return { error: e.message || 'No se pudo subir la foto.' } } finally { URL.revokeObjectURL(url) }
}

export const verseEnRanking = visible => servidor('ranking_visible', { visible })
