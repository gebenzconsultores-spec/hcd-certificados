// Exámenes y constancias en el servidor (seguridad fase 3).
// La respuesta correcta nunca llega al navegador antes de contestar; la calificación y la constancia las hace el servidor.
//   POST { accion: 'preguntas', curso_id }                       → preguntas sin la respuesta correcta
//   POST { accion: 'enviar', pase, curso_id, respuestas, intento, autogestivo_id?, nombre? } → califica, guarda y emite constancia
//   POST { accion: 'ultimo', pase, curso_id }                    → último resultado del alumno (con revisión)
//   POST { accion: 'claves', pase(empresa), cursos: [] }         → respuestas correctas para el paquete de auditoría de la empresa
import { sesionConfigurada, leerPase, sb, enc } from './_sesion.js'

const MINIMO = 0.8
const UUID = /^[0-9a-f-]{36}$/i
const sinClave = ({ respuesta_correcta, ...q }) => q

async function preguntasDe(cursoId) {
  return (await sb(`preguntas?select=*&curso_id=eq.${enc(cursoId)}&order=orden.asc`)) || []
}
const clavesDe = pregs => Object.fromEntries(pregs.map(q => [q.id, Number(q.respuesta_correcta)]))

async function terminoAutogestivo(participanteId, autogestivoId) {
  const [lecs, prog] = await Promise.all([
    sb(`autogestivo_lecciones?select=id,tipo&autogestivo_id=eq.${enc(autogestivoId)}`),
    sb(`autogestivo_progreso?select=leccion_id&participante_id=eq.${enc(participanteId)}&autogestivo_id=eq.${enc(autogestivoId)}`),
  ])
  const hechas = new Set((prog || []).map(p => p.leccion_id))
  const req = (lecs || []).filter(l => l.tipo !== 'examen')
  return req.length > 0 && req.every(l => hechas.has(l.id))
}

async function siguienteConsecutivo() {
  // Lectura y aumento optimista: si otro examen ganó la carrera, se reintenta
  for (let i = 0; i < 5; i++) {
    const [c] = await sb('consecutivos?select=valor&clave=eq.global&limit=1')
    const nuevo = Number(c?.valor || 0) + 1
    const act = await sb(`consecutivos?clave=eq.global&valor=eq.${Number(c?.valor || 0)}`, { metodo: 'PATCH', cuerpo: { valor: nuevo }, preferir: 'return=representation' })
    if (act?.length) return nuevo
  }
  throw new Error('No se pudo obtener el folio de la constancia')
}

async function constanciaDe(participanteId, cursoId) {
  const [c] = await sb(`certificados?select=*&participante_id=eq.${enc(participanteId)}&curso_id=eq.${enc(cursoId)}&order=created_at.desc&limit=1`)
  return c || null
}

const respuesta = (r, pregs, extra = {}) => {
  let resp = r.respuestas_json
  if (typeof resp === 'string') { try { resp = JSON.parse(resp) } catch (_) { resp = {} } }
  resp = resp || {}
  const claves = clavesDe(pregs)
  const correctas = pregs.filter(q => resp[q.id] !== undefined && Number(resp[q.id]) === claves[q.id]).length
  return { ok: true, correctas, total: pregs.length, calificacion: r.calificacion, aprobado: r.aprobado, intento: r.intento || 1, respuestas: resp, claves, ...extra }
}

const acciones = {
  async preguntas(b) {
    if (!UUID.test(String(b.curso_id || ''))) return { error: 'Curso inválido' }
    return { ok: true, preguntas: (await preguntasDe(b.curso_id)).map(sinClave) }
  },

  async ultimo(b, quien) {
    if (quien?.t !== 'alumno') return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    const [r] = await sb(`resultados_examen?select=*&participante_id=eq.${enc(quien.id)}&curso_id=eq.${enc(b.curso_id)}&order=created_at.desc&limit=1`)
    if (!r) return { ok: true, ninguno: true }
    const pregs = await preguntasDe(b.curso_id)
    const cert = r.aprobado ? await constanciaDe(quien.id, b.curso_id) : null
    return respuesta(r, pregs, { cert })
  },

  async enviar(b, quien) {
    if (quien?.t !== 'alumno') return { error: 'Tu sesión venció. Vuelve a entrar para enviar tu examen.', sesion_vencida: true }
    const cursoId = String(b.curso_id || '')
    if (!UUID.test(cursoId)) return { error: 'Curso inválido' }
    const intento = Math.max(1, Math.min(50, Number(b.intento) || 1))
    const [alu] = await sb(`participantes?select=*&id=eq.${enc(quien.id)}&limit=1`)
    if (!alu) return { error: 'No encontramos tu registro.' }
    const [curso] = await sb(`cursos?select=*&id=eq.${enc(cursoId)}&limit=1`)
    if (!curso) return { error: 'Curso no encontrado.' }

    // Permisos (mismas reglas que la pantalla del examen)
    let porAutogestivo = false
    if (UUID.test(String(b.autogestivo_id || ''))) {
      const [ag] = await sb(`autogestivos?select=curso_id&id=eq.${enc(b.autogestivo_id)}&limit=1`)
      if (ag?.curso_id === cursoId) porAutogestivo = await terminoAutogestivo(alu.id, b.autogestivo_id)
    }
    const libre = alu.examen_sin_fecha === true || porAutogestivo
    if (!libre && alu.acceso_examen === false) return { error: 'Aún no tienes habilitado este examen.' }
    if (!libre && alu.tipo !== 'individual') {
      const asigs = await sb(`asignaciones?select=estado&empleado_id=eq.${enc(alu.id)}&curso_id=eq.${enc(cursoId)}`)
      if (!(asigs || []).some(a => a.estado !== 'baja' && a.estado !== 'cancelado')) return { error: 'No estás asignado a este curso.' }
    }

    const pregs = await preguntasDe(cursoId)
    if (!pregs.length) return { error: 'Este examen aún no tiene preguntas.' }

    // Anti-duplicado (doble clic o reenvío)
    const [previo] = await sb(`resultados_examen?select=*&participante_id=eq.${enc(alu.id)}&curso_id=eq.${enc(cursoId)}&intento=eq.${intento}&limit=1`)
    if (previo) return respuesta(previo, pregs, { cert: previo.aprobado ? await constanciaDe(alu.id, cursoId) : null })

    const resp = {}
    for (const q of pregs) { const v = b.respuestas?.[q.id]; if (v !== undefined && v !== null && v !== '') resp[q.id] = Number(v) }
    const claves = clavesDe(pregs)
    const correctas = pregs.filter(q => resp[q.id] !== undefined && resp[q.id] === claves[q.id]).length
    const calificacion = Math.round((correctas / pregs.length) * 100)
    const aprobado = correctas / pregs.length >= MINIMO
    const empresaId = alu.empresa_id || alu.registrado_por_empresa || null

    const [guardado] = await sb('resultados_examen', {
      metodo: 'POST', preferir: 'return=representation',
      cuerpo: { participante_id: alu.id, empresa_id: empresaId, curso_id: cursoId, calificacion, aprobado, respuestas_json: resp, intento },
    })

    let cert = null
    if (aprobado) {
      cert = await constanciaDe(alu.id, cursoId)
      if (!cert) {
        try {
          const consec = await siguienteConsecutivo()
          let numEvento = null, fechaCurso = null
          if (porAutogestivo) fechaCurso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
          else {
            const [cc] = await sb(`cursos_confirmados?select=numero_curso,fecha_inicio&curso_id=eq.${enc(cursoId)}&numero_curso=not.is.null&order=fecha_inicio.desc&limit=1`)
            numEvento = cc?.numero_curso || null; fechaCurso = cc?.fecha_inicio || null
          }
          const id_unico = `HCD-${numEvento || curso.numero_curso || consec}-${String(consec).padStart(4, '0')}`
          const [c] = await sb('certificados', {
            metodo: 'POST', preferir: 'return=representation',
            cuerpo: {
              id_unico, participante_id: alu.id, curso_id: cursoId, empresa_id: empresaId,
              nombre_participante: String(b.nombre || alu.nombre || '').trim().slice(0, 160) || alu.nombre, nombre_curso: curso.nombre,
              lugar: porAutogestivo ? 'Campus en línea HCD' : (curso.lugar_online || 'Online'), duracion: curso.duracion, modalidad: 'online',
              instructor_nombre: 'Néstor Daniel Reyes Díaz', instructor_rfc: 'REDN-770428-433-0005', director_nombre: 'Mirna Rosas Delgado',
              fecha_curso: fechaCurso, fecha_emision: new Date().toISOString(),
            },
          })
          cert = c
        } catch (e) { console.error('constancia', e.message) }
      }
      try { await sb(`asignaciones?empleado_id=eq.${enc(alu.id)}&curso_id=eq.${enc(cursoId)}`, { metodo: 'PATCH', cuerpo: { estado: 'completado' } }) } catch (_) {}
    }
    return respuesta(guardado, pregs, { cert })
  },

  async claves(b, quien) {
    if (quien?.t !== 'empresa') return { error: 'Tu sesión venció. Vuelve a entrar.', sesion_vencida: true }
    const cursos = (Array.isArray(b.cursos) ? b.cursos : []).filter(x => UUID.test(String(x))).slice(0, 60)
    if (!cursos.length) return { ok: true, claves: {} }
    // Solo cursos en los que la empresa tiene exámenes presentados
    const res = await sb(`resultados_examen?select=curso_id&empresa_id=eq.${enc(quien.id)}&curso_id=in.(${cursos.map(enc).join(',')})`)
    const permitidos = [...new Set((res || []).map(r => r.curso_id))]
    if (!permitidos.length) return { ok: true, claves: {} }
    const pregs = await sb(`preguntas?select=id,respuesta_correcta&curso_id=in.(${permitidos.map(enc).join(',')})`)
    return { ok: true, claves: clavesDe(pregs || []) }
  },
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Método no permitido' }) }
  if (!sesionConfigurada()) return res.status(200).json({ sin_servidor: true })
  let b = req.body
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch (_) { b = {} } }
  b = b || {}
  const f = acciones[String(b.accion || '')]
  if (!f) return res.status(400).json({ error: 'Acción desconocida' })
  try {
    return res.status(200).json(await f(b, leerPase(b.pase)))
  } catch (e) {
    console.error('examen', b.accion, e.status, e.message)
    if (e.status === 401 || e.status === 403) return res.status(200).json({ sin_servidor: true })
    return res.status(500).json({ error: 'No pudimos procesar el examen. Intenta de nuevo; tus respuestas siguen aquí.' })
  }
}
