// Diseñador de cursos con IA (Claude Haiku) para el Campus.
// Solo lo puede usar el equipo HCD: exige la sesión de Supabase del panel admin.
//
// Variables de entorno en Vercel:
//   ANTHROPIC_API_KEY    (obligatoria) llave de console.anthropic.com
//   CAMPUS_IA_MODELO     (opcional)    por defecto claude-haiku-5-5
//
// Acciones (POST JSON { accion, ... }):
//   investigar → notas de búsqueda web sobre el tema (opcional)
//   plan       → estructura del curso: módulos, lecciones, ficha pública
//   leccion    → diapositivas narradas + juego de reforzamiento de una lección
//   caso       → caso final con opciones de decisión y resolución

export const config = { maxDuration: 60 }

const MODELO = () => process.env.CAMPUS_IA_MODELO || 'claude-haiku-5-5'
const MAX_DOC = 120000 // caracteres del documento que se envían a la IA

const JUEGOS = ['quiz', 'vf', 'crucigrama', 'sopa', 'memorama', 'ordenar']
const PLANTILLAS = ['portada', 'concepto', 'puntos', 'pasos', 'comparar', 'dato', 'ejemplo', 'cierre']

const SISTEMA = `Eres diseñador instruccional senior de Hablando con Datos (HCD), consultora mexicana de calidad automotriz e industrial (IATF 16949, Core Tools, AMEF, MSA, SPC, TISAX, etc.).
Diseñas cursos en línea autogestivos para adultos que trabajan en planta: lenguaje claro, español de México, ejemplos de manufactura reales, frases cortas.
Usa SOLO la información del material del consultor y, si se incluyen, las notas de investigación web. No inventes cifras, normas ni requisitos; si algo no está en el material, sé general.
Si el material trae datos de Excel (secciones "### Datos de Excel"), úsalos para ejemplos con números reales, actividades de análisis y el caso final; menciona que el alumno puede descargar el formato.
Cuida siempre la ortografía y los acentos del español.
Las diapositivas son microvideos: poco texto en pantalla (máximo ~25 palabras por diapositiva) y la explicación va en la narración (2 a 4 oraciones naturales, como si hablara un instructor).`

// ─────────────────────────── esquemas de salida ───────────────────────────
const S = {
  plan: {
    type: 'object',
    properties: {
      titulo: { type: 'string' }, subtitulo: { type: 'string', description: 'Una línea atractiva' },
      descripcion: { type: 'string', description: '2 a 3 oraciones' },
      que_aprenderas: { type: 'array', items: { type: 'string' }, description: '4 a 6 resultados de aprendizaje' },
      dirigido_a: { type: 'string' }, requisitos: { type: 'string' },
      modulos: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            nombre: { type: 'string', description: 'Ej. "Módulo 1 · Fundamentos"' },
            lecciones: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  titulo: { type: 'string' }, objetivo: { type: 'string' },
                  conceptos: { type: 'array', items: { type: 'string' }, description: '2 a 5 conceptos clave que explica' },
                  minutos: { type: 'integer' },
                  juego: { type: 'string', enum: JUEGOS, description: 'Juego de reforzamiento que mejor encaja' },
                },
                required: ['titulo', 'objetivo', 'conceptos', 'minutos', 'juego'],
              },
            },
          },
          required: ['nombre', 'lecciones'],
        },
      },
      caso_idea: { type: 'string', description: 'Situación realista de planta para el caso final' },
    },
    required: ['titulo', 'subtitulo', 'descripcion', 'que_aprenderas', 'dirigido_a', 'requisitos', 'modulos', 'caso_idea'],
  },
  leccion: {
    type: 'object',
    properties: {
      diapositivas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            plantilla: { type: 'string', enum: PLANTILLAS, description: 'portada=abre la lección; concepto=una idea con definición; puntos=3-5 viñetas; pasos=proceso numerado; comparar=dos columnas (usa puntos con formato "Izquierda :: Derecha"); dato=cifra o frase clave grande; ejemplo=caso de planta; cierre=resumen' },
            titulo: { type: 'string' }, texto: { type: 'string', description: 'Texto breve en pantalla' },
            puntos: { type: 'array', items: { type: 'string' } },
            dato: { type: 'string', description: 'Solo para plantilla dato: la cifra o frase grande' },
            narracion: { type: 'string', description: 'Lo que dice el instructor en voz alta' },
          },
          required: ['plantilla', 'titulo', 'narracion'],
        },
      },
      juego: {
        type: 'object',
        description: 'Llena SOLO el arreglo del tipo pedido',
        properties: {
          tipo: { type: 'string', enum: JUEGOS },
          preguntas: { type: 'array', items: { type: 'object', properties: { pregunta: { type: 'string' }, opciones: { type: 'array', items: { type: 'string' } }, correcta: { type: 'integer', description: 'índice desde 0' }, explicacion: { type: 'string' } }, required: ['pregunta', 'opciones', 'correcta'] } },
          afirmaciones: { type: 'array', items: { type: 'object', properties: { texto: { type: 'string' }, verdadero: { type: 'boolean' }, explicacion: { type: 'string' } }, required: ['texto', 'verdadero'] } },
          palabras: { type: 'array', items: { type: 'object', properties: { palabra: { type: 'string', description: 'UNA sola palabra, sin espacios, 3 a 12 letras' }, pista: { type: 'string' } }, required: ['palabra', 'pista'] } },
          pares: { type: 'array', items: { type: 'object', properties: { concepto: { type: 'string' }, definicion: { type: 'string', description: 'máximo 12 palabras' } }, required: ['concepto', 'definicion'] } },
          pasos: { type: 'array', items: { type: 'string' }, description: 'En el orden correcto' },
        },
        required: ['tipo'],
      },
    },
    required: ['diapositivas', 'juego'],
  },
  caso: {
    type: 'object',
    properties: {
      titulo: { type: 'string' },
      planteamiento: { type: 'string', description: 'Situación de 120 a 200 palabras con datos concretos' },
      pregunta: { type: 'string', description: 'La decisión que debe tomar el alumno' },
      opciones: { type: 'array', items: { type: 'object', properties: { texto: { type: 'string' }, correcta: { type: 'boolean' }, retro: { type: 'string', description: 'Por qué sí o por qué no' } }, required: ['texto', 'correcta', 'retro'] }, description: '3 o 4 opciones, solo una correcta' },
      resolucion: { type: 'string', description: 'Resolución completa del caso, paso a paso' },
    },
    required: ['titulo', 'planteamiento', 'pregunta', 'opciones', 'resolucion'],
  },
}

// ─────────────────────────── utilidades ───────────────────────────
async function verificarAdmin(req) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!token || !url || !anon) return false
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anon } })
    return r.ok
  } catch (_) { return false }
}

function bloqueDocumento(texto) {
  const doc = String(texto || '').slice(0, MAX_DOC)
  // El documento va en caché: las llamadas de cada lección lo reutilizan y cuestan mucho menos.
  return { type: 'text', text: `<material_del_consultor>\n${doc}\n</material_del_consultor>`, cache_control: { type: 'ephemeral' } }
}

async function claude({ contenido, esquema, nombre, maxTokens = 8000, herramientasExtra }) {
  const cuerpo = {
    model: MODELO(),
    max_tokens: maxTokens,
    system: SISTEMA,
    messages: [{ role: 'user', content: contenido }],
  }
  if (esquema) {
    cuerpo.tools = [{ name: nombre, description: 'Entrega el resultado con esta estructura exacta.', input_schema: esquema }]
    cuerpo.tool_choice = { type: 'tool', name: nombre }
  } else if (herramientasExtra) {
    cuerpo.tools = herramientasExtra
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(cuerpo),
  })
  const datos = await r.json().catch(() => ({}))
  if (!r.ok) {
    const msg = datos?.error?.message || `Error ${r.status}`
    const e = new Error(msg); e.status = r.status; throw e
  }
  if (esquema) {
    const uso = (datos.content || []).find(b => b.type === 'tool_use')
    if (!uso) throw new Error('La IA no devolvió el formato esperado. Intenta de nuevo.')
    return uso.input
  }
  return (datos.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim()
}

const limpiar = s => String(s || '').trim()

// Límite de cursos creados con IA por mes (Admin → Configuración → Asistente HCD). Cuenta todos los administradores.
async function cursosIADisponibles(req) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const auth = String(req.headers.authorization || '')
  const h = { apikey: anon, authorization: auth }
  try {
    const c = await fetch(`${url}/rest/v1/asistente_config?select=limite_cursos_ia_mes&id=eq.1`, { headers: h })
    if (!c.ok) return { ok: true } // límites aún no activados
    const limite = Number((await c.json())?.[0]?.limite_cursos_ia_mes ?? 10)
    const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' }))
    const inicio = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01T00:00:00-06:00`
    const r = await fetch(`${url}/rest/v1/autogestivos?select=id&generado_ia=eq.true&created_at=gte.${encodeURIComponent(inicio)}`, { headers: { ...h, prefer: 'count=exact', range: '0-0' } })
    const usados = Number(String(r.headers.get('content-range') || '').split('/')[1]) || 0
    return { ok: usados < limite, usados, limite }
  } catch (_) { return { ok: true } }
}

// ─────────────────────────── acciones ───────────────────────────
async function investigar({ tema, consulta }) {
  const pedido = `Investiga en la web información actual y confiable para un curso sobre: "${limpiar(tema)}".
${consulta ? `Enfoque pedido por el consultor: ${limpiar(consulta)}\n` : ''}Prioriza fuentes oficiales (AIAG, VDA, ISO, IATF, ENX) y artículos técnicos. Devuelve notas en viñetas (máximo 350 palabras) con lo más útil para enseñar, y al final una lista "Fuentes:" con título y URL.`
  try {
    const notas = await claude({ contenido: [{ type: 'text', text: pedido }], herramientasExtra: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }], maxTokens: 2500 })
    return { notas }
  } catch (e) {
    return { notas: '', aviso: 'No se pudo hacer la búsqueda web (' + e.message + '). El curso se diseñará solo con tus documentos.' }
  }
}

async function plan({ texto, titulo, horas, nivel, publico, notasWeb, juegos, incluirCaso }) {
  const minutos = Math.max(20, Math.round((Number(horas) || 2) * 60))
  const lecciones = Math.min(16, Math.max(3, Math.round(minutos / 15)))
  const permitidos = (juegos || []).filter(j => JUEGOS.includes(j))
  const pedido = `Diseña la estructura de un curso autogestivo a partir del material del consultor.
- Título sugerido por el consultor: ${limpiar(titulo) || '(propón uno)'}
- Duración total aproximada: ${minutos} minutos → alrededor de ${lecciones} lecciones de 8 a 20 minutos, en 2 a 5 módulos.
- Nivel: ${limpiar(nivel) || 'Intermedio'} · Público: ${limpiar(publico) || 'personal de calidad, ingeniería y producción'}
- Juegos de reforzamiento permitidos: ${permitidos.length ? permitidos.join(', ') : 'ninguno (usa "quiz")'}. Varíalos entre lecciones.
- ${incluirCaso ? 'Propón la idea de un caso final de planta.' : 'No habrá caso final; en caso_idea escribe "sin caso".'}
${notasWeb ? `\n<notas_investigacion_web>\n${String(notasWeb).slice(0, 6000)}\n</notas_investigacion_web>` : ''}`
  return claude({ contenido: [bloqueDocumento(texto), { type: 'text', text: pedido }], esquema: S.plan, nombre: 'plan_del_curso', maxTokens: 6000 })
}

async function leccion({ texto, curso, leccion: l, notasWeb }) {
  const juego = JUEGOS.includes(l?.juego) ? l.juego : 'quiz'
  const guias = {
    quiz: '5 preguntas de opción múltiple (4 opciones) con explicación breve.',
    vf: '6 afirmaciones de verdadero/falso con explicación breve.',
    crucigrama: '6 a 8 palabras clave (una palabra cada una, sin espacios ni acentos raros) con pista.',
    sopa: '6 a 8 palabras clave (una palabra cada una, 3 a 10 letras) con pista.',
    memorama: '6 pares concepto–definición corta.',
    ordenar: '5 a 7 pasos de un proceso de la lección, en el orden correcto.',
  }
  const nDiap = Math.min(10, Math.max(5, Math.round((Number(l?.minutos) || 12) / 2)))
  const pedido = `Curso: "${limpiar(curso?.titulo)}" (nivel ${limpiar(curso?.nivel) || 'intermedio'}).
Lección: "${limpiar(l?.titulo)}" del ${limpiar(l?.modulo)}.
Objetivo: ${limpiar(l?.objetivo)}
Conceptos a explicar: ${(l?.conceptos || []).map(limpiar).join('; ')}
Crea ${nDiap} diapositivas: empieza con "portada", varía las plantillas (concepto, puntos, pasos, comparar, dato, ejemplo con situación de planta) y termina con "cierre".
Juego de reforzamiento tipo "${juego}": ${guias[juego]}
${notasWeb ? `\n<notas_investigacion_web>\n${String(notasWeb).slice(0, 4000)}\n</notas_investigacion_web>` : ''}`
  const r = await claude({ contenido: [bloqueDocumento(texto), { type: 'text', text: pedido }], esquema: S.leccion, nombre: 'leccion_interactiva', maxTokens: 7000 })
  if (r?.juego) r.juego.tipo = juego
  return r
}

// Ajusta una lección existente según lo que pide el consultor (texto o dictado por voz)
async function editar({ texto, curso, leccion: l, instruccion, alcance }) {
  const diaps = Array.isArray(l?.diapositivas) ? l.diapositivas.slice(0, 20) : []
  const enfoque = Number.isInteger(alcance) && alcance >= 0 && alcance < diaps.length
    ? `Cambia SOLO la diapositiva número ${alcance + 1}; las demás devuélvelas idénticas (salvo errores de ortografía).`
    : 'Puedes cambiar cualquier diapositiva, agregar o quitar las necesarias.'
  const pedido = `Curso: "${limpiar(curso?.titulo)}". Lección: "${limpiar(l?.titulo)}".
Diapositivas actuales (JSON):
${JSON.stringify(diaps.map(d => ({ plantilla: d.plantilla, titulo: d.titulo, texto: d.texto, puntos: d.puntos, dato: d.dato, narracion: d.narracion })))}
Juego actual (JSON): ${JSON.stringify(l?.juego || null)}

Instrucción del consultor: "${limpiar(instruccion).slice(0, 1500)}"
${enfoque}
Respeta todo lo que no se pida cambiar. Si pide cambiar el tipo de una diapositiva (por ejemplo, quitar una comparación), elige otra plantilla adecuada.
Devuelve TODAS las diapositivas resultantes en orden y el juego (igual al actual si no se pidió cambiarlo; si el actual es null usa tipo "quiz").`
  const contenido = texto ? [bloqueDocumento(texto), { type: 'text', text: pedido }] : [{ type: 'text', text: pedido }]
  return claude({ contenido, esquema: S.leccion, nombre: 'leccion_ajustada', maxTokens: 7000 })
}

async function caso({ texto, curso, idea, lecciones }) {
  const pedido = `Curso: "${limpiar(curso?.titulo)}". Lecciones: ${(lecciones || []).map(limpiar).join('; ')}.
Idea del caso: ${limpiar(idea) || 'situación realista de planta que obligue a aplicar lo aprendido'}.
Crea el caso final: planteamiento con datos concretos, una pregunta de decisión, 3 o 4 opciones (solo una correcta) con retroalimentación de cada una, y la resolución completa paso a paso.`
  return claude({ contenido: [bloqueDocumento(texto), { type: 'text', text: pedido }], esquema: S.caso, nombre: 'caso_final', maxTokens: 4000 })
}

// ─────────────────────────── manejador ───────────────────────────
export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'Método no permitido' }); return }
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(503).json({ error: 'Falta configurar la IA: agrega ANTHROPIC_API_KEY en Vercel (Settings → Environment Variables) y vuelve a desplegar.', sinLlave: true })
    return
  }
  if (!(await verificarAdmin(req))) { res.status(401).json({ error: 'Tu sesión del panel expiró. Vuelve a iniciar sesión.' }); return }

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  try {
    let r
    if (b.accion === 'cupo') { res.status(200).json({ ok: true, resultado: await cursosIADisponibles(req) }); return }
    if (b.accion === 'investigar' || b.accion === 'plan') {
      const cupo = await cursosIADisponibles(req)
      if (!cupo.ok) { res.status(429).json({ error: `Ya se crearon ${cupo.usados} de ${cupo.limite} cursos con IA este mes. Puedes ampliar el límite en Configuración → Asistente HCD o esperar al próximo mes.`, limite: true }); return }
    }
    if (b.accion === 'investigar') r = await investigar(b)
    else if (b.accion === 'plan') r = await plan(b)
    else if (b.accion === 'leccion') r = await leccion(b)
    else if (b.accion === 'caso') r = await caso(b)
    else if (b.accion === 'editar') r = await editar(b)
    else { res.status(400).json({ error: 'Acción no válida' }); return }
    res.status(200).json({ ok: true, resultado: r, modelo: MODELO() })
  } catch (e) {
    const status = e.status === 429 || e.status === 529 ? 503 : 500
    const texto = /credit|balance/i.test(e.message) ? 'Tu cuenta de Anthropic no tiene saldo. Recarga en console.anthropic.com → Billing.'
      : /model/i.test(e.message) ? `El modelo "${MODELO()}" no está disponible para tu llave. Cambia CAMPUS_IA_MODELO en Vercel (por ejemplo claude-haiku-4-5).`
      : e.status === 429 || e.status === 529 ? 'La IA está saturada en este momento. Espera un minuto y reintenta.'
      : 'La IA no pudo completar este paso: ' + e.message
    res.status(status).json({ error: texto })
  }
}
