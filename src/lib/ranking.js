// Ranking del Campus: puntos (10 por lección terminada + 100 por constancia) y cinta de cada alumno.
import { supabase } from './supabase'
import { cargarNiveles, calcularCinta } from './cintas'

const SIN_SQL = /does not exist|schema cache|Could not find the function/i

export async function ranking(periodo = 'mes', limite = 20) {
  const [{ data, error }, niveles] = await Promise.all([
    supabase.rpc('ranking_campus', { p_periodo: periodo, p_limite: limite }),
    cargarNiveles(),
  ])
  if (error) return { lista: [], sinSQL: SIN_SQL.test(error.message || '') }
  return {
    lista: (data || []).map(r => ({ ...r, cinta: calcularCinta(r.cursos || [], niveles).actual })),
  }
}

export async function miPosicion(participanteId, periodo = 'mes') {
  const { data, error } = await supabase.rpc('ranking_mi_posicion', { p_participante: participanteId, p_periodo: periodo })
  if (error) return null
  return Array.isArray(data) ? data[0] : data
}

export const NOMBRE_MES = (desplazamiento = 0) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + desplazamiento)
  return d.toLocaleDateString('es-MX', { month: 'long', timeZone: 'America/Mexico_City' })
}

export const iniciales = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase()
