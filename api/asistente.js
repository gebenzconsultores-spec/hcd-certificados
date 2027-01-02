// Función serverless de Vercel: interpreta el mensaje con IA y devuelve
// { intencion, args } o { respuesta }. NO toca la base de datos: las acciones
// se ejecutan en el portal y siempre piden confirmación.
//
// Proveedor intercambiable (variables de entorno en Vercel):
//   ANTHROPIC_API_KEY   → Claude API directo         (ASISTENTE_MODELO, por defecto claude-haiku-4-5)
//   AI_GATEWAY_API_KEY  → Vercel AI Gateway           (ASISTENTE_MODELO, por defecto anthropic/claude-haiku-4.5)
// Sin ninguna llave responde { modo: 'prueba' } y el portal usa sus reglas.

import { sesionConfigurada, leerPase } from './_sesion.js'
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
  cursos_impartidos: {
    descripcion: 'Consultar qué cursos hemos dado/impartido (historial), cuántas veces y a cuántas personas, por curso, empresa o mes.',
    params: { curso: 'Filtrar por curso', empresa: 'Filtrar por empresa', anio: 'Año (entero, p. ej. 2026)', mes: 'Mes 0-11', agrupar: 'curso, empresa o mes' },
    roles: ['admin'],
  },
  crear_empresa: {
    descripcion: 'Dar de alta / crear el perfil de una empresa cliente con acceso a su portal.',
    params: { nombre: 'Nombre de la empresa', contacto: 'Nombre del contacto', correo: 'Correo del contacto', whatsapp: 'Teléfono a 10 dígitos', ciudad: 'Ciudad' },
    roles: ['admin'],
  },
  crear_examen: {
    descripcion: 'Crear/generar el examen de un curso del catálogo con preguntas de opción múltiple y verdadero/falso.',
    params: { curso: 'Nombre del curso', preguntas: 'Número de preguntas (entero, 10 por defecto)', enfoque: 'Temas o enfoque que pidió' },
    roles: ['admin'],
  },
  verificar: { descripcion: 'Cómo verificar una constancia (QR).', params: {}, roles: ['estudiante'] },
  crear_curso: {
    descripcion: 'Dar de alta un curso nuevo en el catálogo de cursos presenciales/en vivo (con examen opcional generado con IA).',
    params: { nombre: 'Nombre del curso', horas: 'Duración en horas (entero)', modalidad: 'presencial u online', familia: 'Familia o área (Sistemas de Gestión, Herramientas Automotrices, Lean Six Sigma, Estadística y Software)', examen_preguntas: 'Si pide examen: número de preguntas (entero); 0 si no', temario: 'Temas que mencionó' },
    roles: ['admin'],
  },
  crear_curso_campus: {
    descripcion: 'Crear con IA un curso en línea del Campus (autogestivo) con lecciones, presentaciones narradas, juegos y caso, a partir de un tema o de documentos adjuntos.',
    params: { tema: 'Tema o título del curso', horas: 'Horas de duración (entero)', nivel: 'Básico, Intermedio o Avanzado', instrucciones: 'Lo que pidió que incluya (enfoque, público, normas)', publico: 'A quién va dirigido' },
    roles: ['admin'],
  },
  alta_participante: {
    descripcion: 'Dar de alta a un alumno/participante individual o de una empresa, con acceso a su portal.',
    params: { nombre: 'Nombre completo', correo: 'Correo', whatsapp: 'Teléfono a 10 dígitos', empresa: 'Empresa a la que pertenece (vacío si es particular)', puesto: 'Puesto' },
    roles: ['admin'],
  },
  asignar_curso: {
    descripcion: 'Asignar un curso del catálogo a empleados de una empresa (les da acceso al examen). Puede ser a todos o a personas que nombre.',
    params: { curso: 'Nombre del curso', empresa: 'Empresa', personas: 'Nombres separados por coma (vacío = todos los empleados)', fecha: 'Fecha programada AAAA-MM-DD si la dice' },
    roles: ['admin'],
  },
  crear_cupon: {
    descripcion: 'Crear un cupón de descuento para el Campus.',
    params: { codigo: 'Código en mayúsculas', tipo: 'porcentaje o monto', valor: 'Número (porcentaje o pesos)', curso: 'Curso del Campus (vacío = todos)', usos: 'Usos máximos (entero, vacío = ilimitado)', vigencia: 'Fecha límite AAAA-MM-DD' },
    roles: ['admin'],
  },
  ir_a: {
    descripcion: 'Abrir una sección del panel: dashboard, cursos, precios, participantes, certificados, auditoria, proximos, confirmados, empresas, candidatos, vendedores, comisiones, evaluaciones, cotizaciones, ventas, renta, compras, seguimiento, recompensas, solicitudes, asistente, autogestivos (Campus), equipo.',
    params: { seccion: 'Una de las secciones listadas' },
    roles: ['admin'],
  },
}

const SISTEMA = rol => `Eres el Asistente HCD de Hablando con Datos (capacitación y constancias en México).
Hablas con un usuario con rol "${rol}". Responde SIEMPRE en español de México, breve y amable.
Si el mensaje corresponde a una de tus herramientas, llama exactamente UNA herramienta con los datos que el usuario dio (no inventes datos).
Si es una pregunta general sobre la plataforma, responde en texto en máximo 3 oraciones.
Nunca prometas precios: las cotizaciones las prepara un asesor.
${rol === 'admin' ? 'Con el administrador actúas como agente con control de la plataforma: crea cursos del catálogo (con examen), cursos en línea del Campus con IA, empresas, alumnos, asignaciones de cursos, cupones, exámenes; consulta historial; abre secciones del panel. Elige la herramienta que corresponda aunque lo pida con otras palabras; si pide un curso "con examen", usa crear_curso con examen_preguntas. El portal le muestra lo que vas a hacer y pide confirmación antes de guardar. Si pide algo que ninguna herramienta cubre, dile en una oración en qué sección del panel se hace.' : ''}`

function herramientasPara(rol) {
  return Object.entries(HERRAMIENTAS)
    .filter(([, h]) => !h.roles || h.roles.includes(rol))
    .map(([nombre, h]) => ({
      nombre,
      descripcion: h.descripcion,
      esquema: {
        type: 'object',
        properties: Object.fromEntries(Object.entries(h.params).map(([k, d]) => [k, { type: ['cantidad', 'mes', 'anio', 'preguntas', 'horas', 'examen_preguntas', 'usos'].includes(k) || (k === 'personas' && nombre !== 'asignar_curso') ? 'integer' : k === 'todas' ? 'boolean' : 'string', description: d }])),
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

  const cuerpo0 = typeof req.body === 'string' ? safeJSON(req.body) : (req.body || {})
  if (cuerpo0.accion === 'generar_examen') return generarExamen(req, res, cuerpo0)
  if (cuerpo0.accion === 'ruta' || cuerpo0.accion === 'vacante') return herramientaEmpresa(req, res, cuerpo0)

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon'
  if (excedeLimite(ip)) return res.status(429).json({ error: 'Demasiados mensajes, espera un minuto.' })

  const cuerpo = typeof req.body === 'string' ? safeJSON(req.body) : (req.body || {})
  const texto = String(cuerpo.texto || '').slice(0, 2000).trim()
  const rol = ['empresa', 'admin', 'estudiante'].includes(cuerpo.rol) ? cuerpo.rol : 'estudiante'
  const historial = Array.isArray(cuerpo.historial)
    ? cuerpo.historial.slice(-12).map(m => ({ de: m?.de === 'yo' ? 'yo' : 'bot', texto: String(m?.texto || '').slice(0, 600) })).filter(m => m.texto)
    : []
  if (!texto) return res.status(400).json({ error: 'Mensaje vacío' })

  // Límite de preguntas: el portal ya contó la pregunta; aquí solo se confirma antes de gastar en la IA.
  const permitido = await revisarLimite({ rol, sujeto: cuerpo.sujeto, auth: req.headers.authorization, pase: cuerpo.pase })
  if (!permitido) return res.status(200).json({ bloqueado: true })

  try {
    const resultado = process.env.ANTHROPIC_API_KEY ? await conClaude({ texto, rol, historial }) : await conGateway({ texto, rol, historial })
    if (resultado.intencion && !herramientasPara(rol).some(h => h.nombre === resultado.intencion)) return res.status(200).json({})
    return res.status(200).json(resultado)
  } catch (e) {
    console.error('asistente', e.message)
    return res.status(200).json({}) // el portal cae a sus reglas
  }
}

async function revisarLimite({ rol, sujeto, auth, pase }) {
  // Empresa y alumno: si el inicio de sesión del servidor está activo, el pase debe ser de esa misma cuenta
  if ((rol === 'empresa' || rol === 'estudiante') && sesionConfigurada()) {
    const quien = leerPase(pase)
    if (!quien || quien.id !== String(sujeto || '') || quien.t !== (rol === 'empresa' ? 'empresa' : 'alumno')) return false
  }
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anon) return true
  try {
    const r = await fetch(`${url}/rest/v1/rpc/asistente_estado`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: anon, authorization: /^Bearer /i.test(auth || '') ? auth : `Bearer ${anon}` },
      body: JSON.stringify({ p_rol: rol, p_sujeto: sujeto ? String(sujeto).slice(0, 80) : null }),
    })
    if (r.status === 404) return true // límites aún no activados en la base de datos
    if (!r.ok) return false
    const e = await r.json()
    return !!(e?.ilimitado || (Number(e?.usadas) <= Number(e?.limite) && Number(e?.usadas) > 0))
  } catch (_) { return false }
}

// ── Herramientas con IA del portal de empresa (cuentan contra su acceso al Asistente) ──
async function llamarClaudeJSON({ sistema, pedido, esquema, nombre, max = 4000 }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.CAMPUS_IA_MODELO || process.env.ASISTENTE_MODELO || 'claude-haiku-5-5', max_tokens: max, system: sistema,
      tools: [{ name: nombre, description: 'Entrega el resultado.', input_schema: esquema }], tool_choice: { type: 'tool', name: nombre },
      messages: [{ role: 'user', content: pedido }] }),
  })
  const d = await r.json()
  if (!r.ok) throw new Error(d?.error?.message || 'La IA no respondió')
  return (d.content || []).find(x => x.type === 'tool_use')?.input || null
}

const SISTEMA_HCD = 'Eres consultor senior de Hablando con Datos (HCD), consultoría mexicana en sistemas de gestión y calidad industrial (IATF 16949, ISO 9001, VDA 6.3, Core Tools, ISO 14001, ISO 45001, TISAX, ISO 50001). Respondes en español de México, claro y práctico, con ortografía impecable. No inventes requisitos normativos.'

async function herramientaEmpresa(req, res, b) {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(200).json({ modo: 'prueba' })
  const permitido = await revisarLimite({ rol: 'empresa', sujeto: b.sujeto, pase: b.pase })
  if (!permitido) return res.status(200).json({ bloqueado: true })
  try {
    if (b.accion === 'ruta') {
      const r = b.respuestas || {}
      const catalogo = (Array.isArray(b.catalogo) ? b.catalogo : []).slice(0, 120).map(c => `- ${String(c.nombre).slice(0, 90)}${c.origen === 'campus' ? ' (Campus en línea)' : ''}`).join('\n')
      const esquema = { type: 'object', properties: {
        resumen: { type: 'string', description: '2-3 oraciones: qué logra la ruta' },
        fases: { type: 'array', items: { type: 'object', properties: {
          nombre: { type: 'string' }, periodo: { type: 'string', description: 'Ej. Mes 1-2' }, objetivo: { type: 'string' },
          cursos: { type: 'array', items: { type: 'object', properties: {
            curso: { type: 'string', description: 'Usa el nombre EXACTO del catálogo si existe' }, origen: { type: 'string', enum: ['catalogo', 'campus', 'nuevo'] },
            para: { type: 'array', items: { type: 'string' }, description: 'Áreas o puestos' }, por_que: { type: 'string' }, horas: { type: 'integer' } },
            required: ['curso', 'origen', 'para', 'por_que'] } } }, required: ['nombre', 'periodo', 'objetivo', 'cursos'] } },
        indicadores: { type: 'array', items: { type: 'string' }, description: '3-4 indicadores para medir el avance' },
      }, required: ['resumen', 'fases', 'indicadores'] }
      const pedido = `Arma una ruta de capacitación por etapas para esta empresa:
- Giro: ${r.giro || 'no indicado'}
- Normas o clientes que la auditan: ${(r.normas || []).join(', ') || 'no indicado'}
- Objetivos: ${(r.objetivos || []).join(', ') || 'no indicado'}
- Áreas: ${(r.areas || []).join(', ') || 'no indicado'} · Personas: ${r.personas || 'no indicado'}
- Horizonte: ${r.horizonte || '6 meses'} · Modalidad preferida: ${r.modalidad || 'indistinta'}
- Notas del cliente: ${String(r.notas || '').slice(0, 800) || 'ninguna'}
Catálogo de HCD (prefiere estos cursos; marca origen "campus" si es del Campus en línea; si hace falta algo que no está, usa origen "nuevo"):
${catalogo || '(sin catálogo)'}
Entre 3 y 5 fases, de lo básico a lo avanzado, y no más de 12 cursos en total.`
      const out = await llamarClaudeJSON({ sistema: SISTEMA_HCD, pedido, esquema, nombre: 'ruta_capacitacion', max: 4000 })
      return res.status(200).json({ ruta: out })
    }
    const esquema = { type: 'object', properties: { titulo: { type: 'string' }, descripcion: { type: 'string', description: 'Responsabilidades y objetivo del puesto, 80-140 palabras' },
      requisitos: { type: 'string', description: 'Viñetas con "• ", escolaridad, experiencia, conocimientos y certificaciones' } }, required: ['titulo', 'descripcion', 'requisitos'] }
    const v = b.vacante || {}
    const out = await llamarClaudeJSON({ sistema: SISTEMA_HCD + ' Redactas vacantes atractivas y profesionales para industria en México; lenguaje incluyente y sin discriminar por edad, sexo o estado civil.', esquema, nombre: 'vacante', max: 1500,
      pedido: `Redacta la vacante. Puesto: ${String(v.titulo || '').slice(0, 120)}. Ubicación: ${String(v.ubicacion || '').slice(0, 120)}. Jornada: ${v.jornada || ''}. Empresa: ${String(v.empresa || '').slice(0, 120)}. Notas del reclutador: ${String(v.notas || '').slice(0, 800)}` })
    return res.status(200).json({ vacante: out })
  } catch (e) { return res.status(500).json({ error: e.message }) }
}

// Examen generado con IA para un curso del catálogo (solo administradores con sesión)
async function generarExamen(req, res, b) {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'Falta configurar ANTHROPIC_API_KEY en Vercel.' })
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const auth = String(req.headers.authorization || '')
  const ok = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey: anon } }).then(r => r.ok).catch(() => false)
  if (!ok) return res.status(401).json({ error: 'Tu sesión expiró. Vuelve a entrar al panel.' })
  const n = Math.min(30, Math.max(3, Number(b.preguntas) || 10))
  const esquema = { type: 'object', properties: { preguntas: { type: 'array', items: { type: 'object', properties: {
    pregunta: { type: 'string' }, tipo: { type: 'string', enum: ['opcion_multiple', 'verdadero_falso'] },
    opciones: { type: 'array', items: { type: 'string' }, description: '4 opciones para opción múltiple; vacío para verdadero/falso' },
    correcta: { type: 'integer', description: 'Índice desde 0 de la opción correcta. En verdadero/falso: 0 = Verdadero, 1 = Falso' },
  }, required: ['pregunta', 'tipo', 'correcta'] } } }, required: ['preguntas'] }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.CAMPUS_IA_MODELO || process.env.ASISTENTE_MODELO || 'claude-haiku-5-5', max_tokens: 6000,
        system: 'Eres instructor certificador de Hablando con Datos (calidad automotriz e industrial en México). Escribes exámenes claros, sin ambigüedad, con ortografía impecable en español de México. No inventes requisitos normativos.',
        tools: [{ name: 'examen', description: 'Entrega el examen.', input_schema: esquema }], tool_choice: { type: 'tool', name: 'examen' },
        messages: [{ role: 'user', content: `Crea un examen de ${n} preguntas para el curso "${String(b.curso || '').slice(0, 200)}". Mezcla unas 80% de opción múltiple (4 opciones, una correcta, distractores creíbles) y 20% de verdadero/falso. Varía la posición de la respuesta correcta.${b.enfoque ? `\nEnfoque pedido: ${String(b.enfoque).slice(0, 500)}` : ''}${b.temario ? `\nTemario del curso:\n${String(b.temario).slice(0, 6000)}` : ''}` }],
      }),
    })
    const d = await r.json()
    if (!r.ok) return res.status(502).json({ error: d?.error?.message || 'La IA no respondió.' })
    const uso = (d.content || []).find(x => x.type === 'tool_use')
    const preguntas = (uso?.input?.preguntas || []).filter(p => p.pregunta && (p.tipo === 'verdadero_falso' || (p.opciones || []).length >= 2)).slice(0, n)
      .map(p => ({ ...p, correcta: Math.max(0, Math.min(Number(p.correcta) || 0, p.tipo === 'verdadero_falso' ? 1 : (p.opciones.length - 1))) }))
    return res.status(200).json({ preguntas })
  } catch (e) { return res.status(500).json({ error: 'No se pudo generar el examen: ' + e.message }) }
}

function safeJSON(s) { try { return JSON.parse(s) } catch (_) { return {} } }
