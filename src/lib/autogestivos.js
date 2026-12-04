// Cursos autogestivos: lecciones con video dentro de la plataforma.
import { supabase } from './supabase'

// Convierte una liga de YouTube, Vimeo o Google Drive en una liga para incrustar.
// Si es un archivo de video directo (mp4/webm/mov o subido a Supabase) devuelve { tipo: 'archivo' }.
export function fuenteVideo(url) {
  const u = String(url || '').trim()
  if (!u) return null
  let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/)
  if (m) return { tipo: 'iframe', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1` }
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/)
  if (m) return { tipo: 'iframe', src: `https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ''}` }
  m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/)
  if (m) return { tipo: 'iframe', src: `https://drive.google.com/file/d/${m[1]}/preview` }
  if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(u) || u.includes('/storage/v1/object/public/')) return { tipo: 'archivo', src: u }
  return { tipo: 'enlace', src: u }
}

export async function listarAutogestivos({ soloActivos = true } = {}) {
  let q = supabase.from('autogestivos').select('*, lecciones:autogestivo_lecciones(id, duracion_min)').order('orden').order('created_at')
  if (soloActivos) q = q.eq('activo', true)
  const { data, error } = await q
  if (error) {
    if (/does not exist|schema cache/i.test(error.message || '')) return { faltaTabla: true, lista: [] }
    throw error
  }
  return { lista: data || [] }
}

export async function progresoDe(participanteId) {
  const { data } = await supabase.from('autogestivo_progreso').select('autogestivo_id, leccion_id').eq('participante_id', participanteId)
  const mapa = {}
  for (const p of data || []) (mapa[p.autogestivo_id] = mapa[p.autogestivo_id] || new Set()).add(p.leccion_id)
  return mapa
}

export async function marcarLeccion(participanteId, autogestivoId, leccionId, completada, respuesta) {
  if (completada) {
    const fila = { participante_id: participanteId, autogestivo_id: autogestivoId, leccion_id: leccionId }
    if (respuesta !== undefined) fila.respuesta = respuesta
    const { error } = await supabase.from('autogestivo_progreso').upsert(fila,
      { onConflict: 'participante_id,leccion_id', ignoreDuplicates: respuesta === undefined })
    if (error) throw error
  } else {
    const { error } = await supabase.from('autogestivo_progreso').delete().eq('participante_id', participanteId).eq('leccion_id', leccionId)
    if (error) throw error
  }
}

export function duracionTexto(min) {
  const m = Number(min) || 0
  if (!m) return ''
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

// ¿Terminó todas las lecciones de un autogestivo? (para habilitar su examen final)
export async function terminoAutogestivo(participanteId, autogestivoId) {
  const [{ data: lecs }, { data: prog }] = await Promise.all([
    supabase.from('autogestivo_lecciones').select('id, tipo').eq('autogestivo_id', autogestivoId),
    supabase.from('autogestivo_progreso').select('leccion_id').eq('participante_id', participanteId).eq('autogestivo_id', autogestivoId),
  ])
  const hechas = new Set((prog || []).map(p => p.leccion_id))
  const requeridas = (lecs || []).filter(l => l.tipo !== 'examen')
  return requeridas.length > 0 && requeridas.every(l => hechas.has(l.id))
}
