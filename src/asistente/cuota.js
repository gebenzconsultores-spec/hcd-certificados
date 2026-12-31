// Límite de preguntas del Asistente HCD (lo decide la base de datos, ver sql_asistente_limites.sql):
// administrador principal ilimitado · otros admins 10 · empresas 3 de prueba · alumnos con membresía ilimitado, sin membresía 3.
import { supabase } from '../lib/supabase'
import { servidor } from '../lib/sesion'

export function sujetoDe(rol, ctx) {
  if (rol === 'empresa') return ctx?.empresa?.id ? String(ctx.empresa.id) : null
  if (rol === 'estudiante') return ctx?.estudiante?.id ? String(ctx.estudiante.id) : null
  return null // admin: lo identifica su sesión
}

const SIN_SQL = /does not exist|schema cache|Could not find the function/i

// null = los límites aún no están activados en la base de datos (no se bloquea)
export async function estadoCuota(rol, ctx) {
  const { data, error } = await supabase.rpc('asistente_estado', { p_rol: rol, p_sujeto: sujetoDe(rol, ctx) })
  if (error) return SIN_SQL.test(error.message || '') ? null : { permitido: true, error: true }
  return data
}

export async function consumirPregunta(rol, ctx) {
  // Empresa y alumno: se cuenta en el servidor con su pase (nadie puede gastar preguntas a nombre de otro)
  if (rol === 'empresa' || rol === 'estudiante') {
    const r = await servidor('asistente_consumir')
    if (r.ok) return r.cuota
    if (r.sesion_vencida) return { permitido: false, sesion_vencida: true, mensaje: 'Tu sesión venció. Sal y vuelve a entrar.' }
    if (!r.sin_servidor) return { permitido: true, error: true }
  }
  const { data, error } = await supabase.rpc('asistente_consumir', { p_rol: rol, p_sujeto: sujetoDe(rol, ctx) })
  if (error) return SIN_SQL.test(error.message || '') ? null : { permitido: true, error: true }
  return data
}
