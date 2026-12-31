// Conexión opcional con la IA (función serverless /api/asistente).
// Si el servidor responde { modo: 'prueba' } o no responde, el asistente usa sus reglas.
// La llave de la IA vive solo en Vercel; el navegador nunca la ve.
import { supabase } from '../lib/supabase'
import { sujetoDe } from './cuota.js'
import { obtenerPase } from '../lib/sesion'

let disponible = null // null = no sabemos aún, true/false después de la primera llamada
const oyentes = new Set()

export function iaDisponible() { return disponible }
export function alCambiarIA(fn) { oyentes.add(fn); return () => oyentes.delete(fn) }
function marcar(v) { if (disponible !== v) { disponible = v; oyentes.forEach(fn => fn(v)) } }

export async function interpretarConIA({ texto, rol, historial, ctx }) {
  if (disponible === false) return null
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 15000)
  try {
    // La sesión del admin y el id de empresa/alumno permiten al servidor revisar el límite de preguntas
    let token = ''
    if (rol === 'admin') { try { token = (await supabase.auth.getSession()).data.session?.access_token || '' } catch (_) {} }
    const r = await fetch('/api/asistente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        texto: String(texto).slice(0, 2000),
        rol,
        sujeto: sujetoDe(rol, ctx),
        pase: obtenerPase(),
        historial: (historial || []).slice(-12).map(m => ({ de: m.de, texto: String(m.texto || '').slice(0, 600) })),
      }),
      signal: ctrl.signal,
    })
    if (!r.ok) { if (r.status === 404) marcar(false); return null }
    const tipo = r.headers.get('content-type') || ''
    if (!tipo.includes('application/json')) { marcar(false); return null }
    const datos = await r.json()
    if (datos.modo === 'prueba') { marcar(false); return null }
    if (datos.bloqueado) return null
    marcar(true)
    return datos
  } catch (_) {
    return null
  } finally {
    clearTimeout(t)
  }
}
