// Contenido pagado del Campus: solo se entrega a quien tiene la inscripción pagada (o membresía si el curso es de membresía).
// La llave pública ya no puede leer videos, diapositivas, juegos, casos ni archivos (ver sql_campus_protegido.sql).
//   POST { accion: 'lecciones', pase, autogestivo_id }  → lecciones completas del curso
//   POST { accion: 'muestras', autogestivo_id }         → contenido de las clases de muestra (público)
//   GET  ?archivo=<leccion_id>&t=<firma>                → descarga del manual/formato protegido (liga de 30 min)
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { sesionConfigurada, leerPase, sb, enc } from './_sesion.js'

const CAMPOS_PUBLICOS = 'id,autogestivo_id,modulo,titulo,tipo,duracion_min,vista_previa,orden,created_at'
const MIN_LIGA = 30

function llave() {
  const base = process.env.SESION_SECRETO || process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  return base ? crypto.createHmac('sha256', String(base)).update('hcd-archivo-v1').digest() : null
}
function firmarArchivo(leccionId) {
  const exp = Date.now() + MIN_LIGA * 60e3
  const f = crypto.createHmac('sha256', llave()).update(`${leccionId}.${exp}`).digest('base64url')
  return `${exp}.${f}`
}
function archivoValido(leccionId, t) {
  const [exp, f] = String(t || '').split('.')
  if (!exp || !f || Number(exp) < Date.now()) return false
  const esperada = crypto.createHmac('sha256', llave()).update(`${leccionId}.${exp}`).digest()
  const recibida = Buffer.from(f, 'base64url')
  return recibida.length === esperada.length && crypto.timingSafeEqual(recibida, esperada)
}

// Los manuales que antes estaban en /public/campus/... ahora viven en /privado/campus/... (no se publican)
const RE_PRIVADO = /^(?:https?:\/\/[^/]*(?:hablandocondatos\.com(?:\.mx)?|vercel\.app))?(\/campus\/[^?#]+\.(?:pdf|xlsx|xls|docx|pptx|zip))$/i
const esPrivado = u => typeof u === 'string' && RE_PRIVADO.test(u.trim())
const rutaPrivada = u => u.trim().match(RE_PRIVADO)[1]
// Los PDF (manuales) solo se consultan en línea con el visor protegido: la liga nunca llega al navegador
const esPdf = u => /\.pdf(?:$|[?#])/i.test(String(u || ''))
function protegerLigas(l) {
  if (esPdf(l.archivo_url)) return { ...l, archivo_url: null, visor: true }
  if (esPrivado(l.archivo_url)) return { ...l, archivo_url: `/api/campus?archivo=${l.id}&t=${firmarArchivo(l.id)}` }
  return l
}

// Lee el archivo (carpeta privada del servidor o liga de Storage) y lo devuelve como bytes
async function leerArchivo(url) {
  if (esPrivado(url)) {
    const rel = path.normalize(decodeURIComponent(rutaPrivada(url))).replace(/^([/\\])+/, '')
    if (rel.includes('..')) throw new Error('Ruta inválida')
    return fs.readFile(path.join(process.cwd(), 'privado', rel))
  }
  if (!/^https:\/\//i.test(url)) throw new Error('Archivo no disponible')
  const r = await fetch(url)
  if (!r.ok) throw new Error(`No se pudo leer el archivo (${r.status})`)
  return Buffer.from(await r.arrayBuffer())
}
const enviarPdf = (res, datos) => { res.setHeader('content-type', 'application/pdf'); res.setHeader('content-disposition', 'inline'); res.setHeader('x-content-type-options', 'nosniff'); return res.status(200).send(datos) }

async function tieneAcceso(participanteId, autogestivoId) {
  const [curso] = await sb(`autogestivos?select=id,activo,solo_membresia&id=eq.${enc(autogestivoId)}&limit=1`)
  if (!curso || !curso.activo) return { ok: false, motivo: 'Este curso no está disponible.' }
  const ins = await sb(`campus_inscripciones?select=estado,pagado_at,created_at&participante_id=eq.${enc(participanteId)}&autogestivo_id=eq.${enc(autogestivoId)}&order=created_at.desc&limit=5`)
  if ((ins || []).some(i => i.estado === 'pagado')) return { ok: true }
  if (curso.solo_membresia) {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
    const mems = await sb(`membresias_alumno?select=periodo_fin&participante_id=eq.${enc(participanteId)}&estado=eq.activa`)
    if ((mems || []).some(m => !m.periodo_fin || String(m.periodo_fin).slice(0, 10) >= hoy)) return { ok: true }
  }
  return { ok: false, motivo: 'Tu inscripción aún no está pagada.' }
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  if (!sesionConfigurada()) return res.status(200).json({ sin_servidor: true })

  try {
    if (req.method === 'GET') {
      const id = String(req.query?.archivo || '')
      if (!/^[0-9a-f-]{36}$/i.test(id) || !archivoValido(id, req.query?.t)) return res.status(403).send('La liga venció. Vuelve a abrir la lección.')
      const [l] = await sb(`autogestivo_lecciones?select=archivo_url&id=eq.${enc(id)}&limit=1`)
      if (!l || !esPrivado(l.archivo_url)) return res.status(404).send('No encontrado')
      const rel = path.normalize(decodeURIComponent(rutaPrivada(l.archivo_url))).replace(/^([/\\])+/, '')
      if (rel.includes('..')) return res.status(400).send('Ruta inválida')
      const ruta = path.join(process.cwd(), 'privado', rel)
      const datos = await fs.readFile(ruta)
      const ext = path.extname(ruta).toLowerCase()
      const tipos = { '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
      res.setHeader('content-type', tipos[ext] || 'application/octet-stream')
      res.setHeader('content-disposition', `${ext === '.pdf' ? 'inline' : 'attachment'}; filename="${path.basename(ruta)}"`)
      return res.status(200).send(datos)
    }

    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Método no permitido' }) }
    let b = req.body
    if (typeof b === 'string') { try { b = JSON.parse(b) } catch (_) { b = {} } }
    b = b || {}
    // Visor protegido: manual de una lección del Campus
    if (b.accion === 'archivo') {
      const quien = leerPase(b.pase)
      if (quien?.t !== 'alumno') return res.status(401).json({ error: 'Tu sesión venció. Vuelve a entrar.' })
      const [l] = await sb(`autogestivo_lecciones?select=id,autogestivo_id,archivo_url,vista_previa&id=eq.${enc(String(b.leccion_id || ''))}&limit=1`)
      if (!l?.archivo_url) return res.status(404).json({ error: 'No encontrado' })
      if (!l.vista_previa) { const a = await tieneAcceso(quien.id, l.autogestivo_id); if (!a.ok) return res.status(403).json({ error: a.motivo }) }
      return enviarPdf(res, await leerArchivo(l.archivo_url))
    }
    // Visor protegido: manual de un curso presencial (solo si lo aprobó)
    if (b.accion === 'manual_curso') {
      const quien = leerPase(b.pase)
      if (quien?.t !== 'alumno') return res.status(401).json({ error: 'Tu sesión venció. Vuelve a entrar.' })
      const cid = enc(String(b.curso_id || ''))
      const [cert] = await sb(`certificados?select=id&participante_id=eq.${enc(quien.id)}&curso_id=eq.${cid}&limit=1`)
      const [apr] = cert ? [cert] : await sb(`resultados_examen?select=id&participante_id=eq.${enc(quien.id)}&curso_id=eq.${cid}&aprobado=is.true&limit=1`)
      if (!apr) return res.status(403).json({ error: 'El manual se abre cuando apruebas el curso.' })
      const [c] = await sb(`cursos?select=manual_url&id=eq.${cid}&limit=1`)
      if (!c?.manual_url) return res.status(404).json({ error: 'Este curso no tiene manual.' })
      return enviarPdf(res, await leerArchivo(c.manual_url))
    }

    const cursoId = String(b.autogestivo_id || '')
    if (!/^[0-9a-f-]{36}$/i.test(cursoId)) return res.status(400).json({ error: 'Curso inválido' })

    if (b.accion === 'muestras') {
      const filas = await sb(`autogestivo_lecciones?select=*&autogestivo_id=eq.${enc(cursoId)}&vista_previa=is.true&order=orden.asc`)
      return res.status(200).json({ ok: true, lecciones: (filas || []).map(protegerLigas) })
    }

    if (b.accion === 'lecciones') {
      const quien = leerPase(b.pase)
      if (quien?.t !== 'alumno') return res.status(200).json({ error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true })
      const acceso = await tieneAcceso(quien.id, cursoId)
      if (!acceso.ok) {
        const publicas = await sb(`autogestivo_lecciones?select=${CAMPOS_PUBLICOS}&autogestivo_id=eq.${enc(cursoId)}&order=orden.asc`)
        return res.status(200).json({ ok: false, motivo: acceso.motivo, lecciones: publicas || [] })
      }
      const filas = await sb(`autogestivo_lecciones?select=*&autogestivo_id=eq.${enc(cursoId)}&order=orden.asc,created_at.asc`)
      return res.status(200).json({ ok: true, lecciones: (filas || []).map(protegerLigas) })
    }
    return res.status(400).json({ error: 'Acción desconocida' })
  } catch (e) {
    console.error('campus', e.status, e.message)
    if (e.status === 401 || e.status === 403) return res.status(200).json({ sin_servidor: true })
    return res.status(500).json({ error: 'No pudimos cargar el contenido. Intenta de nuevo.' })
  }
}
