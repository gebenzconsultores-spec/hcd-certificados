// Diseñador de cursos con IA: lee los documentos del consultor en el navegador,
// pide a /api/campus-ia la estructura y cada lección, y guarda el curso como borrador.
import { supabase } from './supabase'

export const JUEGOS = {
  quiz: { nombre: 'Quiz', desc: 'Preguntas de opción múltiple' },
  vf: { nombre: 'Verdadero o falso', desc: 'Afirmaciones rápidas' },
  crucigrama: { nombre: 'Crucigrama', desc: 'Palabras clave con pistas' },
  sopa: { nombre: 'Sopa de letras', desc: 'Encuentra los conceptos' },
  memorama: { nombre: 'Memorama', desc: 'Une concepto con definición' },
  ordenar: { nombre: 'Ordena los pasos', desc: 'Acomoda el proceso' },
}

const MAX_TEXTO = 120000

// ───────────── lectura de documentos (PDF, Word, texto) ─────────────
async function textoPDF(archivo) {
  const pdfjs = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise
  const partes = []
  for (let i = 1; i <= doc.numPages; i++) {
    const pag = await doc.getPage(i)
    const c = await pag.getTextContent()
    partes.push(c.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join(''))
    if (partes.join('').length > MAX_TEXTO * 1.2) break
  }
  return partes.join('\n\n')
}

async function textoWord(archivo) {
  const mammoth = await import('mammoth/mammoth.browser')
  const r = await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await archivo.arrayBuffer() })
  return r.value || ''
}

async function textoExcel(archivo) {
  const XLSX = await import('xlsx')
  const libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array' })
  return libro.SheetNames.slice(0, 8).map(h => {
    const csv = XLSX.utils.sheet_to_csv(libro.Sheets[h], { blankrows: false }).split('\n').slice(0, 400).join('\n')
    return `### Datos de Excel: ${archivo.name} / hoja "${h}"\n${csv}`
  }).join('\n\n')
}

export const esExcel = a => /\.(xlsx|xls|csv)$/i.test(a?.name || '')

export async function leerDocumentos(archivos, onAvance) {
  const textos = []
  for (const [i, a] of archivos.entries()) {
    onAvance?.(`Leyendo ${a.name} (${i + 1} de ${archivos.length})…`)
    let t = ''
    if (/\.pdf$/i.test(a.name) || a.type === 'application/pdf') t = await textoPDF(a)
    else if (/\.docx$/i.test(a.name)) t = await textoWord(a)
    else if (esExcel(a)) t = await textoExcel(a)
    else if (/\.(txt|md)$/i.test(a.name) || a.type.startsWith('text/')) t = await a.text()
    else throw new Error(`"${a.name}": formato no compatible. Usa PDF, Word (.docx), Excel o texto.`)
    t = t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    if (t.length < (esExcel(a) ? 20 : 200)) throw new Error(`"${a.name}" casi no tiene texto que se pueda leer (¿es un escaneo?). Súbelo en Word o como PDF con texto seleccionable.`)
    textos.push(esExcel(a) ? t : `### Documento: ${a.name}\n${t}`)
  }
  const total = textos.join('\n\n')
  return { texto: total.slice(0, MAX_TEXTO), recortado: total.length > MAX_TEXTO, caracteres: total.length }
}

// ───────────── llamadas a la función del servidor ─────────────
async function llamar(accion, datos, intentos = 2) {
  const { data: { session } } = await supabase.auth.getSession()
  let ultimo
  for (let k = 0; k < intentos; k++) {
    const r = await fetch('/api/campus-ia', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ accion, ...datos }),
    })
    const j = await r.json().catch(() => ({ error: r.status === 504 ? 'La IA tardó demasiado en responder.' : `Error ${r.status}` }))
    if (r.ok && j.ok) return j.resultado
    ultimo = new Error(j.error || `Error ${r.status}`)
    if (r.status === 401 || (r.status === 503 && j.sinLlave) || j.limite) break
    if (r.status >= 500 || r.status === 429) await new Promise(t => setTimeout(t, 2500))
    else break
  }
  throw ultimo
}

const slugDe = t => String(t || 'curso').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)

// Genera el curso completo y lo guarda como borrador pendiente de revisión.
// opciones: { archivos, titulo, horas, nivel, publico, web:{activo, consulta}, juegos:[], caso:boolean, diasParaTerminar }
export async function crearCursoConIA(op, onAvance) {
  const avisos = []
  const { texto, recortado } = await leerDocumentos(op.archivos, m => onAvance?.({ etapa: m, pct: 3 }))
  if (recortado) avisos.push('El material era muy largo: la IA usó las primeras ~120,000 letras.')

  let notasWeb = ''
  if (op.web?.activo) {
    onAvance?.({ etapa: 'Buscando información en la web…', pct: 8 })
    const r = await llamar('investigar', { tema: op.titulo || op.archivos.map(a => a.name).join(', '), consulta: op.web.consulta })
    notasWeb = r?.notas || ''
    if (r?.aviso) avisos.push(r.aviso)
  }

  onAvance?.({ etapa: 'Diseñando la estructura del curso…', pct: 14 })
  const p = await llamar('plan', { texto, titulo: op.titulo, horas: op.horas, nivel: op.nivel, publico: op.publico, notasWeb, juegos: op.juegos, incluirCaso: op.caso })
  const planLecciones = (p.modulos || []).flatMap(m => (m.lecciones || []).map(l => ({ ...l, modulo: m.nombre })))
  if (!planLecciones.length) throw new Error('La IA no propuso lecciones. Revisa que el documento tenga contenido del tema.')

  // Curso en borrador
  const minutosDeclarados = Math.round((Number(op.horas) || 0) * 60) || null
  const base = slugDe(p.titulo || op.titulo)
  const ins = await supabase.from('autogestivos').insert({
    titulo: p.titulo || op.titulo || 'Curso nuevo', subtitulo: p.subtitulo || null, descripcion: p.descripcion || null,
    que_aprenderas: p.que_aprenderas || [], dirigido_a: p.dirigido_a || null, requisitos: p.requisitos || null,
    nivel: op.nivel || null, activo: false, orden: 999, slug: `${base}-${Math.random().toString(36).slice(2, 6)}`,
    duracion_manual_min: minutosDeclarados, duracion_min: minutosDeclarados, dias_para_terminar: Number(op.diasParaTerminar) || 30,
    generado_ia: true, revision_ia: 'pendiente',
    fuente_ia: { archivos: op.archivos.map(a => a.name), web: !!op.web?.activo, consulta: op.web?.consulta || null, notas_web: notasWeb || null, fecha: new Date().toISOString() },
  }).select().single()
  if (ins.error) throw new Error('No se pudo guardar el curso: ' + ins.error.message)
  const curso = ins.data

  // Lecciones (de una en una para no exceder el tiempo de la función)
  const total = planLecciones.length + (op.caso ? 1 : 0)
  let orden = 1, fallidas = 0
  for (const [i, l] of planLecciones.entries()) {
    onAvance?.({ etapa: `Creando lección ${i + 1} de ${planLecciones.length}: ${l.titulo}`, pct: 18 + Math.round((i / total) * 78), cursoId: curso.id })
    let r = null
    try { r = await llamar('leccion', { texto, curso: { titulo: curso.titulo, nivel: op.nivel }, leccion: { ...l, juego: (op.juegos || []).length ? l.juego : null }, notasWeb }, 3) }
    catch (e) { fallidas++; avisos.push(`Lección "${l.titulo}": ${e.message}. Quedó como borrador para completarla a mano.`) }
    const juego = (op.juegos || []).length && r?.juego ? limpiarJuego(r.juego) : null
    const { error } = await supabase.from('autogestivo_lecciones').insert({
      autogestivo_id: curso.id, modulo: l.modulo, titulo: l.titulo, tipo: 'presentacion', orden: orden++,
      contenido: l.objetivo ? `Objetivo: ${l.objetivo}` : null, duracion_min: Number(l.minutos) || null,
      diapositivas: (r?.diapositivas || []).map(limpiarDiapositiva), juego, vista_previa: i === 0,
    })
    if (error) throw new Error('No se pudo guardar una lección: ' + error.message)
  }

  // Los Excel se suben como formatos de trabajo descargables
  const excels = op.adjuntarExcel === false ? [] : op.archivos.filter(esExcel)
  for (const a of excels) {
    try {
      const limpio = a.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_')
      const ruta = `material/${Date.now()}_${limpio}`
      const up = await supabase.storage.from('autogestivos').upload(ruta, a, { upsert: false, contentType: a.type || undefined })
      if (up.error) throw up.error
      const url = supabase.storage.from('autogestivos').getPublicUrl(ruta).data.publicUrl
      await supabase.from('autogestivo_lecciones').insert({ autogestivo_id: curso.id, modulo: 'Material de trabajo', titulo: `Formato de trabajo: ${a.name.replace(/\.[^.]+$/, '')}`, tipo: 'archivo', orden: orden++, archivo_url: url, contenido: 'Descarga el formato: lo usarás en los ejemplos, las actividades de análisis y el caso del curso.', duracion_min: 5 })
    } catch (e) { avisos.push(`No se pudo adjuntar "${a.name}" como formato: ${e.message}`) }
  }

  if (op.caso) {
    onAvance?.({ etapa: 'Escribiendo el caso final con opciones de decisión…', pct: 95, cursoId: curso.id })
    try {
      const c = await llamar('caso', { texto, curso: { titulo: curso.titulo }, idea: p.caso_idea, lecciones: planLecciones.map(l => l.titulo) }, 3)
      await supabase.from('autogestivo_lecciones').insert({
        autogestivo_id: curso.id, modulo: 'Cierre', titulo: c.titulo || 'Caso final', tipo: 'caso', orden: orden++,
        contenido: [c.planteamiento, c.pregunta ? `\n${c.pregunta}` : ''].join(''), resolucion: c.resolucion || null,
        opciones: (c.opciones || []).map(o => ({ texto: String(o.texto || ''), correcta: !!o.correcta, retro: String(o.retro || '') })), duracion_min: 20,
      })
    } catch (e) { avisos.push('Caso final: ' + e.message + '. Puedes agregarlo a mano.') }
  }

  onAvance?.({ etapa: 'Listo', pct: 100, cursoId: curso.id })
  return { curso, avisos, fallidas }
}

// Cuántos cursos con IA quedan este mes: { usados, limite } (null si no se pudo saber)
export async function cupoCursosIA() {
  try { const r = await llamar('cupo', {}, 1); return r?.limite !== undefined ? r : null } catch (_) { return null }
}

// Ajusta una lección con una instrucción del consultor (texto o voz); alcance = índice de diapositiva o null (toda)
export async function editarLeccionIA({ cursoTitulo, leccion, instruccion, alcance = null, archivos = [] }) {
  let texto = ''
  if (archivos.length) texto = (await leerDocumentos(archivos)).texto
  return llamar('editar', { texto, curso: { titulo: cursoTitulo }, leccion: { titulo: leccion.titulo, diapositivas: leccion.diapositivas || [], juego: leccion.juego || null }, instruccion, alcance }, 2)
}

// Regenera solo las diapositivas y el juego de una lección existente (botón en el editor)
export async function regenerarLeccion({ cursoTitulo, nivel, leccion, juego, textoExtra }) {
  return llamar('leccion', {
    texto: textoExtra || `Lección: ${leccion.titulo}\n${leccion.contenido || ''}\n${(leccion.diapositivas || []).map(d => `${d.titulo}: ${d.texto || ''} ${(d.puntos || []).join('; ')} ${d.narracion || ''}`).join('\n')}`,
    curso: { titulo: cursoTitulo, nivel }, leccion: { titulo: leccion.titulo, modulo: leccion.modulo, objetivo: leccion.contenido, conceptos: [], minutos: leccion.duracion_min, juego },
  }, 3)
}

export function limpiarDiapositiva(d) {
  return {
    plantilla: d.plantilla || 'concepto', titulo: String(d.titulo || ''), texto: String(d.texto || ''),
    puntos: Array.isArray(d.puntos) ? d.puntos.map(String).filter(Boolean) : [], dato: String(d.dato || ''),
    narracion: String(d.narracion || ''), audio_url: d.audio_url || null,
  }
}

export function limpiarJuego(j) {
  if (!j?.tipo) return null
  const t = j.tipo
  if (t === 'quiz') return { tipo: t, preguntas: (j.preguntas || []).filter(p => p.pregunta && (p.opciones || []).length >= 2).map(p => ({ pregunta: p.pregunta, opciones: p.opciones.map(String), correcta: Math.min(Math.max(0, Number(p.correcta) || 0), p.opciones.length - 1), explicacion: p.explicacion || '' })) }
  if (t === 'vf') return { tipo: t, afirmaciones: (j.afirmaciones || []).filter(a => a.texto).map(a => ({ texto: a.texto, verdadero: !!a.verdadero, explicacion: a.explicacion || '' })) }
  if (t === 'crucigrama' || t === 'sopa') return { tipo: t, palabras: (j.palabras || []).map(p => ({ palabra: normalizarPalabra(p.palabra), pista: String(p.pista || '') })).filter(p => p.palabra.length >= 2 && p.palabra.length <= 14) }
  if (t === 'memorama') return { tipo: t, pares: (j.pares || []).filter(p => p.concepto && p.definicion).map(p => ({ concepto: p.concepto, definicion: p.definicion })) }
  if (t === 'ordenar') return { tipo: t, pasos: (j.pasos || []).map(String).filter(Boolean) }
  return null
}

export const normalizarPalabra = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/Ñ/g, 'N').replace(/[^A-Z]/g, '')

// ───────────── juego ⇄ texto editable (una línea por elemento) ─────────────
export function juegoATexto(j) {
  if (!j) return ''
  if (j.tipo === 'quiz') return (j.preguntas || []).map(p => [p.pregunta, ...p.opciones.map((o, i) => (i === p.correcta ? '*' : '') + o)].join(' | ') + (p.explicacion ? ` || ${p.explicacion}` : '')).join('\n')
  if (j.tipo === 'vf') return (j.afirmaciones || []).map(a => `${a.verdadero ? 'V' : 'F'} | ${a.texto}` + (a.explicacion ? ` || ${a.explicacion}` : '')).join('\n')
  if (j.tipo === 'crucigrama' || j.tipo === 'sopa') return (j.palabras || []).map(p => `${p.palabra} | ${p.pista}`).join('\n')
  if (j.tipo === 'memorama') return (j.pares || []).map(p => `${p.concepto} | ${p.definicion}`).join('\n')
  if (j.tipo === 'ordenar') return (j.pasos || []).join('\n')
  return ''
}

export function textoAJuego(tipo, texto) {
  const lineas = String(texto || '').split('\n').map(l => l.trim()).filter(Boolean)
  const dividir = l => { const [a, exp] = l.split('||'); return { partes: a.split('|').map(s => s.trim()).filter(Boolean), exp: (exp || '').trim() } }
  if (tipo === 'quiz') return { tipo, preguntas: lineas.map(dividir).filter(x => x.partes.length >= 3).map(({ partes: [q, ...ops], exp }) => {
    const i = Math.max(0, ops.findIndex(o => o.startsWith('*')))
    return { pregunta: q, opciones: ops.map(o => o.replace(/^\*/, '').trim()), correcta: i, explicacion: exp }
  }) }
  if (tipo === 'vf') return { tipo, afirmaciones: lineas.map(dividir).filter(x => x.partes.length >= 2).map(({ partes: [v, ...t], exp }) => ({ texto: t.join(' | '), verdadero: /^v/i.test(v), explicacion: exp })) }
  if (tipo === 'crucigrama' || tipo === 'sopa') return { tipo, palabras: lineas.map(dividir).map(({ partes: [p, ...r] }) => ({ palabra: normalizarPalabra(p), pista: r.join(' | ') })).filter(p => p.palabra.length >= 2) }
  if (tipo === 'memorama') return { tipo, pares: lineas.map(dividir).filter(x => x.partes.length >= 2).map(({ partes: [c, ...d] }) => ({ concepto: c, definicion: d.join(' | ') })) }
  if (tipo === 'ordenar') return { tipo, pasos: lineas }
  return null
}

export const AYUDA_FORMATO = {
  quiz: 'Una pregunta por renglón: Pregunta | *Opción correcta | Opción | Opción || explicación (opcional)',
  vf: 'Un renglón por afirmación: V | afirmación verdadera   ó   F | afirmación falsa || explicación (opcional)',
  crucigrama: 'Un renglón por palabra: PALABRA | pista (una sola palabra, sin espacios)',
  sopa: 'Un renglón por palabra: PALABRA | pista (una sola palabra, sin espacios)',
  memorama: 'Un renglón por par: Concepto | Definición corta',
  ordenar: 'Un paso por renglón, en el orden correcto (al alumno se le muestran revueltos)',
}
