import { useEffect, useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { terminoAutogestivo } from '../lib/autogestivos'
import { examenServidor, conClaves } from '../lib/examen'
import { supabase, getExamenPorCurso, guardarResultadoExamen, crearParticipante, crearCertificado, siguienteConsecutivo } from '../lib/supabase'
import ModalCompartirLogro from './CompartirLogro.jsx'

const MINIMO = 0.7 // 70% mínimo aprobatorio
const SEG_POR_PREGUNTA = 45 // tiempo del examen: 45 s por pregunta (10 preguntas = 7:30)

// Mezcla el orden de las preguntas en cada intento (las opciones no se tocan)
function mezclar(lista) {
  const a = [...lista]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
const mmss = s => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`

export default function ExamenPublico() {
  const servidorRef = useRef(false)
  const { cursoId } = useParams()
  const [esCampus, setEsCampus] = useState(false) // examen final de un curso del Campus
  // cargando | bloqueado | datos | instrucciones | examen | interrumpido | resultado
  const [fase, setFase] = useState('cargando')
  const [curso, setCurso] = useState(null)
  const [preguntas, setPreguntas] = useState([])
  const [participante, setParticipante] = useState({ nombre: '', correo: '', whatsapp: '', empresa: '', es_universitario: false, universidad: '', carrera: '' })
  const [respuestas, setRespuestas] = useState({})
  const [resultado, setResultado] = useState(null)
  const [verRepaso, setVerRepaso] = useState(false)
  const [loading, setLoading] = useState(false)
  const [intento, setIntento] = useState(1)
  // Alumno reconocido (viene de su portal con sesión activa)
  const [alumno, setAlumno] = useState(null)
  const [mensajeBloqueo, setMensajeBloqueo] = useState('')
  const enviandoRef = useRef(false)
  // Cronómetro y control de salida de pestaña
  const [finExamen, setFinExamen] = useState(null) // timestamp (ms) en que se acaba el tiempo
  const [restante, setRestante] = useState(0)      // segundos restantes
  const [interrupciones, setInterrupciones] = useState(0)
  const enviarRef = useRef(null)
  const [compartir, setCompartir] = useState(false)
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 640)
  useEffect(() => {
    const onR = () => setIsMobile(window.innerWidth < 640)
    window.addEventListener('resize', onR)
    return () => window.removeEventListener('resize', onR)
  }, [])

  const p = k => v => setParticipante(prev => ({ ...prev, [k]: v }))

  useEffect(() => {
    async function cargar() {
      const { data } = await supabase.from('cursos').select('*').eq('id', cursoId).single()
      setCurso(data)
      // Las preguntas llegan del servidor SIN la respuesta correcta
      const srvPregs = await examenServidor('preguntas', { curso_id: cursoId })
      const conServidor = !srvPregs.sin_servidor
      servidorRef.current = conServidor
      const pregs = conServidor ? (srvPregs.preguntas || []) : await getExamenPorCurso(cursoId)
      setPreguntas(pregs)

      // ¿Viene un alumno con sesión activa desde su portal?
      let sesion = null
      try { sesion = JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null') } catch (_) {}

      if (sesion && sesion.id) {
        // Recargar sus datos frescos de la BD (por si cambió el acceso)
        const { data: alu } = await supabase.from('participantes').select('*').eq('id', sesion.id).maybeSingle()
        const registro = alu || sesion

        // Examen final de un curso autogestivo: si terminó todas sus lecciones, no requiere asignación ni fecha
        let porAutogestivo = false
        try {
          const agId = new URLSearchParams(window.location.search).get('autogestivo')
          if (agId) {
            const { data: ag } = await supabase.from('autogestivos').select('curso_id').eq('id', agId).maybeSingle()
            if (ag && ag.curso_id === cursoId) porAutogestivo = await terminoAutogestivo(registro.id, agId)
          }
        } catch (_) {}

        if (porAutogestivo) setEsCampus(true)
        // Validar acceso al examen (examen_sin_fecha salta todo)
        const tienePermisoLibre = registro.examen_sin_fecha === true || porAutogestivo

        if (!tienePermisoLibre && registro.acceso_examen === false) {
          setMensajeBloqueo('Tu empresa o el administrador aún no te ha habilitado el acceso a este examen. Solicita que te asignen al curso.')
          setFase('bloqueado')
          return
        }

        // Verificar que esté asignado a ESTE curso (asignación viva)
        const { data: asigs } = await supabase.from('asignaciones')
          .select('id, estado, fecha_programada').eq('empleado_id', registro.id).eq('curso_id', cursoId)
        const asignado = (asigs || []).some(a => a.estado !== 'baja' && a.estado !== 'cancelado')

        if (!tienePermisoLibre && !asignado && registro.tipo !== 'individual') {
          setMensajeBloqueo('No estás asignado a este curso. Pide a tu empresa que te inscriba antes de presentar el examen.')
          setFase('bloqueado')
          return
        }

        // Reconocido y con acceso: precargar datos
        setAlumno(registro)
        setParticipante({
          nombre: registro.nombre || '', correo: registro.correo || '', whatsapp: registro.whatsapp || '',
          empresa: registro.empresa_manual || '', es_universitario: !!registro.es_universitario,
          universidad: registro.universidad || '', carrera: registro.carrera || ''
        })

        // ¿Ya presentó este examen? Restaurar su resultado (evita doble registro al refrescar)
        if (conServidor) {
          const u = await examenServidor('ultimo', { curso_id: cursoId })
          if (u.ok && !u.ninguno) {
            setPreguntas(ps => conClaves(ps, u.claves))
            setIntento(Number(u.intento) || 1)
            setResultado({ correctas: u.correctas, total: u.total, calificacion: u.calificacion, aprobado: u.aprobado,
              cert: u.cert ? { id_unico: u.cert.id_unico, fecha_curso: u.cert.fecha_curso } : null,
              esDeEmpresa: !!(registro.empresa_id || registro.registrado_por_empresa), respuestas: u.respuestas || {} })
            setFase('resultado')
            return
          }
        }
        const { data: prevRes } = await supabase.from('resultados_examen')
          .select('*').eq('participante_id', registro.id).eq('curso_id', cursoId)
          .order('created_at', { ascending: false }).limit(1)
        const ultimo = prevRes && prevRes[0]
        if (ultimo) {
          let resp = ultimo.respuestas_json
          if (typeof resp === 'string') { try { resp = JSON.parse(resp) } catch (_) { resp = {} } }
          resp = resp || {}
          let correctas = 0
          pregs.forEach(q => { if (resp[q.id] !== undefined && Number(resp[q.id]) === Number(q.respuesta_correcta)) correctas++ })
          let certPrev = null
          if (ultimo.aprobado) {
            try {
              const { data: cc } = await supabase.from('certificados').select('id_unico, fecha_curso')
                .eq('participante_id', registro.id).eq('curso_id', cursoId)
                .order('created_at', { ascending: false }).limit(1)
              if (cc && cc[0]) certPrev = { id_unico: cc[0].id_unico, fecha_curso: cc[0].fecha_curso }
            } catch (_) {}
          }
          setIntento(Number(ultimo.intento) || 1)
          setResultado({
            correctas, total: pregs.length, calificacion: ultimo.calificacion, aprobado: ultimo.aprobado,
            cert: certPrev, esDeEmpresa: !!(registro.empresa_id || registro.registrado_por_empresa),
            respuestas: resp
          })
          setFase('resultado')
          return
        }

        // ── Candado de fecha: el examen solo el ÚLTIMO DÍA del curso ──
        // Nos guiamos por las FECHAS DEL CURSO (cursos_confirmados), NO por la inscripción.
        let fechaInicio = null
        try {
          const { data: runs } = await supabase.from('cursos_confirmados')
            .select('fecha_inicio').eq('curso_id', cursoId).order('fecha_inicio', { ascending: false })
          const listaRuns = (runs || []).filter(r => r.fecha_inicio)
          if (listaRuns.length) {
            // Hay fechas del curso: mandan ellas. Ubicamos la corrida del alumno; si no, la más reciente.
            const asigConFecha = (asigs || []).find(a => a.fecha_programada && a.estado !== 'baja' && a.estado !== 'cancelado')
            let suRun = null
            if (asigConFecha) suRun = listaRuns.find(r => String(r.fecha_inicio).slice(0, 10) === String(asigConFecha.fecha_programada).slice(0, 10))
            fechaInicio = (suRun && suRun.fecha_inicio) || listaRuns[0].fecha_inicio
          }
        } catch (_) {}
        // Solo si el curso NO tiene fechas programadas usamos respaldos (para no bloquear de más).
        if (!fechaInicio) {
          const asigConFecha = (asigs || []).find(a => a.fecha_programada && a.estado !== 'baja' && a.estado !== 'cancelado')
          if (asigConFecha) fechaInicio = asigConFecha.fecha_programada
        }
        if (!fechaInicio) {
          try {
            const { data: comps } = await supabase.from('compras')
              .select('fecha_curso, created_at').eq('participante_id', registro.id).eq('curso_id', cursoId)
              .order('created_at', { ascending: false }).limit(1)
            if (comps && comps[0] && comps[0].fecha_curso) fechaInicio = comps[0].fecha_curso
          } catch (_) {}
        }
        // Solo aplicamos el candado si tenemos una fecha confiable Y el alumno
        // NO tiene permiso especial del admin (examen_sin_fecha).
        if (fechaInicio && !tienePermisoLibre) {
          const dias = Number(data?.dias) || 1
          const addDays = (ymd, n) => {
            const d = new Date(ymd + 'T00:00:00'); d.setDate(d.getDate() + n)
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          }
          const iniYmd = String(fechaInicio).slice(0, 10)
          const ultimoYmd = addDays(iniYmd, dias - 1)
          const hoyYmd = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
          if (hoyYmd !== ultimoYmd) {
            const legible = new Date(ultimoYmd + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
            const antes = hoyYmd < ultimoYmd
            setMensajeBloqueo(antes
              ? `Este examen estará disponible únicamente el ${legible} (último día del curso). Por favor, preséntalo ese día.`
              : `El período para presentar este examen fue el ${legible} (último día del curso) y ya concluyó. Si necesitas presentarlo, contacta al administrador.`)
            setFase('bloqueado')
            return
          }
        }

        // Antes del examen el alumno confirma sus datos (correo obligatorio)
        setFase('datos')
      } else {
        setMensajeBloqueo('Para presentar el examen, entra desde el Portal de Estudiante con tu ID.')
        setFase('bloqueado')
      }
    }
    cargar()
  }, [cursoId])

  function iniciarExamen() {
    if (!participante.nombre || !participante.correo || !participante.whatsapp) return
    setFase('examen')
  }

  const tiempoTotal = preguntas.length * SEG_POR_PREGUNTA

  function comenzarExamen() {
    enviandoRef.current = false
    setRespuestas({})
    if (curso?.preguntas_aleatorias) setPreguntas(prev => mezclar(prev))
    setFinExamen(Date.now() + tiempoTotal * 1000)
    setRestante(tiempoTotal)
    setFase('examen')
    window.scrollTo(0, 0)
  }

  // Cronómetro: al llegar a 0 se envía solo con lo que lleve contestado
  useEffect(() => {
    if (fase !== 'examen' || !finExamen) return
    const tick = () => {
      const s = Math.ceil((finExamen - Date.now()) / 1000)
      setRestante(Math.max(0, s))
      if (s <= 0) { clearInterval(id); enviarRef.current && enviarRef.current(true) }
    }
    const id = setInterval(tick, 500)
    tick()
    return () => clearInterval(id)
  }, [fase, finExamen])

  // Si sale de la pestaña / cambia de app / minimiza, el examen se cierra y debe reiniciarlo
  useEffect(() => {
    if (fase !== 'examen') return
    const alSalir = (ev) => {
      if (enviandoRef.current) return
      // visibilitychange: cambió de pestaña / app / minimizó. blur: hizo clic en otra ventana o programa.
      if (ev && ev.type === 'visibilitychange' && !document.hidden) return
      setRespuestas({})
      setFinExamen(null)
      setInterrupciones(n => n + 1)
      setFase('interrumpido')
    }
    document.addEventListener('visibilitychange', alSalir)
    window.addEventListener('blur', alSalir)
    return () => { document.removeEventListener('visibilitychange', alSalir); window.removeEventListener('blur', alSalir) }
  }, [fase])

  function seleccionar(preguntaId, opcion) {
    setRespuestas(p => ({ ...p, [preguntaId]: opcion }))
  }

  async function enviarExamen(porTiempo = false) {
    if (enviandoRef.current) return
    if (porTiempo !== true && Object.keys(respuestas).length < preguntas.length) return
    enviandoRef.current = true
    setLoading(true)
    try {
    // Calificación y constancia en el servidor
    if (servidorRef.current) {
      const agId = new URLSearchParams(window.location.search).get('autogestivo')
      const r = await examenServidor('enviar', { curso_id: cursoId, respuestas, intento, autogestivo_id: agId || undefined, nombre: participante.nombre })
      if (r.sesion_vencida) { alert('Tu sesión venció. Tus respuestas no se perdieron: vuelve a entrar desde tu portal en otra pestaña y presiona Enviar de nuevo.'); return }
      if (!r.ok) throw new Error(r.error || 'No se pudo enviar')
      setPreguntas(ps => conClaves(ps, r.claves))
      setResultado({ correctas: r.correctas, total: r.total, calificacion: r.calificacion, aprobado: r.aprobado, cert: r.cert || null,
        esDeEmpresa: !!(alumno?.empresa_id || alumno?.registrado_por_empresa), respuestas: r.respuestas || { ...respuestas }, porTiempo: porTiempo === true })
      setFinExamen(null)
      setFase('resultado')
      return
    }
    let correctas = 0
    preguntas.forEach(p => {
      if (respuestas[p.id] !== undefined && Number(respuestas[p.id]) === Number(p.respuesta_correcta)) correctas++
    })
    const calificacion = preguntas.length > 0 ? correctas / preguntas.length : 0
    const aprobado = calificacion >= MINIMO

    // Determinar el participante: si es alumno reconocido, usar su id; si no, buscar/crear
    let partId
    let empresaIdCert = null
    if (alumno && alumno.id) {
      partId = alumno.id
      empresaIdCert = alumno.empresa_id || alumno.registrado_por_empresa || null
    } else {
      const { data: existing } = await supabase.from('participantes').select('id, empresa_id, registrado_por_empresa').eq('correo', participante.correo).maybeSingle()
      if (existing) {
        partId = existing.id
        empresaIdCert = existing.empresa_id || existing.registrado_por_empresa || null
      } else {
        const nuevo = await crearParticipante({
          nombre: participante.nombre,
          correo: participante.correo,
          whatsapp: participante.whatsapp,
          empresa_manual: participante.empresa,
          es_universitario: participante.es_universitario,
          universidad: participante.universidad || null,
          carrera: participante.carrera || null,
          tipo: 'individual'
        })
        partId = nuevo.id
      }
    }

    // Anti-duplicado: si este intento ya se registró (doble clic, reenvío), no dupliques
    const { data: yaReg } = await supabase.from('resultados_examen')
      .select('id').eq('participante_id', partId).eq('curso_id', cursoId).eq('intento', intento).limit(1)
    if (yaReg && yaReg.length) {
      setResultado({ correctas, total: preguntas.length, calificacion: Math.round(calificacion * 100), aprobado, cert: null, esDeEmpresa: !!empresaIdCert, respuestas: { ...respuestas } })
      setFase('resultado')
      return
    }

    // Guardar resultado (CRÍTICO). Reintenta una vez ante fallos de red.
    let guardado = false, ultimoError = null
    for (let i = 0; i < 2 && !guardado; i++) {
      try {
        await guardarResultadoExamen({
          participante_id: partId,
          empresa_id: empresaIdCert,
          curso_id: cursoId,
          calificacion: Math.round(calificacion * 100),
          aprobado,
          respuestas_json: respuestas,
          intento
        })
        guardado = true
      } catch (err) {
        ultimoError = err
        await new Promise(r => setTimeout(r, 900))
      }
    }
    if (!guardado) throw (ultimoError || new Error('No se pudo guardar el resultado'))

    // Certificado: NO debe bloquear el envío. Si falla (p. ej. permisos del
    // participante anónimo), el resultado YA quedó guardado y el alumno ve su
    // calificación; el certificado se puede generar después desde el admin.
    let certData = null
    if (aprobado) {
      try {
        const consec = await siguienteConsecutivo()
        let numEvento = null, fechaCurso = null
        try {
          const { data: ccList } = await supabase.from('cursos_confirmados')
            .select('numero_curso, fecha_inicio').eq('curso_id', cursoId).not('numero_curso', 'is', null)
            .order('fecha_inicio', { ascending: false }).limit(1)
          const cc = ccList && ccList[0]
          numEvento = cc?.numero_curso
          fechaCurso = cc?.fecha_inicio || null
        } catch (_) {}
        if (esCampus) { numEvento = null; fechaCurso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) }
        const numCurso = numEvento || curso.numero_curso || consec
        const id_unico = `HCD-${numCurso}-${String(consec).padStart(4, '0')}`
        certData = await crearCertificado({
          id_unico,
          participante_id: partId,
          curso_id: cursoId,
          empresa_id: empresaIdCert,
          nombre_participante: participante.nombre,
          nombre_curso: curso.nombre,
          lugar: esCampus ? 'Campus en línea HCD' : (curso.lugar_online || 'Online'),
          duracion: curso.duracion,
          modalidad: 'online',
          instructor_nombre: 'Néstor Daniel Reyes Díaz',
          instructor_rfc: 'REDN-770428-433-0005',
          director_nombre: 'Mirna Rosas Delgado',
          fecha_curso: fechaCurso,
          fecha_emision: new Date().toISOString(),
        })
      } catch (errCert) {
        console.error('El resultado se guardó, pero el certificado no se generó automáticamente:', errCert)
        certData = null
      }
      // Marcar la asignación como completada (si existe) — tampoco bloquea
      try {
        await supabase.from('asignaciones').update({ estado: 'completado' })
          .eq('empleado_id', partId).eq('curso_id', cursoId)
      } catch (_) {}
    }

    setResultado({ correctas, total: preguntas.length, calificacion: Math.round(calificacion * 100), aprobado, cert: certData, esDeEmpresa: !!empresaIdCert, respuestas: { ...respuestas }, porTiempo: porTiempo === true })
    setFinExamen(null)
    setFase('resultado')
    } catch (e) {
      alert(e?.message && !/fetch|network/i.test(e.message) ? e.message : 'Hubo un problema al enviar tu examen. Vuelve a intentarlo.')
    } finally {
      enviandoRef.current = false
      setLoading(false)
    }
  }

  enviarRef.current = enviarExamen

  function repetir() {
    enviandoRef.current = false
    setRespuestas({})
    setIntento(i => i + 1)
    setFase('instrucciones')
    setResultado(null)
  }

  if (!curso) return <div style={{ textAlign: 'center', padding: 60, color: '#64748b' }}>Cargando...</div>

  return (
    <div style={{ minHeight: '100vh', background: '#f8f9fb' }}>
      {/* Header */}
      <div style={{ background: '#8B1A1A', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 8, height: 8, background: '#fff', borderRadius: '50%' }} />
        <span style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>Hablando con Datos</span>
        <span style={{ color: 'rgba(255,255,255,.5)', fontSize: 13 }}>— Examen en línea</span>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto', padding: isMobile ? '20px 14px' : '40px 24px' }}>
        {/* FASE BLOQUEADO */}
        {fase === 'bloqueado' && (
          <div style={{ background: '#fff', border: '2px solid #f59e0b', borderRadius: 16, padding: isMobile ? '26px 18px' : '36px 32px', textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#92400e', marginBottom: 8 }}>Acceso no habilitado</h2>
            <p style={{ color: '#64748b', fontSize: 15, marginBottom: 20 }}>{mensajeBloqueo}</p>
            <a href="/estudiante/acceso" style={{ display: 'inline-block', background: '#1d4ed8', color: '#fff', textDecoration: 'none', borderRadius: 10, padding: '12px 24px', fontSize: 14, fontWeight: 700 }}>Ir al Portal de Estudiante</a>
          </div>
        )}

        {/* FASE CARGANDO */}
        {fase === 'cargando' && (
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: isMobile ? '28px 18px' : '40px 32px', textAlign: 'center', color: '#64748b' }}>
            Cargando…
          </div>
        )}

        {/* FASE DATOS: confirma sus datos antes del examen (correo obligatorio) */}
        {fase === 'datos' && alumno && (
          <DatosAntesDeExamen alumno={alumno} isMobile={isMobile} cursoNombre={curso.nombre}
            onListo={(nuevos) => {
              setAlumno(a => ({ ...a, ...nuevos }))
              setParticipante(p => ({ ...p, ...nuevos }))
              setFase('instrucciones'); window.scrollTo(0, 0)
            }} />
        )}

        {/* FASE INSTRUCCIONES (antes de iniciar el cronómetro) */}
        {fase === 'instrucciones' && (
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: isMobile ? '22px 16px' : '30px 32px' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#8B1A1A', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 }}>{intento > 1 ? `Intento ${intento}` : 'Paso 2 de 2 · Examen'}</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#1e293b', marginBottom: 14 }}>{curso.nombre}</h2>
            <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
              <div style={chip}>📝 {preguntas.length} preguntas</div>
              <div style={chip}>⏱ {mmss(tiempoTotal)} minutos en total</div>
              <div style={chip}>✅ Apruebas con 70%</div>
            </div>
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '14px 18px', marginBottom: 20 }}>
              <div style={{ fontWeight: 700, color: '#92400e', fontSize: 14, marginBottom: 8 }}>Antes de comenzar, lee esto:</div>
              <ul style={{ margin: 0, paddingLeft: 18, color: '#78350f', fontSize: 13, lineHeight: 1.7 }}>
                <li>El tiempo empieza a correr al presionar <strong>Comenzar examen</strong> ({SEG_POR_PREGUNTA} segundos por pregunta).</li>
                <li>Si se acaba el tiempo, tu examen se envía solo con lo que hayas contestado.</li>
                <li><strong>No cambies de pestaña, no abras otra app ni minimices la ventana.</strong> Si lo haces, el examen se cierra, tus respuestas se borran y tendrás que iniciarlo de nuevo.</li>
                <li>Te sugerimos activar la opción "No molestar" para que una llamada o notificación no te saque del examen.</li>
              </ul>
            </div>
            <button onClick={comenzarExamen} disabled={preguntas.length === 0}
              style={{ width: '100%', background: '#8B1A1A', color: '#fff', border: 'none', borderRadius: 10, padding: 14, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
              {preguntas.length === 0 ? 'Este curso aún no tiene preguntas de examen' : 'Comenzar examen'}
            </button>
          </div>
        )}

        {/* FASE INTERRUMPIDO (salió de la pestaña) */}
        {fase === 'interrumpido' && (
          <div style={{ background: '#fff', border: '2px solid #dc2626', borderRadius: 16, padding: isMobile ? '26px 18px' : '36px 32px', textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#dc2626', marginBottom: 8 }}>El examen se cerró</h2>
            <p style={{ color: '#475569', fontSize: 14, marginBottom: 6, lineHeight: 1.6 }}>
              Saliste de la ventana del examen (cambiaste de pestaña, de aplicación o la minimizaste). Por seguridad tus respuestas se borraron.
            </p>
            <p style={{ color: '#94a3b8', fontSize: 12, marginBottom: 22 }}>Interrupciones: {interrupciones}</p>
            <button onClick={() => setFase('instrucciones')}
              style={{ background: '#1e293b', color: '#fff', border: 'none', borderRadius: 10, padding: '12px 28px', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
              Volver a iniciar el examen
            </button>
          </div>
        )}

        {/* FASE EXAMEN */}
        {fase === 'examen' && (
          <div>
            {/* Cronómetro fijo arriba */}
            <div style={{ position: 'sticky', top: 0, zIndex: 20, background: restante <= 60 ? '#dc2626' : '#1e293b', color: '#fff', borderRadius: 10, padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 14px rgba(0,0,0,.12)' }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>⏱ Tiempo restante</span>
              <span style={{ fontSize: 20, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{mmss(restante)}</span>
            </div>
            <div style={{ height: 4, background: '#e2e8f0', borderRadius: 4, marginTop: -8, marginBottom: 16, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${tiempoTotal ? (restante / tiempoTotal) * 100 : 0}%`, background: restante <= 60 ? '#dc2626' : '#8B1A1A', transition: 'width .5s linear' }} />
            </div>
            {alumno && (
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '10px 16px', marginBottom: 16 }}>
                <span style={{ color: '#15803d', fontSize: 13 }}>✓ Presentando como <strong>{alumno.nombre}</strong>{alumno.id_empleado ? ` (${alumno.id_empleado})` : ''}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: '#1e293b' }}>{curso.nombre}</h2>
              <span style={{ color: '#64748b', fontSize: 13 }}>{Object.keys(respuestas).length}/{preguntas.length} respondidas</span>
            </div>

            {preguntas.map((p, idx) => {
              const opciones = p.tipo === 'verdadero_falso' ? ['Verdadero', 'Falso'] : (p.opciones || [])
              return (
                <div key={p.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: isMobile ? '16px 16px' : '20px 24px', marginBottom: 14 }}>
                  <p style={{ fontWeight: 600, color: '#1e293b', fontSize: 15, marginBottom: 14 }}>
                    <span style={{ color: '#8B1A1A', marginRight: 8 }}>{idx + 1}.</span>{p.pregunta}
                  </p>
                  {p.imagen_url && (
                    <div style={{ marginBottom: 14, textAlign: 'center' }}>
                      <img src={p.imagen_url} alt={'Imagen pregunta ' + (idx + 1)} style={{ maxWidth: '100%', maxHeight: 300, borderRadius: 10, border: '1px solid #e2e8f0' }} />
                    </div>
                  )}
                  {opciones.map((op, oidx) => (
                    <label key={oidx} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, marginBottom: 6, cursor: 'pointer', background: respuestas[p.id] === oidx ? '#f9f0f0' : '#f8f9fb', border: `1.5px solid ${respuestas[p.id] === oidx ? '#8B1A1A' : '#e2e8f0'}` }}>
                      <input type="radio" name={`q_${p.id}`} checked={respuestas[p.id] === oidx}
                        onChange={() => seleccionar(p.id, oidx)} style={{ accentColor: '#8B1A1A' }} />
                      <span style={{ color: '#374151', fontSize: 14 }}>{op}</span>
                    </label>
                  ))}
                </div>
              )
            })}

            <button onClick={() => enviarExamen(restante <= 0)}
              disabled={loading || (Object.keys(respuestas).length < preguntas.length && restante > 0)}
              style={{ width: '100%', background: '#8B1A1A', color: '#fff', border: 'none', borderRadius: 10, padding: 14, fontSize: 15, fontWeight: 700, cursor: 'pointer', marginTop: 8 }}>
              {loading ? 'Enviando...' : 'Enviar examen'}
            </button>
            {Object.keys(respuestas).length < preguntas.length && (
              <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: 12, marginTop: 8 }}>
                Responde todas las preguntas para poder enviar
              </p>
            )}
          </div>
        )}

        {/* FASE RESULTADO */}
        {fase === 'resultado' && resultado && (
          <div style={{ background: '#fff', border: `2px solid ${resultado.aprobado ? '#16a34a' : '#dc2626'}`, borderRadius: 16, padding: isMobile ? '26px 18px' : '36px 32px', textAlign: 'center' }}>
            <div style={{ fontSize: 56, marginBottom: 16 }}>{resultado.aprobado ? '🎉' : '😔'}</div>
            <h2 style={{ fontSize: isMobile ? 20 : 24, fontWeight: 800, color: resultado.aprobado ? '#15803d' : '#dc2626', marginBottom: 8 }}>
              {resultado.aprobado ? '¡Felicidades, aprobaste!' : 'No aprobaste esta vez'}
            </h2>
            {resultado.porTiempo && (
              <p style={{ color: '#b45309', fontSize: 13, marginBottom: 10 }}>⏱ Se acabó el tiempo: tu examen se envió automáticamente.</p>
            )}
            <p style={{ color: '#64748b', fontSize: 15, marginBottom: 24 }}>
              Obtuviste <strong>{resultado.calificacion}%</strong> — {resultado.correctas} de {resultado.total} respuestas correctas
              <br /><span style={{ fontSize: 13, color: '#94a3b8' }}>(mínimo para aprobar: 70%)</span>
            </p>

            {resultado.aprobado && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '14px 20px', marginBottom: 12 }}>
                  <div style={{ color: '#15803d', fontSize: 13, marginBottom: 4 }}>Tu ID de certificado</div>
                  <code style={{ color: '#166534', fontSize: 18, fontWeight: 800 }}>{resultado.cert?.id_unico || '—'}</code>
                </div>
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '16px 20px' }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>📋</div>
                  <p style={{ color: '#1e40af', fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Tu certificado quedó registrado</p>
                  {resultado.esDeEmpresa ? (
                    <p style={{ color: '#475569', fontSize: 13 }}>Solicítalo a través de tu área de <strong>Recursos Humanos</strong>. Ellos lo descargan desde el portal de tu empresa.</p>
                  ) : (
                    <p style={{ color: '#475569', fontSize: 13 }}>Solicítalo a <strong>Hablando con Datos</strong> con tu ID de certificado; te lo harán llegar. Por seguridad, el certificado no se descarga directamente aquí.</p>
                  )}
                </div>
              </div>
            )}

            {resultado.aprobado && alumno && (
              <div style={{ background: 'linear-gradient(135deg,#8B1A1A,#b91c1c)', borderRadius: 12, padding: '18px 20px', marginBottom: 20, color: '#fff' }}>
                <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>🎉 Comparte tu logro</div>
                <div style={{ fontSize: 13, opacity: .9, marginBottom: 12 }}>Publica en tus redes la foto de tu grupo y cuéntale a todos que lo lograste.</div>
                <button onClick={() => setCompartir(true)}
                  style={{ background: '#fff', color: '#8B1A1A', border: 'none', borderRadius: 8, padding: '10px 20px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
                  Compartir en redes →
                </button>
              </div>
            )}
            {compartir && (
              <ModalCompartirLogro onClose={() => setCompartir(false)}
                datos={{ cursoId, cursoNombre: curso.nombre, nombre: alumno?.nombre || participante.nombre, idCertificado: resultado.cert?.id_unico, fechaCurso: resultado.cert?.fecha_curso }} />
            )}

            {!resultado.aprobado && (
              <button onClick={repetir}
                style={{ background: '#1e293b', color: '#fff', border: 'none', borderRadius: 10, padding: '12px 28px', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
                🔄 Intentar de nuevo
              </button>
            )}

            {/* Repaso: mis respuestas y cuáles tuve mal */}
            <div style={{ marginTop: 22, paddingTop: 20, borderTop: '1px solid #f1f5f9', textAlign: 'left' }}>
              <button onClick={() => setVerRepaso(v => !v)} style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 8, padding: '9px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {verRepaso ? 'Ocultar mis respuestas' : '👁 Ver mis respuestas'}
              </button>
              {verRepaso && (
                <div style={{ marginTop: 16 }}>
                  {preguntas.map((p, i) => {
                    const elegida = resultado.respuestas?.[p.id]
                    const acerto = elegida !== undefined && Number(elegida) === Number(p.respuesta_correcta)
                    return (
                      <div key={p.id || i} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, marginBottom: 10 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: acerto ? '#059669' : '#dc2626', marginBottom: 6 }}>Pregunta {i + 1} · {acerto ? 'Correcta ✓' : 'Incorrecta ✗'}</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', marginBottom: 8 }}>{p.pregunta}</div>
                        {(p.opciones || []).map((op, oidx) => {
                          const esCorrecta = Number(p.respuesta_correcta) === oidx
                          const esElegida = Number(elegida) === oidx
                          const bg = esCorrecta ? '#f0fdf4' : (esElegida ? '#fef2f2' : '#f8f9fb')
                          const bd = esCorrecta ? '#bbf7d0' : (esElegida ? '#fecaca' : '#e2e8f0')
                          const col = esCorrecta ? '#15803d' : (esElegida ? '#dc2626' : '#475569')
                          return (
                            <div key={oidx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 8, marginBottom: 5, background: bg, border: `1px solid ${bd}` }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: col, minWidth: 16 }}>{esCorrecta ? '✓' : (esElegida ? '✗' : String.fromCharCode(65 + oidx))}</span>
                              <span style={{ fontSize: 13, color: col, fontWeight: (esCorrecta || esElegida) ? 600 : 400 }}>{op}</span>
                              {esElegida && <span style={{ marginLeft: 'auto', fontSize: 10, color: '#64748b', fontWeight: 700 }}>TU RESPUESTA</span>}
                            </div>
                          )
                        })}
                        {elegida === undefined && <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4 }}>No respondiste esta pregunta</div>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Botón regresar al portal */}
            <div style={{ marginTop: 20, textAlign: 'center' }}>
              <a href="/estudiante"
                style={{ display: 'inline-block', background: '#8B1A1A', color: '#fff', borderRadius: 10, padding: '12px 28px', fontSize: 15, fontWeight: 700, textDecoration: 'none', cursor: 'pointer' }}>
                🏠 Regresar a mi portal
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// Paso previo al examen: confirmar/corregir datos. Correo obligatorio, WhatsApp opcional.
function DatosAntesDeExamen({ alumno, isMobile, cursoNombre, onListo }) {
  const [d, setD] = useState({ nombre: alumno.nombre || '', correo: alumno.correo || '', whatsapp: alumno.whatsapp || '' })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const set = k => e => setD(p => ({ ...p, [k]: e.target.value }))

  async function continuar() {
    const nombre = d.nombre.trim(), correo = d.correo.trim(), whatsapp = d.whatsapp.trim()
    if (!nombre) { setError('Escribe tu nombre completo (así aparecerá en tu certificado).'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { setError('Escribe un correo válido, es obligatorio.'); return }
    setError(''); setGuardando(true)
    const nuevos = { nombre, correo, whatsapp }
    try {
      const { error: err } = await supabase.from('participantes').update(nuevos).eq('id', alumno.id)
      if (err) throw err
      try { await supabase.from('asignaciones').update({ empleado_nombre: nombre }).eq('empleado_id', alumno.id) } catch (_) {}
      try {
        const ses = JSON.parse(sessionStorage.getItem('estudiante_portal') || '{}')
        sessionStorage.setItem('estudiante_portal', JSON.stringify({ ...ses, ...nuevos }))
      } catch (_) {}
      onListo(nuevos)
    } catch (e) {
      setError('No se pudieron guardar tus datos: ' + (e.message || 'intenta de nuevo.'))
    } finally { setGuardando(false) }
  }

  const lbl = { display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 5, marginTop: 14 }
  const inp = { width: '100%', border: '1px solid #d1d5db', borderRadius: 8, padding: '11px 12px', fontSize: 15, outline: 'none', color: '#1e293b', boxSizing: 'border-box' }
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: isMobile ? '22px 16px' : '30px 32px' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: '#8B1A1A', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 }}>Paso 1 de 2 · Mis datos</div>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: '#1e293b', marginBottom: 4 }}>Confirma tus datos</h2>
      <p style={{ color: '#64748b', fontSize: 13, marginBottom: 4 }}>{cursoNombre}</p>
      <p style={{ color: '#94a3b8', fontSize: 12 }}>Revisa que estén correctos: tu nombre aparecerá así en tu certificado.</p>
      <label style={lbl}>Nombre completo *</label>
      <input value={d.nombre} onChange={set('nombre')} style={inp} autoComplete="name" />
      <label style={lbl}>Correo electrónico *</label>
      <input type="email" value={d.correo} onChange={set('correo')} placeholder="tucorreo@ejemplo.com" style={inp} autoComplete="email" />
      <label style={lbl}>WhatsApp <span style={{ color: '#94a3b8', fontWeight: 400 }}>(opcional)</span></label>
      <input type="tel" value={d.whatsapp} onChange={set('whatsapp')} placeholder="10 dígitos" style={inp} autoComplete="tel" />
      {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 14px', color: '#991b1b', fontSize: 13, marginTop: 14 }}>{error}</div>}
      <button onClick={continuar} disabled={guardando}
        style={{ width: '100%', marginTop: 20, background: '#8B1A1A', color: '#fff', border: 'none', borderRadius: 10, padding: 14, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
        {guardando ? 'Guardando...' : 'Guardar y continuar →'}
      </button>
    </div>
  )
}

const chip = { background: '#f1f5f9', color: '#334155', borderRadius: 20, padding: '6px 14px', fontSize: 13, fontWeight: 600 }

function Field({ label, value, onChange, placeholder, type = 'text' }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 5 }}>{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 8, padding: '10px 12px', fontSize: 14, outline: 'none', color: '#1e293b' }} />
    </div>
  )
}
