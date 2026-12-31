// Ruleta de premios del Campus: fichas por lección terminada a tiempo.
import { supabase } from './supabase'
import { servidor } from './sesion'

export const TIPO_PREMIO = {
  fisico: 'Artículo HCD', descuento: 'Descuento', membresia: 'Membresía', tarjeta: 'Tarjeta de regalo', experiencia: 'Experiencia', nada: 'Sin premio',
}

export async function resumenRuleta(participanteId) {
  const { data, error } = await supabase.rpc('ruleta_resumen', { p_participante: participanteId })
  if (error) return null // la ruleta aún no está activada en la base de datos
  return data
}

export async function premiosRuleta() {
  const { data } = await supabase.from('ruleta_premios').select('id, nombre, descripcion, tipo, color, orden').eq('activo', true).order('orden').order('created_at')
  return data || []
}

export async function girarRuleta(participanteId) {
  // Con pase: el servidor gira a nombre del alumno que inició sesión
  const s = await servidor('ruleta_girar')
  if (s.ok) return s.resultado
  if (!s.sin_servidor) throw new Error(s.error || 'No se pudo girar la ruleta.')
  const { data, error } = await supabase.rpc('ruleta_girar', { p_participante: participanteId })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return data
}

export function ligaRecomendacion(codigo, slug) {
  const base = `${window.location.origin}/campus${slug ? `/${slug}` : ''}`
  return codigo ? `${base}?ref=${encodeURIComponent(codigo)}` : base
}

// Días que le quedan al alumno para terminar el curso a tiempo (desde su pago)
export function diasRestantes(pagadoAt, diasPlazo = 30) {
  if (!pagadoAt) return null
  const limite = new Date(pagadoAt).getTime() + (Number(diasPlazo) || 30) * 86400000
  return Math.ceil((limite - Date.now()) / 86400000)
}
