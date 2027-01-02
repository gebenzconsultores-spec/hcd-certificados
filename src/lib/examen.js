// Exámenes calificados en el servidor (api/examen.js). Si la función aún no existe, devuelve { sin_servidor: true }.
import { obtenerPase } from './sesion'

export async function examenServidor(accion, datos = {}) {
  try {
    const r = await fetch('/api/examen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...datos, accion, pase: obtenerPase() }) })
    if (r.status === 404 || r.status === 405) return { sin_servidor: true }
    return (await r.json().catch(() => null)) || { sin_servidor: true }
  } catch (_) { return { sin_servidor: true } }
}

// Agrega la respuesta correcta a cada pregunta (solo después de contestar)
export const conClaves = (preguntas, claves = {}) => preguntas.map(q => (q.id in claves ? { ...q, respuesta_correcta: claves[q.id] } : q))
