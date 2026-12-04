// Función serverless de Vercel: interpreta el mensaje con IA y devuelve
// { intencion, args } o { respuesta }. NO toca la base de datos: las acciones
// se ejecutan en el portal y siempre piden confirmación.
//
// Proveedor intercambiable (variables de entorno en Vercel):
//   ANTHROPIC_API_KEY   → Claude API directo         (ASISTENTE_MODELO, por defecto claude-haiku-4-5)
//   AI_GATEWAY_API_KEY  → Vercel AI Gateway           (ASISTENTE_MODELO, por defecto anthropic/claude-haiku-4.5)
// Sin ninguna llave responde { modo: 'prueba' } y el portal usa sus reglas.

const HERRAMIENTAS = {
  ayuda: { descripcion: 'Saludo, dudas sobre lo que puede hacer el asistente.', params: {} },
  cotizacion: {
    descripcion: 'Quiere cotizar o pedir precio de un curso/capacitación. Extrae lo que mencione.',
    params: {
      curso: 'Nombre del curso', personas: 'Número de personas (entero)', modalidad: 'presencial, online o hibrido',
      fechas: 'Fechas deseadas en texto libre', empresa: 'Empresa (solo admin)', contacto: 'Nombre de contacto',
      correo: 'Correo', whatsapp: 'Teléfono a 10 dígitos',
    },
  },
  importar: { descripcion: 'Quiere subir/cargar una lista de empleados o participantes.', params: {}, roles: ['empresa', 'admin'] },
  constancias: {
    descripcion: 'Busca o descarga constancias/certificados.',
    params: { nombre: 'Nombre de la persona (vacío si son las propias)', curso: 'Curso', mes: 'Mes 0-11 si lo menciona', todas: 'true si pide todas o un ZIP' },
  },
  pendientes: { descripcion: 'Exámenes pendientes o quién no ha presentado.', params: { curso: 'Curso, si lo menciona' } },
  buscar_persona: { descripcion: 'Busca a un empleado/participante o su ID de acceso.', params: { nombre: 'Nombre' }, roles: ['empresa', 'admin'] },
  contar_empleados: { descripcion: 'Cuántos empleados tiene registrados.', params: {}, roles: ['empresa'] },
  otorgar_tokens: { descripcion: 'Dar/otorgar tokens a un participante.', params: { cantidad: 'Entero', nombre: 'Nombre del participante', concepto: 'Motivo' }, roles: ['admin'] },
  resumen: { descripcion: 'Resumen o estadísticas del día.', params: {}, roles: ['admin'] },
  ir_solicitudes: { descripcion: 'Ver solicitudes del asistente.', params: {}, roles: ['admin'] },
  tokens: { descripcion: 'Su saldo de tokens o recompensas.', params: {}, roles: ['estudiante'] },
  verificar: { descripcion: 'Cómo verificar una constancia (QR).', params: {}, roles: ['estudiante'] },
}

const SISTEMA = rol => `Eres el Asistente HCD de Hablando con Datos (capacitación y constancias en México).
Hablas con un usuario con rol "${rol}". Responde SIEMPRE en español de México, breve y amable.
Si el mensaje corresponde a una de tus herramientas, llama exactamente UNA herramienta con los datos que el usuario dio (no inventes datos).
Si es una pregunta general sobre la plataforma, responde en texto en máximo 3 oraciones.
Nunca prometas precios: las cotizaciones las prepara un asesor.`

function herramientasPara(rol) {
  return Object.entries(HERRAMIENTAS)
    .filter(([, h]) => !h.roles || h.roles.includes(rol))
    .map(([nombre, h]) => ({
      nombre,
      descripcion: h.descripcion,
      esquema: {
        type: 'object',
        properties: Object.fromEntries(Object.entries(h.params).map(([k, d]) => [k, { type: ['personas', 'cantidad', 'mes'].includes(k) ? 'integer' : k === 'todas' ? 'boolean' : 'string', description: d }])),
      },
    }))
}

// Límite sencillo por IP (por instancia): 30 mensajes por minuto
const visitas = new Map()
function excedeLimite(ip) {
  const ahora = Date.now()
  const lista = (visitas.get(ip) || []).filter(t => ahora - t < 60000)
  lista.push(ahora)
  visitas.set(ip, lista)
  if (visitas.size > 5000) visitas.clear()
  return lista.length > 30
}

async function conClaude({ texto, rol, historial }) {
  const herramientas = herramientasPara(rol)
  const mensajes = [...historial.map(m => ({ role: m.de === 'yo' ? 'user' : 'assistant', content: m.texto })), { role: 'user', content: texto }]
  // La API exige que el primer mensaje sea del usuario y que alternen
  while (mensajes.length && mensajes[0].role !== 'user') mensajes.shift()
  const limpios = []
  for (const m of mensajes) {
    if (!m.content) continue
    if (limpios.length && limpios[limpios.length - 1].role === m.role) limpios[limpios.length - 1].content += '\n' + m.content
    else limpios.push({ ...m })
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.ASISTENTE_MODELO || 'claude-haiku-4-5',
      max_tokens: 400,
      system: SISTEMA(rol),
      tools: herramientas.map(h => ({ name: h.nombre, description: h.descripcion, input_schema: h.esquema })),
      messages: limpios,
    }),
  })
  if (!r.ok) throw new Error('IA ' + r.status)
  const d = await r.json()
  const uso = (d.content || []).find(c => c.type === 'tool_use')
  if (uso) return { intencion: uso.name, args: uso.input || {} }
  const textoResp = (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim()
  return textoResp ? { respuesta: textoResp } : {}
}

async function conGateway({ texto, rol, historial }) {
  const herramientas = herramientasPara(rol)
  const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AI_GATEWAY_API_KEY}` },
    body: JSON.stringify({
      model: process.env.ASISTENTE_MODELO || 'anthropic/claude-haiku-4.5',
      max_tokens: 400,
      messages: [
        { role: 'system', content: SISTEMA(rol) },
        ...historial.map(m => ({ role: m.de === 'yo' ? 'user' : 'assistant', content: m.texto })),
        { role: 'user', content: texto },
      ],
      tools: herramientas.map(h => ({ type: 'function', function: { name: h.nombre, description: h.descripcion, parameters: h.esquema } })),
    }),
  })
  if (!r.ok) throw new Error('IA ' + r.status)
  const d = await r.json()
  const msg = d.choices?.[0]?.message || {}
  const llamada = msg.tool_calls?.[0]?.function
  if (llamada) {
    let args = {}
    try { args = JSON.parse(llamada.arguments || '{}') } catch (_) {}
    return { intencion: llamada.name, args }
  }
  return msg.content ? { respuesta: String(msg.content).trim() } : {}
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Método no permitido' }) }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.AI_GATEWAY_API_KEY) return res.status(200).json({ modo: 'prueba' })

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon'
  if (excedeLimite(ip)) return res.status(429).json({ error: 'Demasiados mensajes, espera un minuto.' })

  const cuerpo = typeof req.body === 'string' ? safeJSON(req.body) : (req.body || {})
  const texto = String(cuerpo.texto || '').slice(0, 2000).trim()
  const rol = ['empresa', 'admin', 'estudiante'].includes(cuerpo.rol) ? cuerpo.rol : 'estudiante'
  const historial = Array.isArray(cuerpo.historial)
    ? cuerpo.historial.slice(-12).map(m => ({ de: m?.de === 'yo' ? 'yo' : 'bot', texto: String(m?.texto || '').slice(0, 600) })).filter(m => m.texto)
    : []
  if (!texto) return res.status(400).json({ error: 'Mensaje vacío' })

  try {
    const resultado = process.env.ANTHROPIC_API_KEY ? await conClaude({ texto, rol, historial }) : await conGateway({ texto, rol, historial })
    if (resultado.intencion && !herramientasPara(rol).some(h => h.nombre === resultado.intencion)) return res.status(200).json({})
    return res.status(200).json(resultado)
  } catch (e) {
    console.error('asistente', e.message)
    return res.status(200).json({}) // el portal cae a sus reglas
  }
}

function safeJSON(s) { try { return JSON.parse(s) } catch (_) { return {} } }
