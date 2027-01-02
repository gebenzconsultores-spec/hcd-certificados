import { contenidoCampus } from '../lib/campus'
import VisorProtegido, { pdfProtegido } from '../components/VisorProtegido.jsx'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fuenteVideo, marcarLeccion, duracionTexto } from '../lib/autogestivos'
import { misInscripciones, ESTADO_INSCRIPCION, TIPO_LECCION } from '../lib/campus'
import Presentacion from '../components/campus/Presentacion.jsx'
import Juego from '../components/campus/Juego.jsx'
import { resumenRuleta, diasRestantes } from '../lib/ruleta'
import './estudiante.css'

// Aula del curso autogestivo: temario a la izquierda, lección a la derecha.
// Lecciones completas: las entrega el servidor solo si la inscripción está pagada (api/campus.js).
// Mientras la función no exista, se leen como antes.
async function cargarLecciones(cursoId) {
  const r = await contenidoCampus('lecciones', cursoId)
  if (r.sin_servidor) {
    const d = await supabase.from('autogestivo_lecciones').select('*').eq('autogestivo_id', cursoId).order('orden').order('created_at')
    return { data: d.data || [], error: d.error }
  }
  if (r.sesion_vencida) return { data: [], servidor: true, ok: false }
  return { data: r.ok ? r.lecciones || [] : [], servidor: true, ok: !!r.ok }
}

export default function EstudianteAutogestivo() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [estudiante, setEstudiante] = useState(null)
  const [curso, setCurso] = useState(null)
  const [lecciones, setLecciones] = useState([])
  const [progreso, setProgreso] = useState({}) // leccion_id -> { respuesta }
  const [actualId, setActualId] = useState(null)
  const [bloqueo, setBloqueo] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [pagadoAt, setPagadoAt] = useState(null)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let est = null
    try { est = JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null') } catch (_) {}
    if (!est) { navigate(`/estudiante/acceso?siguiente=${encodeURIComponent(`/estudiante/curso/${id}`)}`); return }
    setEstudiante(est)
    ;(async () => {
      const [c, l, p, ins] = await Promise.all([
        supabase.from('autogestivos').select('*').eq('id', id).maybeSingle(),
        cargarLecciones(id),
        supabase.from('autogestivo_progreso').select('leccion_id, respuesta').eq('participante_id', est.id).eq('autogestivo_id', id),
        misInscripciones(est.id),
      ])
      if (c.error || !c.data || !c.data.activo) { setBloqueo({ texto: 'Este curso no está disponible.' }); return }
      const mia = ins.find(i => i.autogestivo_id === id)
      let acceso = mia?.estado === 'pagado'
      if (!acceso && c.data.solo_membresia) {
        const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
        const { data: mems } = await supabase.from('membresias_alumno').select('periodo_fin').eq('participante_id', est.id).eq('estado', 'activa')
        acceso = (mems || []).some(m => !m.periodo_fin || String(m.periodo_fin).slice(0, 10) >= hoy)
      }
      // El servidor tiene la última palabra: si no confirma el pago, no entrega el contenido
      if (acceso && l.servidor && !l.ok) {
        setCurso(c.data)
        setBloqueo({ texto: 'No pudimos confirmar tu acceso a este curso. Por seguridad, sal y vuelve a entrar con tu contraseña.', accion: { href: `/estudiante/acceso?siguiente=${encodeURIComponent(`/estudiante/curso/${id}`)}`, texto: 'Volver a entrar' } })
        return
      }
      if (!acceso) {
        setCurso(c.data)
        setBloqueo(mia
          ? { texto: `Tu inscripción está en estado: ${ESTADO_INSCRIPCION[mia.estado]?.etiqueta || mia.estado}. El curso se abre en cuanto se confirme tu pago.`, accion: { href: '/estudiante/dashboard', texto: 'Ver mi inscripción' } }
          : { texto: 'Aún no estás inscrito en este curso.', accion: { href: `/campus/${c.data.slug || c.data.id}`, texto: 'Ver el curso en el Campus' } })
        return
      }
      setCurso(c.data)
      setPagadoAt(mia?.estado === 'pagado' ? (mia.pagado_at || mia.created_at) : null)
      const lista = l.data || []
      setLecciones(lista)
      const mapa = {}
      for (const x of p.data || []) mapa[x.leccion_id] = { respuesta: x.respuesta }
      setProgreso(mapa)
      setActualId((lista.find(x => !mapa[x.id] && x.tipo !== 'examen') || lista[0] || {}).id || null)
    })()
  }, [id])

  const modulos = useMemo(() => {
    const m = []
    for (const l of lecciones) {
      const nombre = l.modulo || 'Lecciones'
      let g = m.find(x => x.nombre === nombre)
      if (!g) { g = { nombre, lecciones: [] }; m.push(g) }
      g.lecciones.push(l)
    }
    return m
  }, [lecciones])

  const requeridas = lecciones.filter(l => l.tipo !== 'examen')
  const hechas = requeridas.filter(l => progreso[l.id]).length
  const pct = requeridas.length ? Math.round((hechas / requeridas.length) * 100) : 0
  const listoParaExamen = requeridas.length > 0 && hechas >= requeridas.length
  const idx = lecciones.findIndex(l => l.id === actualId)
  const actual = lecciones[idx]
  const plazo = diasRestantes(pagadoAt, curso?.dias_para_terminar)

  async function completar(l, valor, respuesta) {
    if (!estudiante || guardando) return
    setGuardando(true)
    try {
      const antes = valor && !progreso[l.id] ? await resumenRuleta(estudiante.id) : null
      await marcarLeccion(estudiante.id, id, l.id, valor, respuesta)
      if (antes) {
        const despues = await resumenRuleta(estudiante.id)
        const ganadas = (despues?.saldo || 0) - (antes?.saldo || 0)
        if (ganadas > 0) { setAviso(`+${ganadas} ${ganadas === 1 ? 'ficha' : 'fichas'} para la ruleta de premios · llevas ${despues.saldo}`); setTimeout(() => setAviso(''), 5000) }
      }
      setProgreso(p => { const n = { ...p }; if (valor) n[l.id] = { respuesta: respuesta ?? p[l.id]?.respuesta } ; else delete n[l.id]; return n })
      if (valor && l.tipo !== 'caso' && idx < lecciones.length - 1) setActualId(lecciones[idx + 1].id)
    } catch (e) { alert('No se pudo guardar tu avance: ' + (e.message || '')) }
    finally { setGuardando(false) }
  }

  if (bloqueo) return (
    <div className="cr-fondo cr-claro est-centro">
      <div className="cr-vidrio-fuerte" style={{ padding: 28, maxWidth: 520, borderRadius: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h1 className="cr-titulo" style={{ fontSize: 24, margin: 0 }}>{curso?.titulo || 'Curso no disponible'}</h1>
        <p className="cr-suave" style={{ margin: 0 }}>{bloqueo.texto}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {bloqueo.accion && <a className="cr-btn" href={bloqueo.accion.href}>{bloqueo.accion.texto}</a>}
          <a className="cr-btn-sec" href="/estudiante/dashboard">Mi portal</a>
        </div>
      </div>
    </div>
  )
  if (!curso) return <div className="cr-fondo cr-claro est-centro"><span className="cr-suave">Cargando curso…</span></div>

  return (
    <div className="cr-fondo cr-claro">
      <header className="cr-header">
        <div className="est-contenedor" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 64, flexWrap: 'wrap' }}>
          <a href="/estudiante/dashboard" className="cr-btn-sec">← Mi portal</a>
          {plazo !== null && pct < 100 && <span className={`est-plazo${plazo <= 5 ? ' est-plazo-urge' : ''}`}>{plazo > 0 ? `Te quedan ${plazo} ${plazo === 1 ? 'día' : 'días'} para ganar fichas` : 'Plazo de fichas vencido'}</span>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 260px' }}>
            <div className="est-progreso-mini" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avance del curso"><span style={{ width: `${pct}%` }} /></div>
            <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>{pct}%</span>
          </div>
        </div>
      </header>

      <div className="est-contenedor est-reproductor">
        <aside className="est-temario cr-vidrio-fuerte" aria-label="Temario">
          <h1 className="cr-titulo" style={{ fontSize: 22, margin: '0 0 4px' }}>{curso.titulo}</h1>
          <p className="cr-suave" style={{ fontSize: 13, margin: '0 0 14px' }}>{hechas} de {requeridas.length} lecciones{curso.duracion_min ? ` · ${duracionTexto(curso.duracion_min)}` : ''}</p>
          {modulos.map(m => (
            <div key={m.nombre} style={{ marginBottom: 12 }}>
              <div className="est-modulo">{m.nombre}</div>
              <ol className="est-lecciones">
                {m.lecciones.map(l => {
                  const hecha = !!progreso[l.id]
                  return (
                    <li key={l.id}>
                      <button type="button" className="est-leccion" aria-current={l.id === actualId ? 'true' : undefined} onClick={() => setActualId(l.id)}>
                        <span className={`est-check${hecha ? ' est-check-ok' : ''}`} aria-hidden="true">{hecha ? '✓' : ''}</span>
                        <span style={{ minWidth: 0 }}>{l.titulo}<span className="cr-suave" style={{ fontSize: 12, display: 'block' }}>{TIPO_LECCION[l.tipo] || l.tipo}{l.duracion_min ? ` · ${duracionTexto(l.duracion_min)}` : ''}</span></span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
        </aside>

        <main className="est-leccion-vista" aria-live="polite">
          {aviso && <div className="est-ficha" role="status">{aviso}</div>}
          {!actual ? <div className="cr-vidrio-fuerte" style={{ padding: 28, borderRadius: 28 }}>Este curso todavía no tiene lecciones.</div> : (
            <article key={actual.id} className="est-entra">
              <div className="cr-suave" style={{ fontSize: 13, marginBottom: 4 }}>{actual.modulo || 'Lección'} · {TIPO_LECCION[actual.tipo] || actual.tipo}</div>
              <h2 className="cr-titulo" style={{ fontSize: 'clamp(24px,3vw,32px)', margin: '0 0 16px' }}>{actual.titulo}</h2>
              <Contenido l={actual} curso={curso} progreso={progreso[actual.id]} listoParaExamen={listoParaExamen} faltan={requeridas.length - hechas}
                guardando={guardando} onCompletar={(resp) => completar(actual, true, resp)} />
              <div className="est-navegacion">
                <button type="button" className="cr-btn-sec" disabled={idx <= 0} onClick={() => setActualId(lecciones[idx - 1].id)}>Anterior</button>
                {actual.tipo !== 'examen' && actual.tipo !== 'caso' && actual.tipo !== 'actividad' && (progreso[actual.id]
                  ? <button type="button" className="cr-btn-sec" disabled={guardando} onClick={() => completar(actual, false)}>Marcar como no vista</button>
                  : <button type="button" className="cr-btn" disabled={guardando} onClick={() => completar(actual, true)}>{idx < lecciones.length - 1 ? 'Completar y seguir' : 'Completar lección'}</button>)}
                <button type="button" className="cr-btn-sec" disabled={idx >= lecciones.length - 1} onClick={() => setActualId(lecciones[idx + 1].id)}>Siguiente</button>
              </div>
            </article>
          )}
        </main>
      </div>
    </div>
  )
}

// Manual de la lección: solo consulta en línea (visor protegido con marca de agua)
function BotonVisor({ leccion }) {
  const [abierto, setAbierto] = useState(false)
  let alumno = null
  try { alumno = JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null') } catch (_) {}
  return (
    <>
      <button type="button" className="cr-btn-sec" style={{ marginTop: 14 }} onClick={() => setAbierto(true)}>📘 Consultar manual</button>
      {abierto && <VisorProtegido titulo={leccion.titulo} alumno={alumno} cargar={() => pdfProtegido({ accion: 'archivo', leccion_id: leccion.id })} onCerrar={() => setAbierto(false)} />}
    </>
  )
}

function Contenido({ l, curso, progreso, listoParaExamen, faltan, guardando, onCompletar }) {
  const [texto, setTexto] = useState(progreso?.respuesta || '')
  useEffect(() => { setTexto(progreso?.respuesta || '') }, [l.id])

  if (l.tipo === 'examen') return (
    <div className="est-contenido cr-vidrio-fuerte est-examen">
      <p style={{ margin: 0 }}>{l.contenido || 'Presenta el examen final para obtener tu constancia.'}</p>
      {!curso.curso_id ? <p className="cr-suave" style={{ margin: 0 }}>El examen de este curso se está preparando. Te avisaremos cuando esté listo.</p>
        : listoParaExamen ? <a className="cr-btn" href={`/examen/${curso.curso_id}?autogestivo=${curso.id}`}>Presentar examen final</a>
        : <p className="cr-suave" style={{ margin: 0 }}>Completa las {faltan} {faltan === 1 ? 'lección que falta' : 'lecciones que faltan'} para habilitar el examen.</p>}
    </div>
  )

  const video = l.video_url ? <Video url={l.video_url} titulo={l.titulo} /> : (l.tipo === 'video' ? <div className="est-video est-video-vacio">El video de esta lección estará disponible muy pronto.</div> : null)
  const material = l.visor ? <BotonVisor leccion={l} />
    : l.archivo_url ? <a className="cr-btn-sec" href={l.archivo_url} target="_blank" rel="noopener noreferrer" style={{ marginTop: 14 }}>{l.tipo === 'archivo' ? 'Descargar material' : /\.xlsx?$/i.test(l.archivo_url) ? 'Descargar formato (Excel)' : 'Descargar material'}</a>
    : l.tipo === 'archivo' ? <p className="cr-suave" style={{ marginTop: 14 }}>El archivo estará disponible muy pronto.</p> : null

  const juego = l.juego?.tipo ? <Juego juego={l.juego} /> : null

  if (l.tipo === 'presentacion') return (
    <>
      <Presentacion diapositivas={l.diapositivas || []} audioLeccion={l.audio_url} titulo={l.titulo} />
      {l.contenido && <div className="est-contenido cr-vidrio-fuerte"><TextoConLigas texto={l.contenido} /></div>}
      {video}
      {material}
      {juego}
    </>
  )

  if (l.tipo === 'caso' && Array.isArray(l.opciones) && l.opciones.length) return (
    <CasoDecision l={l} progreso={progreso} guardando={guardando} onCompletar={onCompletar} video={video} material={material} />
  )

  if (l.tipo === 'caso') {
    const enviado = !!progreso
    return (
      <>
        {video}
        <div className="est-contenido cr-vidrio-fuerte"><strong>Planteamiento</strong><br /><TextoConLigas texto={l.contenido} /></div>
        {material}
        <div className="est-contenido cr-vidrio-fuerte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label htmlFor="caso-resp" style={{ fontWeight: 700 }}>Tu solución</label>
          <textarea id="caso-resp" className="cr-campo" rows={6} style={{ padding: 14, lineHeight: 1.5 }} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escribe tu análisis y las acciones que tomarías." />
          <button type="button" className="cr-btn" style={{ alignSelf: 'flex-start' }} disabled={guardando || texto.trim().length < 20} onClick={() => onCompletar(texto.trim())}>{enviado ? 'Actualizar mi solución' : 'Enviar y ver la resolución'}</button>
          {texto.trim().length < 20 && !enviado && <span className="cr-suave" style={{ fontSize: 13 }}>Escribe al menos un par de líneas para ver la resolución.</span>}
        </div>
        {enviado && l.resolucion && (
          <div className="est-contenido est-resolucion"><strong>Resolución del caso</strong><br /><TextoConLigas texto={l.resolucion} /></div>
        )}
      </>
    )
  }

  if (l.tipo === 'actividad') {
    const hecha = !!progreso
    return (
      <>
        {video}
        {l.contenido && <div className="est-contenido cr-vidrio-fuerte"><strong>Instrucciones</strong><br /><TextoConLigas texto={l.contenido} /></div>}
        {material}
        <div className="est-contenido cr-vidrio-fuerte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label htmlFor="act-resp" style={{ fontWeight: 700 }}>Tus resultados o conclusiones</label>
          <textarea id="act-resp" className="cr-campo" rows={4} style={{ padding: 14, lineHeight: 1.5 }} value={texto} onChange={e => setTexto(e.target.value)} />
          <button type="button" className="cr-btn" style={{ alignSelf: 'flex-start' }} disabled={guardando} onClick={() => onCompletar(texto.trim())}>{hecha ? 'Guardar cambios' : 'Marcar actividad como hecha'}</button>
        </div>
      </>
    )
  }

  return (
    <>
      {video}
      {l.contenido && <div className="est-contenido cr-vidrio-fuerte"><TextoConLigas texto={l.contenido} /></div>}
      {material}
      {juego}
    </>
  )
}

// Caso con opciones de decisión: el alumno elige, ve la retroalimentación y después la resolución completa.
function CasoDecision({ l, progreso, guardando, onCompletar, video, material }) {
  const previa = (() => { try { return JSON.parse(progreso?.respuesta || 'null') } catch (_) { return null } })()
  const [elegida, setElegida] = useState(previa?.opcion ?? null)
  const [porque, setPorque] = useState(previa?.porque || '')
  const enviado = !!progreso
  const op = elegida !== null ? l.opciones[elegida] : null
  return (
    <>
      {video}
      <div className="est-contenido cr-vidrio-fuerte"><strong>Planteamiento</strong><br /><TextoConLigas texto={l.contenido} /></div>
      {material}
      <div className="est-contenido cr-vidrio-fuerte" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong>¿Qué decisión tomas?</strong>
        <div className="cs-opciones" role="radiogroup" aria-label="Opciones de decisión">
          {l.opciones.map((o, i) => {
            const estado = !enviado ? '' : o.correcta ? 'jg-bien' : i === elegida ? 'jg-mal' : 'jg-apagada'
            return (
              <button key={i} type="button" role="radio" aria-checked={elegida === i} className={`jg-opcion ${estado}`} disabled={enviado}
                style={elegida === i && !enviado ? { borderColor: '#8B1A1A', background: '#f6eef0' } : undefined} onClick={() => setElegida(i)}>
                <span>{String.fromCharCode(65 + i)}</span>{o.texto}
              </button>
            )
          })}
        </div>
        {!enviado && <>
          <label htmlFor="cs-porque" className="cr-suave" style={{ fontSize: 14 }}>¿Por qué? (opcional)</label>
          <textarea id="cs-porque" className="cr-campo" rows={3} style={{ padding: 12 }} value={porque} onChange={e => setPorque(e.target.value)} />
          <button type="button" className="cr-btn" style={{ alignSelf: 'flex-start' }} disabled={elegida === null || guardando} onClick={() => onCompletar(JSON.stringify({ opcion: elegida, porque: porque.trim(), correcta: !!op?.correcta }))}>Confirmar mi decisión</button>
        </>}
        {enviado && op && <div className="cs-retro" style={{ background: op.correcta ? '#e5f5ef' : '#fbe8e6' }}><strong>{op.correcta ? 'Buena decisión.' : 'Esta no era la mejor opción.'}</strong> {op.retro}</div>}
      </div>
      {enviado && l.resolucion && <div className="est-contenido est-resolucion"><strong>Resolución del caso</strong><br /><TextoConLigas texto={l.resolucion} /></div>}
    </>
  )
}

// Convierte las URLs y rutas /campus/... del texto en ligas que se pueden abrir
export function TextoConLigas({ texto }) {
  const partes = String(texto || '').split(/(https?:\/\/[^\s)]+|\/campus\/[^\s)]+)/g)
  return partes.map((p, i) => /^(https?:\/\/|\/campus\/)/.test(p)
    ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" style={{ color: '#8B1A1A', fontWeight: 600, overflowWrap: 'anywhere' }}>{p.startsWith('/campus/') ? p.split('/').pop() : p.replace(/^https?:\/\/(www\.)?/, '')}</a>
    : p)
}

function Video({ url, titulo }) {
  const f = fuenteVideo(url)
  if (!f) return null
  if (f.tipo === 'iframe') return (
    <div className="est-video"><iframe src={f.src} title={titulo} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>
  )
  if (f.tipo === 'archivo') return <div className="est-video"><video src={f.src} controls preload="metadata" controlsList="nodownload" /></div>
  return <a className="cr-btn" href={f.src} target="_blank" rel="noopener noreferrer">Abrir el video</a>
}
