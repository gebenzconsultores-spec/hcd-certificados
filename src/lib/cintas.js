// Niveles por cinta (estilo artes marciales) según los cursos aprobados.
// Un curso cuenta como aprobado cuando el alumno tiene su constancia.
import { supabase } from './supabase'

export const NIVELES_POR_DEFECTO = [
  { orden: 1, nombre: 'Cinta blanca', color: '#f4f1ea', min_cursos: 1, requisitos: [], descripcion: 'Tu primer curso aprobado.' },
  { orden: 2, nombre: 'Cinta amarilla', color: '#f2c230', min_cursos: 2, requisitos: [], descripcion: 'Dos cursos aprobados.' },
  { orden: 3, nombre: 'Cinta naranja', color: '#ee8a2e', min_cursos: 3, requisitos: [], descripcion: 'Tres cursos aprobados.' },
  { orden: 4, nombre: 'Cinta verde', color: '#2f9e5a', min_cursos: 5, requisitos: [], descripcion: 'Cinco cursos aprobados.' },
  { orden: 5, nombre: 'Cinta azul', color: '#2370cd', min_cursos: 7, requisitos: [], descripcion: 'Siete cursos aprobados.' },
  { orden: 6, nombre: 'Cinta café', color: '#7a4b2a', min_cursos: 9, requisitos: [], descripcion: 'Nueve cursos aprobados.' },
  { orden: 7, nombre: 'Cinta negra', color: '#1a1517', min_cursos: 0, requisitos: ['Core Tools', 'APQP', 'PPAP', 'AMEF', 'MSA', 'Plan de Control', 'SPC'], descripcion: 'Dominas las Core Tools: el curso completo y cada herramienta por separado.' },
]

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export async function cargarNiveles() {
  try {
    const { data, error } = await supabase.from('niveles_cinta').select('*').order('orden')
    if (!error && data && data.length) return data
  } catch (_) {}
  return NIVELES_POR_DEFECTO
}

// Devuelve el nivel actual, el siguiente y cuánto falta.
export function calcularCinta(nombresCursosAprobados, niveles) {
  const cursos = [...new Set((nombresCursosAprobados || []).filter(Boolean))]
  const nCursos = cursos.length
  const normCursos = cursos.map(norm)
  const cumpleReq = req => normCursos.some(c => c.includes(norm(req)))
  const cumple = nv => nCursos >= (nv.min_cursos || 0) && (nv.requisitos || []).every(cumpleReq) && ((nv.min_cursos || 0) > 0 || (nv.requisitos || []).length > 0)

  const ordenados = [...niveles].sort((a, b) => a.orden - b.orden)
  let actual = null
  for (const nv of ordenados) { if (cumple(nv)) actual = nv; else if (!(nv.requisitos || []).length) break }
  // La cinta negra (con requisitos) puede alcanzarse aunque falten intermedias: se toma la más alta cumplida
  for (const nv of ordenados) if (cumple(nv) && (!actual || nv.orden > actual.orden)) actual = nv

  const siguiente = ordenados.find(nv => !actual || nv.orden > actual.orden) || null
  let falta = null
  if (siguiente) {
    const faltanCursos = Math.max(0, (siguiente.min_cursos || 0) - nCursos)
    const faltanReq = (siguiente.requisitos || []).filter(r => !cumpleReq(r))
    const totalReq = (siguiente.requisitos || []).length
    const avance = totalReq
      ? (totalReq - faltanReq.length) / totalReq
      : Math.min(1, nCursos / Math.max(1, siguiente.min_cursos || 1))
    falta = { cursos: faltanCursos, requisitos: faltanReq, avance }
  }
  return { actual, siguiente, falta, nCursos, cursos }
}
