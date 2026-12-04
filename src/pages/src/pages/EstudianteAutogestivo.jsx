import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fuenteVideo, marcarLeccion, duracionTexto } from '../lib/autogestivos'
import './estudiante.css'

// Reproductor de un curso autogestivo: módulos y lecciones a la izquierda, lección a la derecha.
export default function EstudianteAutogestivo() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [estudiante, setEstudiante] = useState(null)
  const [curso, setCurso] = useState(null)
  const [lecciones, setLecciones] = useState([])
  const [hechas, setHechas] = useState(() => new Set())
  const [actualId, setActualId] = useState(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    let est = null
    try { est = JSON.parse(sessionStorage.getItem('estudiante_portal') || 'null') } catch (_) {}
    if (!est) { navigate('/estudiante/acceso'); return }
    setEstudiante(est)
    ;(async () => {
      const [c, l, p] = await Promise.all([
        supabase.from('autogestivos').select('*').eq('id', id).maybeSingle(),
        supabase.from('autogestivo_lecciones').select('*').eq('autogestivo_id', id).order('orden').order('created_at'),
        supabase.from('autogestivo_progreso').select('leccion_id').eq('participante_id', est.id).eq('autogestivo_id', id),
      ])
      if (c.error || !c.data || !c.data.activo) { setError('Este curso no está disponible.'); return }
      if (c.data.solo_membresia) {
        const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
        const { data: mems } = await supabase.from('membresias_alumno').select('periodo_fin').eq('participante_id', est.id).eq('estado', 'activa')
        const vigente = (mems || []).some(m => !m.periodo_fin || String(m.periodo_fin).slice(0, 10) >= hoy)
        if (!vigente) { setError('Este curso está incluido en las membresías. Actívala en la pestaña Recompensas y Membresía.'); return }
      }
      setCurso(c.data)
      const lista = l.data || []
      setLecciones(lista)
      const set = new Set((p.data || []).map(x => x.leccion_id))
      setHechas(set)
      setActualId((lista.find(x => !set.has(x.id)) || lista[0] || {}).id || null)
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

  const idx = lecciones.findIndex(l => l.id === actualId)
  const actual = lecciones[idx]
  const total = lecciones.length
  const pct = total ? Math.round((hechas.size / total) * 100) : 0
  const terminado = total > 0 && hechas.size >= total

  async function alternarHecha(l, valor) {
    if (!estudiante || guardando) return
    setGuardando(true)
    try {
      await marcarLeccion(estudiante.id, id, l.id, valor)
      setHechas(h => { const n = new Set(h); valor ? n.add(l.id) : n.delete(l.id); return n })
      if (valor && idx < total - 1) setActualId(lecciones[idx + 1].id)
    } catch (e) { alert('No se pudo guardar tu avance: ' + (e.message || '')) }
    finally { setGuardando(false) }
  }

  if (error) return (
    <div className="cr-fondo cr-claro est-centro">
      <div className="cr-vidrio-fuerte" style={{ padding: 28, maxWidth: 480, borderRadius: 28 }}>
        <h1 className="cr-titulo" style={{ fontSize: 24, margin: '0 0 8px' }}>No disponible</h1>
        <p className="cr-suave" style={{ margin: '0 0 16px' }}>{error}</p>
        <a className="cr-btn" href="/estudiante/dashboard">Volver a mi panel</a>
      </div>
    </div>
  )
  if (!curso) return <div className="cr-fondo cr-claro est-centro"><span className="cr-suave">Cargando curso…</span></div>

  return (
    <div className="cr-fondo cr-claro">
      <header className="cr-header">
        <div className="est-contenedor" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 64, flexWrap: 'wrap' }}>
          <a href="/estudiante/dashboard" className="cr-btn-sec">← Mi panel</a>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 260px' }}>
            <div className="est-progreso-mini" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avance del curso"><span style={{ width: `${pct}%` }} /></div>
            <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>{pct}%</span>
          </div>
        </div>
      </header>

      <div className="est-contenedor est-reproductor">
        <aside className="est-temario cr-vidrio-fuerte" aria-label="Temario">
          <h1 className="cr-titulo" style={{ fontSize: 22, margin: '0 0 4px' }}>{curso.titulo}</h1>
          <p className="cr-suave" style={{ fontSize: 13, margin: '0 0 14px' }}>{hechas.size} de {total} lecciones{curso.duracion_min ? ` · ${duracionTexto(curso.duracion_min)}` : ''}</p>
          {modulos.map(m => (
            <div key={m.nombre} style={{ marginBottom: 12 }}>
              <div className="est-modulo">{m.nombre}</div>
              <ol className="est-lecciones">
                {m.lecciones.map(l => {
                  const hecha = hechas.has(l.id)
                  return (
                    <li key={l.id}>
                      <button type="button" className="est-leccion" aria-current={l.id === actualId ? 'true' : undefined} onClick={() => setActualId(l.id)}>
                        <span className={`est-check${hecha ? ' est-check-ok' : ''}`} aria-hidden="true">{hecha ? '✓' : ''}</span>
                        <span style={{ minWidth: 0 }}>{l.titulo}{l.duracion_min ? <span className="cr-suave" style={{ fontSize: 12 }}> · {duracionTexto(l.duracion_min)}</span> : null}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
          {terminado && curso.curso_id && (
            <a className="cr-btn" style={{ width: '100%', marginTop: 6 }} href={`/examen/${curso.curso_id}?autogestivo=${curso.id}`}>Presentar examen final</a>
          )}
          {terminado && !curso.curso_id && <p style={{ fontWeight: 700, margin: '6px 0 0' }}>¡Terminaste el curso!</p>}
        </aside>

        <main className="est-leccion-vista" aria-live="polite">
          {!actual ? <div className="cr-vidrio-fuerte" style={{ padding: 28, borderRadius: 28 }}>Este curso todavía no tiene lecciones.</div> : (
            <article key={actual.id} className="est-entra">
              <div className="cr-suave" style={{ fontSize: 13, marginBottom: 4 }}>{actual.modulo || 'Lección'} · {idx + 1} de {total}</div>
              <h2 className="cr-titulo" style={{ fontSize: 'clamp(24px,3vw,32px)', margin: '0 0 16px' }}>{actual.titulo}</h2>
              <Video url={actual.video_url} titulo={actual.titulo} />
              {actual.contenido && <div className="est-contenido cr-vidrio-fuerte">{actual.contenido}</div>}
              {actual.archivo_url && <a className="cr-btn-sec" href={actual.archivo_url} target="_blank" rel="noopener noreferrer" style={{ marginTop: 14 }}>Descargar material</a>}
              <div className="est-navegacion">
                <button type="button" className="cr-btn-sec" disabled={idx <= 0} onClick={() => setActualId(lecciones[idx - 1].id)}>Anterior</button>
                {hechas.has(actual.id)
                  ? <button type="button" className="cr-btn-sec" disabled={guardando} onClick={() => alternarHecha(actual, false)}>Marcar como no vista</button>
                  : <button type="button" className="cr-btn" disabled={guardando} onClick={() => alternarHecha(actual, true)}>{idx < total - 1 ? 'Completar y seguir' : 'Completar lección'}</button>}
                <button type="button" className="cr-btn-sec" disabled={idx >= total - 1} onClick={() => setActualId(lecciones[idx + 1].id)}>Siguiente</button>
              </div>
            </article>
          )}
        </main>
      </div>
    </div>
  )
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
