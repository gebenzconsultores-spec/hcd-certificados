// Utilidades de sesión del lado del servidor (Vercel no publica archivos que empiezan con "_").
// - Pase firmado (HMAC-SHA256) para empresa y alumno: <datos base64url>.<firma>
// - Cliente de Supabase con la llave secreta (solo existe en el servidor).
import crypto from 'node:crypto'

export const HORAS_PASE = 2 // la sesión de empresa y alumno se cierra a las 2 horas

export function urlSupabase() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ''
}

// Llaves secretas candidatas (la integración de Supabase en Vercel crea las dos)
function llavesSecretas() {
  return [process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_SECRET_KEY].filter(Boolean)
}

function llaveFirma() {
  const base = process.env.SESION_SECRETO || process.env.SUPABASE_JWT_SECRET || llavesSecretas()[0]
  if (!base) return null
  // Se deriva una llave propia: el pase NO es un JWT de Supabase y no sirve para entrar a la base de datos.
  return crypto.createHmac('sha256', String(base)).update('hcd-pase-v1').digest()
}

export function sesionConfigurada() {
  return !!(urlSupabase() && llavesSecretas().length && llaveFirma())
}

const b64 = buf => Buffer.from(buf).toString('base64url')

export function firmarPase(tipo, id) {
  const llave = llaveFirma()
  if (!llave) return null
  const datos = b64(JSON.stringify({ t: tipo, id: String(id), exp: Date.now() + HORAS_PASE * 3600e3 }))
  const firma = b64(crypto.createHmac('sha256', llave).update(datos).digest())
  return `${datos}.${firma}`
}

// Devuelve { t, id } si el pase es válido y no ha vencido; si no, null.
export function leerPase(pase) {
  const llave = llaveFirma()
  if (!llave || typeof pase !== 'string' || pase.length > 600) return null
  const [datos, firma] = pase.split('.')
  if (!datos || !firma) return null
  const esperada = crypto.createHmac('sha256', llave).update(datos).digest()
  let recibida
  try { recibida = Buffer.from(firma, 'base64url') } catch (_) { return null }
  if (recibida.length !== esperada.length || !crypto.timingSafeEqual(recibida, esperada)) return null
  try {
    const p = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'))
    if (!p || !p.id || !['empresa', 'alumno'].includes(p.t) || !(p.exp > Date.now())) return null
    return { t: p.t, id: String(p.id) }
  } catch (_) { return null }
}

let llaveQueFunciona = null

// Llamada a la API REST de Supabase con la llave secreta. ruta: 'empresas?select=...' o 'rpc/funcion'
export async function sb(ruta, { metodo = 'GET', cuerpo, preferir } = {}) {
  const url = urlSupabase()
  const candidatas = llaveQueFunciona ? [llaveQueFunciona] : llavesSecretas()
  let ultimo = null
  for (const llave of candidatas) {
    const headers = { apikey: llave, 'content-type': 'application/json' }
    // Las llaves nuevas (sb_secret_...) no son JWT: van solo en "apikey".
    if (!/^sb_/.test(llave)) headers.authorization = `Bearer ${llave}`
    if (preferir) headers.prefer = preferir
    const r = await fetch(`${url}/rest/v1/${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) })
    if (r.status === 401 || r.status === 403) { ultimo = r; continue }
    llaveQueFunciona = llave
    const texto = await r.text()
    let datos = null
    try { datos = texto ? JSON.parse(texto) : null } catch (_) { datos = texto }
    if (!r.ok) {
      const err = new Error(datos?.message || `Supabase ${r.status}`)
      err.status = r.status
      throw err
    }
    return datos
  }
  const err = new Error('La llave secreta de Supabase no fue aceptada')
  err.status = ultimo?.status || 401
  throw err
}

// Token para la base de datos (mismo formato que la llave pública, firmado con el secreto JWT del proyecto).
// Lleva role "anon" más quién es (hcd_tipo, hcd_id): las reglas de la base de datos (RLS) lo usan para que
// cada empresa o alumno solo toque lo suyo. Vence junto con el pase.
export function firmarTokenDB(tipo, id) {
  const secreto = process.env.SUPABASE_JWT_SECRET
  const ref = refProyecto(urlSupabase())
  if (!secreto || !ref) return null
  const ahora = Math.floor(Date.now() / 1000)
  const cab = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const cuerpo = b64(JSON.stringify({ iss: 'supabase', ref, role: 'anon', iat: ahora, exp: ahora + HORAS_PASE * 3600, hcd_tipo: tipo, hcd_id: String(id) }))
  const firma = b64(crypto.createHmac('sha256', secreto).update(`${cab}.${cuerpo}`).digest())
  return `${cab}.${cuerpo}.${firma}`
}

export function llavePublica() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || ''
}

// Sube un archivo a Supabase Storage con la llave secreta (reemplaza si ya existe)
export async function subirArchivo(bucket, ruta, buffer, tipo) {
  const url = urlSupabase()
  let ultimo = null
  for (const llave of (llaveQueFunciona ? [llaveQueFunciona] : llavesSecretas())) {
    const headers = { apikey: llave, 'content-type': tipo, 'x-upsert': 'true', 'cache-control': '3600' }
    if (!/^sb_/.test(llave)) headers.authorization = `Bearer ${llave}`
    const r = await fetch(`${url}/storage/v1/object/${bucket}/${ruta}`, { method: 'POST', headers, body: buffer })
    if (r.status === 401 || r.status === 403) { ultimo = r; continue }
    if (!r.ok) { const e = new Error(`Storage ${r.status}: ${(await r.text()).slice(0, 160)}`); e.status = r.status; throw e }
    return `${url}/storage/v1/object/public/${bucket}/${ruta}`
  }
  const e = new Error('La llave secreta no fue aceptada por Storage'); e.status = ultimo?.status || 401; throw e
}

export function refProyecto(u) {
  const m = String(u || '').match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i)
  return m ? m[1] : null
}

export const enc = v => encodeURIComponent(String(v))
