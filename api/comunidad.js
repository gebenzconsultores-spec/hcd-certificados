// Comunidad de alumnos: preguntas, respuestas y votos. Solo alumnos con sesión (pase); todo se guarda con la llave secreta.
import { sesionConfigurada, leerPase, sb, enc } from './_sesion.js'

const UUID = /^[0-9a-f-]{36}$/i
const limpiar = (s, max) => String(s || '').replace(/\u0000/g, '').trim().slice(0, max)
const corto = n => { const p = String(n || 'Alumno').trim().split(/\s+/); return `${p[0]}${p[1] ? ` ${p[1][0]}.` : ''}` }
const ETIQUETAS = ['Core Tools', 'AMEF', 'APQP', 'PPAP', 'MSA', 'SPC', 'IATF 16949', 'ISO 9001', 'VDA 6.3', 'Lean Six Sigma', '8D', 'Estadística', 'Excel y datos', 'Carrera y empleo', 'Campus', 'Otro']

// Frenos simples contra spam: máximo 6 temas y 40 respuestas por hora por alumno
async function demasiados(tabla, autor) {
  const desde = new Date(Date.now() - 3600e3).toISOString()
  const r = await sb(`${tabla}?select=id&autor_id=eq.${enc(autor)}&created_at=gte.${enc(desde)}`)
  return (r || []).length >= (tabla === 'com_temas' ? 6 : 40)
}

async function autores(ids) {
  const unicos = [...new Set(ids.filter(Boolean))]
  if (!unicos.length) return {}
  const filas = await sb(`participantes?select=id,nombre,foto_url&id=in.(${unicos.map(enc).join(',')})`)
  return Object.fromEntries((filas || []).map(p => [p.id, { nombre: corto(p.nombre), foto_url: p.foto_url || null }]))
}

const acciones = {
  async listar(b, yo) {
    const filtro = ['recientes', 'sin_responder', 'populares', 'mios', 'resueltos'].includes(b.filtro) ? b.filtro : 'recientes'
    let q = 'com_temas?select=id,autor_id,titulo,cuerpo,etiqueta,resuelto,fijado,votos,respuestas,ultima_actividad,created_at&oculto=is.false&limit=40'
    if (filtro === 'sin_responder') q += '&respuestas=eq.0'
    if (filtro === 'mios') q += `&autor_id=eq.${enc(yo)}`
    if (filtro === 'resueltos') q += '&resuelto=is.true'
    if (b.etiqueta && ETIQUETAS.includes(b.etiqueta)) q += `&etiqueta=eq.${enc(b.etiqueta)}`
    const busca = limpiar(b.busca, 60).replace(/[%*,()]/g, ' ')
    if (busca) q += `&or=(titulo.ilike.*${enc(busca)}*,cuerpo.ilike.*${enc(busca)}*)`
    q += filtro === 'populares' ? '&order=fijado.desc,votos.desc,respuestas.desc' : '&order=fijado.desc,ultima_actividad.desc'
    const temas = (await sb(q)) || []
    const gente = await autores(temas.map(t => t.autor_id))
    const mis = temas.length ? await sb(`com_votos?select=objeto_id&tipo=eq.tema&participante_id=eq.${enc(yo)}&objeto_id=in.(${temas.map(t => enc(t.id)).join(',')})`) : []
    const votados = new Set((mis || []).map(v => v.objeto_id))
    return { ok: true, etiquetas: ETIQUETAS, temas: temas.map(t => ({ ...t, cuerpo: t.cuerpo.slice(0, 220), autor: gente[t.autor_id] || { nombre: 'Alumno' }, mio: t.autor_id === yo, vote: votados.has(t.id), autor_id: undefined })) }
  },

  async tema(b, yo) {
    if (!UUID.test(String(b.id || ''))) return { error: 'Tema inválido' }
    const [t] = await sb(`com_temas?select=*&id=eq.${enc(b.id)}&oculto=is.false&limit=1`)
    if (!t) return { error: 'Este tema ya no está disponible.' }
    const resps = (await sb(`com_respuestas?select=id,autor_id,autor_hcd,cuerpo,votos,created_at&tema_id=eq.${enc(b.id)}&oculto=is.false&order=created_at.asc&limit=200`)) || []
    const gente = await autores([t.autor_id, ...resps.map(r => r.autor_id)])
    const mis = await sb(`com_votos?select=tipo,objeto_id&participante_id=eq.${enc(yo)}&objeto_id=in.(${[t.id, ...resps.map(r => r.id)].map(enc).join(',')})`)
    const votados = new Set((mis || []).map(v => `${v.tipo}:${v.objeto_id}`))
    return {
      ok: true,
      tema: { ...t, autor: gente[t.autor_id] || { nombre: 'Alumno' }, mio: t.autor_id === yo, vote: votados.has(`tema:${t.id}`), autor_id: undefined },
      respuestas: resps.map(r => ({ ...r, hcd: !!r.autor_hcd, autor: r.autor_hcd ? { nombre: r.autor_hcd } : (gente[r.autor_id] || { nombre: 'Alumno' }), mio: r.autor_id === yo, vote: votados.has(`respuesta:${r.id}`), autor_id: undefined })),
    }
  },

  async publicar(b, yo) {
    const titulo = limpiar(b.titulo, 160), cuerpo = limpiar(b.cuerpo, 4000)
    if (titulo.length < 5) return { error: 'Escribe una pregunta un poco más clara (mínimo 5 letras).' }
    if (cuerpo.length < 5) return { error: 'Cuéntanos un poco más de tu duda.' }
    if (await demasiados('com_temas', yo)) return { error: 'Publicaste muchas preguntas seguidas. Espera un rato.' }
    const [t] = await sb('com_temas', { metodo: 'POST', preferir: 'return=representation', cuerpo: { autor_id: yo, titulo, cuerpo, etiqueta: ETIQUETAS.includes(b.etiqueta) ? b.etiqueta : 'Otro' } })
    try { await sb('notificaciones', { metodo: 'POST', cuerpo: { tipo: 'comunidad', titulo: 'Nueva pregunta en la Comunidad', mensaje: titulo, link: '/admin/comunidad' } }) } catch (_) {}
    return { ok: true, id: t.id }
  },

  async responder(b, yo) {
    if (!UUID.test(String(b.tema_id || ''))) return { error: 'Tema inválido' }
    const cuerpo = limpiar(b.cuerpo, 4000)
    if (cuerpo.length < 2) return { error: 'Escribe tu respuesta.' }
    if (await demasiados('com_respuestas', yo)) return { error: 'Espera un momento antes de responder otra vez.' }
    const [t] = await sb(`com_temas?select=id&id=eq.${enc(b.tema_id)}&oculto=is.false&limit=1`)
    if (!t) return { error: 'Este tema ya no está disponible.' }
    await sb('com_respuestas', { metodo: 'POST', cuerpo: { tema_id: t.id, autor_id: yo, cuerpo } })
    return { ok: true }
  },

  async votar(b, yo) {
    const tipo = b.tipo === 'respuesta' ? 'respuesta' : 'tema'
    if (!UUID.test(String(b.id || ''))) return { error: 'Inválido' }
    const tabla = tipo === 'tema' ? 'com_temas' : 'com_respuestas'
    const [obj] = await sb(`${tabla}?select=autor_id&id=eq.${enc(b.id)}&limit=1`)
    if (!obj) return { error: 'No encontrado' }
    if (obj.autor_id === yo) return { error: 'No puedes votar por lo tuyo.' }
    const ya = await sb(`com_votos?select=objeto_id&tipo=eq.${tipo}&objeto_id=eq.${enc(b.id)}&participante_id=eq.${enc(yo)}`)
    if (ya?.length) await sb(`com_votos?tipo=eq.${tipo}&objeto_id=eq.${enc(b.id)}&participante_id=eq.${enc(yo)}`, { metodo: 'DELETE' })
    else await sb('com_votos', { metodo: 'POST', cuerpo: { tipo, objeto_id: b.id, participante_id: yo } })
    return { ok: true, votado: !ya?.length }
  },

  async resolver(b, yo) {
    if (!UUID.test(String(b.tema_id || '')) || !UUID.test(String(b.respuesta_id || ''))) return { error: 'Inválido' }
    const [t] = await sb(`com_temas?select=autor_id&id=eq.${enc(b.tema_id)}&limit=1`)
    if (!t || t.autor_id !== yo) return { error: 'Solo quien preguntó puede elegir la mejor respuesta.' }
    const [r] = await sb(`com_respuestas?select=id,autor_id&id=eq.${enc(b.respuesta_id)}&tema_id=eq.${enc(b.tema_id)}&limit=1`)
    if (!r) return { error: 'Respuesta no encontrada' }
    await sb(`com_temas?id=eq.${enc(b.tema_id)}`, { metodo: 'PATCH', cuerpo: { resuelto: true, mejor_respuesta_id: r.id } })
    return { ok: true }
  },

  async borrar(b, yo) {
    const tabla = b.tipo === 'respuesta' ? 'com_respuestas' : 'com_temas'
    if (!UUID.test(String(b.id || ''))) return { error: 'Inválido' }
    await sb(`${tabla}?id=eq.${enc(b.id)}&autor_id=eq.${enc(yo)}`, { metodo: 'PATCH', cuerpo: { oculto: true } })
    return { ok: true }
  },
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Método no permitido' }) }
  if (!sesionConfigurada()) return res.status(200).json({ sin_servidor: true })
  let b = req.body
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch (_) { b = {} } }
  b = b || {}
  const f = acciones[String(b.accion || '')]
  if (!f) return res.status(400).json({ error: 'Acción desconocida' })
  const quien = leerPase(b.pase)
  if (quien?.t !== 'alumno') return res.status(200).json({ error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true })
  try {
    return res.status(200).json(await f(b, quien.id))
  } catch (e) {
    console.error('comunidad', b.accion, e.status, e.message)
    if (/does not exist|schema cache/i.test(e.message || '')) return res.status(200).json({ sin_sql: true, error: 'La Comunidad se activa en cuanto se corra sql_fase11_admin_marketing_comunidad.sql.' })
    if (e.status === 401 || e.status === 403) return res.status(200).json({ sin_servidor: true })
    return res.status(500).json({ error: 'No pudimos completar la acción. Intenta de nuevo.' })
  }
}
