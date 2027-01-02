// Inicio de sesión de empresa y alumno en el servidor.
// La contraseña se compara aquí, con la llave secreta de Supabase; el navegador nunca la descarga.
// Si sale bien se entrega un "pase" firmado que el portal manda en las acciones que cuidan algo
// (girar la ruleta, gastar preguntas del Asistente, ver contraseñas de empleados, cambiar contraseña).
import crypto from 'node:crypto'
import { sesionConfigurada, firmarPase, leerPase, sb, enc, urlSupabase, refProyecto, firmarTokenDB, llavePublica, HORAS_PASE, subirArchivo } from './_sesion.js'

const intentos = new Map() // ip -> [marcas de tiempo] (por instancia; frena ataques de fuerza bruta)
function demasiadosIntentos(ip) {
  const ahora = Date.now()
  const lista = (intentos.get(ip) || []).filter(t => ahora - t < 5 * 60e3)
  lista.push(ahora)
  intentos.set(ip, lista)
  if (intentos.size > 5000) intentos.clear()
  return lista.length > 12
}

function igual(a, b) {
  const x = crypto.createHash('sha256').update(String(a ?? '')).digest()
  const y = crypto.createHash('sha256').update(String(b ?? '')).digest()
  return crypto.timingSafeEqual(x, y)
}

const MARCA = '••••' // la columna queda así cuando la contraseña ya vive en claves_portal (sql_seguridad_sesion.sql)

async function claveDe(tabla, fila) {
  if (!fila || !fila.portal_password) return null
  if (fila.portal_password !== MARCA) return fila.portal_password
  const r = await sb(`claves_portal?select=clave&tabla=eq.${tabla}&fila_id=eq.${enc(fila.id)}&limit=1`)
  return r?.[0]?.clave || null
}

// Lo que recibe el portal al entrar: pase para el servidor + token para la base de datos
const entrega = (tipo, id) => ({ pase: firmarPase(tipo, id), token_db: firmarTokenDB(tipo, id), horas: HORAS_PASE })

const sinClave = fila => { if (!fila) return fila; const { portal_password, ...resto } = fila; return { ...resto, tiene_clave: !!portal_password } }
const claveValida = c => typeof c === 'string' && c.trim().length >= 6 && c.length <= 80

const respuestas = {
  async estado() {
    const servidor = refProyecto(urlSupabase())
    const portal = refProyecto(process.env.VITE_SUPABASE_URL)
    const r = { configurado: sesionConfigurada(), proyecto: servidor, coincide_con_portal: !!servidor && (!portal || portal === servidor) }
    if (r.configurado) {
      try { await sb('empresas?select=id&limit=1'); r.llave_ok = true } catch (e) { r.llave_ok = false; r.detalle = e.message }
    }
    // ¿La base de datos acepta el token de sesión? (requisito para sql_seguridad_fase2.sql)
    const token = firmarTokenDB('alumno', '00000000-0000-0000-0000-000000000000')
    const anon = llavePublica()
    if (token && anon && servidor) {
      try {
        const x = await fetch(`${urlSupabase()}/rest/v1/cursos?select=id&limit=1`, { headers: { apikey: anon, authorization: `Bearer ${token}` } })
        r.token_db_ok = x.ok
        if (!x.ok) r.detalle_token = (await x.text()).slice(0, 160)
      } catch (e) { r.token_db_ok = false; r.detalle_token = e.message }
    } else r.token_db_ok = false
    r.horas_sesion = HORAS_PASE
    return r
  },

  async login_empresa(b) {
    const id = String(b.id_empresa || '').toUpperCase().trim().slice(0, 40)
    if (!id || !b.clave) return { error: 'Escribe tu ID de empresa y tu contraseña.' }
    const filas = await sb(`empresas?select=*&id_empresa=eq.${enc(id)}&limit=1`)
    const emp = filas?.[0]
    if (!emp) return { error: 'No existe una empresa con ese ID. Verifica que sea correcto (ej. EMP-0001).' }
    const guardada = await claveDe('empresas', emp)
    if (!guardada || !igual(String(guardada).trim(), String(b.clave).trim())) {
      return { error: 'La contraseña es incorrecta. Verifica tus datos o contacta a soporte.' }
    }
    if (emp.activo === false) return { error: 'Esta cuenta está inactiva. Contacta a Hablando con Datos.' }
    return { ok: true, perfil: sinClave(emp), ...entrega('empresa', emp.id) }
  },

  async login_alumno(b) {
    const valor = String(b.usuario || '').trim().slice(0, 120)
    if (!valor) return { error: 'Escribe tu ID o tu correo.' }
    const filtro = valor.includes('@')
      ? `correo=ilike.${enc(valor.replace(/[%_\\*]/g, ''))}&order=created_at.asc`
      : `id_empleado=eq.${enc(valor.toUpperCase())}`
    const filas = await sb(`participantes?select=*&${filtro}&limit=1`)
    const part = filas?.[0]
    if (!part) return { error: valor.includes('@') ? 'No encontramos una cuenta con ese correo.' : 'ID no encontrado. Si no recuerdas tu ID, solicítalo a Hablando con Datos.' }

    if (!part.portal_password) {
      // Primera vez: la persona crea su contraseña. Solo se puede si aún no tenía una.
      if (!b.nueva) return { crear_clave: true, nombre: String(part.nombre || '').split(' ')[0] }
      if (!claveValida(b.nueva)) return { error: 'La contraseña debe tener al menos 6 caracteres.' }
      const act = await sb(`participantes?id=eq.${enc(part.id)}&portal_password=is.null`, {
        metodo: 'PATCH', cuerpo: { portal_password: b.nueva.trim() }, preferir: 'return=representation',
      })
      if (!act?.length) return { error: 'No se pudo guardar tu contraseña. Intenta de nuevo.' }
      return { ok: true, perfil: sinClave(act[0]), ...entrega('alumno', part.id) }
    }
    if (!b.clave) return { error: 'Escribe tu contraseña.' }
    const guardada = await claveDe('participantes', part)
    if (!guardada || !igual(guardada, b.clave)) return { error: 'Contraseña incorrecta.' }
    return { ok: true, perfil: sinClave(part), ...entrega('alumno', part.id) }
  },

  async cambiar_clave(b, quien) {
    if (!quien) return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    if (!claveValida(b.nueva)) return { error: 'La nueva contraseña debe tener al menos 6 caracteres.' }
    const tabla = quien.t === 'empresa' ? 'empresas' : 'participantes'
    const filas = await sb(`${tabla}?select=id,portal_password&id=eq.${enc(quien.id)}&limit=1`)
    const actual = await claveDe(tabla, filas?.[0])
    if (actual && !igual(String(actual).trim(), String(b.actual || '').trim())) return { error: 'La contraseña actual no es correcta.' }
    await sb(`${tabla}?id=eq.${enc(quien.id)}`, { metodo: 'PATCH', cuerpo: { portal_password: b.nueva.trim() } })
    return { ok: true }
  },

  // La empresa ve las contraseñas de SUS empleados (para entregárselas)
  async claves_empleados(b, quien) {
    if (quien?.t !== 'empresa') return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    const id = enc(quien.id)
    const filas = await sb(`participantes?select=id,portal_password&or=(empresa_id.eq.${id},registrado_por_empresa.eq.${id})&limit=5000`)
    const claves = Object.fromEntries((filas || []).map(f => [f.id, f.portal_password && f.portal_password !== MARCA ? f.portal_password : null]))
    const protegidos = (filas || []).filter(f => f.portal_password === MARCA).map(f => f.id)
    for (let i = 0; i < protegidos.length; i += 150) {
      const c = await sb(`claves_portal?select=fila_id,clave&tabla=eq.participantes&fila_id=in.(${protegidos.slice(i, i + 150).map(enc).join(',')})`)
      ;(c || []).forEach(x => { claves[x.fila_id] = x.clave })
    }
    return { ok: true, claves }
  },

  async ruleta_girar(b, quien) {
    if (quien?.t !== 'alumno') return { error: 'Tu sesión venció. Vuelve a entrar para girar.', sesion_vencida: true }
    const r = await sb('rpc/ruleta_girar', { metodo: 'POST', cuerpo: { p_participante: quien.id } })
    return r?.error ? { error: r.error } : { ok: true, resultado: r }
  },

  // Foto de perfil del alumno (la imagen ya llega recortada a 512 px desde el navegador)
  async foto(b, quien) {
    if (quien?.t !== 'alumno') return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    const m = String(b.imagen || '').match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/)
    if (!m) return { error: 'La imagen no es válida. Usa una foto JPG, PNG o WebP.' }
    const buf = Buffer.from(m[2], 'base64')
    if (buf.length > 900 * 1024) return { error: 'La foto pesa demasiado. Elige otra.' }
    const ext = m[1] === 'image/png' ? 'png' : m[1] === 'image/jpeg' ? 'jpg' : 'webp'
    const publica = await subirArchivo('avatares', `${quien.id}.${ext}`, buf, m[1])
    const foto_url = `${publica}?v=${Date.now()}`
    await sb(`participantes?id=eq.${enc(quien.id)}`, { metodo: 'PATCH', cuerpo: { foto_url } })
    return { ok: true, foto_url }
  },

  async ranking_visible(b, quien) {
    if (quien?.t !== 'alumno') return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    await sb(`participantes?id=eq.${enc(quien.id)}`, { metodo: 'PATCH', cuerpo: { ranking_visible: !!b.visible } })
    return { ok: true }
  },

  async asistente_consumir(b, quien) {
    if (!quien) return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    const rol = quien.t === 'empresa' ? 'empresa' : 'estudiante'
    const r = await sb('rpc/asistente_consumir', { metodo: 'POST', cuerpo: { p_rol: rol, p_sujeto: quien.id } })
    return { ok: true, cuota: r }
  },
}

// Cuenta nueva de colaborador del panel (solo el administrador principal)
async function crearCuentaAdmin(req, b) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const anon = llavePublica()
  const p = await fetch(`${urlSupabase()}/rest/v1/rpc/admin_es_principal`, { method: 'POST', headers: { apikey: anon, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}' })
  if (!p.ok || (await p.json()) !== true) return { error: 'Solo el administrador principal puede crear cuentas.' }
  const email = String(b.email || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Correo inválido.' }
  const clave = `HCD-${crypto.randomBytes(5).toString('base64url')}`
  let llave = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  const h = { apikey: llave, 'content-type': 'application/json' }
  if (!/^sb_/.test(llave)) h.authorization = `Bearer ${llave}`
  const r = await fetch(`${urlSupabase()}/auth/v1/admin/users`, { method: 'POST', headers: h, body: JSON.stringify({ email, password: clave, email_confirm: true }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) return { error: /already/i.test(j?.msg || j?.message || '') ? 'Ese correo ya tiene cuenta; solo asígnale permisos.' : (j?.msg || j?.message || `Error ${r.status}`) }
  return { ok: true, email, clave }
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method === 'GET') return res.status(200).json(await respuestas.estado())
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Método no permitido' }) }

  let b = req.body
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch (_) { b = {} } }
  b = b || {}
  const accion = String(b.accion || '')
  if (accion === 'admin_crear_cuenta') {
    if (!sesionConfigurada()) return res.status(200).json({ error: 'Falta la llave secreta de Supabase en Vercel.' })
    try { return res.status(200).json(await crearCuentaAdmin(req, b)) } catch (e) { return res.status(500).json({ error: e.message }) }
  }
  if (!respuestas[accion] || accion === 'estado') return res.status(400).json({ error: 'Acción desconocida' })

  // Sin llave secreta en Vercel: el portal usa su método anterior (no se rompe nada).
  if (!sesionConfigurada()) return res.status(200).json({ sin_servidor: true })

  if (accion.startsWith('login_')) {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon'
    if (demasiadosIntentos(ip)) return res.status(429).json({ error: 'Demasiados intentos. Espera 5 minutos.' })
  }
  try {
    const quien = leerPase(b.pase)
    return res.status(200).json(await respuestas[accion](b, quien))
  } catch (e) {
    console.error('sesion', accion, e.status, e.message)
    if (e.status === 401 || e.status === 403) return res.status(200).json({ sin_servidor: true })
    return res.status(500).json({ error: 'No pudimos completar la acción. Intenta de nuevo.' })
  }
}
