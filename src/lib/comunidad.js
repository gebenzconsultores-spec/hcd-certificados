import { obtenerPase } from './sesion'

export async function comunidad(accion, datos = {}) {
  try {
    const r = await fetch('/api/comunidad', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...datos, accion, pase: obtenerPase() }) })
    if (r.status === 404 || r.status === 405) return { sin_servidor: true, error: 'La Comunidad estará disponible en cuanto se publique la nueva versión.' }
    return (await r.json().catch(() => null)) || { error: 'Sin respuesta del servidor' }
  } catch (_) { return { error: 'Sin conexión. Intenta de nuevo.' } }
}

export const hace = f => {
  const s = Math.max(1, Math.round((Date.now() - new Date(f).getTime()) / 1000))
  if (s < 60) return 'hace un momento'
  const m = Math.round(s / 60); if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`
  const d = Math.round(h / 24); if (d < 30) return `hace ${d} día${d === 1 ? '' : 's'}`
  return new Date(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}
