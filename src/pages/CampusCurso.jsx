import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PantallaCristal, IconoCerrar } from '../components/Cristal.jsx'
import { ModalInscripcion } from '../components/Inscripcion.jsx'
import { cursoCampus, dinero, sesionEstudiante, misInscripciones, TIPO_LECCION, ESTADO_INSCRIPCION, guardarRef } from '../lib/campus'
import { duracionTexto, fuenteVideo } from '../lib/autogestivos'
import Presentacion from '../components/campus/Presentacion.jsx'
import PortadaCurso from '../components/campus/PortadaCurso.jsx'
import './campus.css'

// Ficha pública del curso: temario, clases de muestra y compra.
export default function CampusCurso() {
  const { slug } = useParams()
  const [curso, setCurso] = useState(undefined)
  const [error, setError] = useState('')
  const [inscribiendo, setInscribiendo] = useState(false)
  const [muestra, setMuestra] = useState(null)
  const [miInscripcion, setMiInscripcion] = useState(null)
  const sesion = sesionEstudiante()

  useEffect(() => { guardarRef() }, [])
  useEffect(() => {
    cursoCampus(slug).then(c => {
      setCurso(c)
      if (c) document.title = `${c.titulo} · Campus HCD`
      if (c && sesion?.id) misInscripciones(sesion.id).then(l => setMiInscripcion(l.find(i => i.autogestivo_id === c.id) || null))
    }).catch(e => { setError(e.message); setCurso(null) })
  }, [slug])

  const modulos = useMemo(() => {
    const m = []
    for (const l of curso?.lecciones || []) {
      const nombre = l.modulo || 'Contenido'
      let g = m.find(x => x.nombre === nombre)
      if (!g) { g = { nombre, lecciones: [], minutos: 0 }; m.push(g) }
      g.lecciones.push(l); g.minutos += Number(l.duracion_min) || 0
    }
    return m
  }, [curso])

  if (curso === undefined) return <PantallaCristal subtitulo="Campus"><div className="cr-suave">Cargando curso…</div></PantallaCristal>
  if (!curso) return (
    <PantallaCristal subtitulo="Campus">
      <div className="cr-vidrio-fuerte" style={{ padding: 28, borderRadius: 28, maxWidth: 480 }}>
        <h1 className="cr-titulo" style={{ fontSize: 24, margin: '0 0 8px' }}>Curso no disponible</h1>
        <p className="cr-suave">{error || 'Este curso no existe o todavía no está publicado.'}</p>
        <a href="/campus" className="cr-btn">Ver todos los cursos</a>
      </div>
    </PantallaCristal>
  )

  const cuenta = t => (curso.lecciones || []).filter(l => l.tipo === t).length
  const minutos = curso.duracion_min || (curso.lecciones || []).reduce((s, l) => s + (Number(l.duracion_min) || 0), 0)
  const enVenta = curso.precio !== null && curso.precio !== undefined
  const tieneAcceso = miInscripcion?.estado === 'pagado'
  const incluye = [
    cuenta('presentacion') && `${cuenta('presentacion')} ${cuenta('presentacion') === 1 ? 'presentación narrada' : 'presentaciones narradas'} con juegos de repaso`,
    cuenta('video') && `${cuenta('video')} clases en video`,
    cuenta('archivo') && `${cuenta('archivo')} ${cuenta('archivo') === 1 ? 'manual descargable' : 'manuales descargables'}`,
    cuenta('lectura') && `${cuenta('lectura')} lecturas`,
    cuenta('actividad') && `${cuenta('actividad')} ${cuenta('actividad') === 1 ? 'actividad práctica' : 'actividades prácticas'}`,
    cuenta('caso') && 'Caso real con resolución final',
    cuenta('examen') && 'Examen final',
    'Constancia con folio y código QR',
    'Acceso en línea a tu ritmo',
  ].filter(Boolean)

  return (
    <PantallaCristal subtitulo="Campus" extraDerecha={<a href="/campus" className="cr-btn-sec" style={{ borderRadius: 999 }}>Todos los cursos</a>}>
      <div className="campus campus-ficha">
        <div className="ficha-columnas">
          <div className="ficha-principal">
            <section className="ficha-hero">
              {curso.nivel && <span className="cr-chip">{curso.nivel}</span>}
              <h1 className="cr-titulo ficha-h1" style={{ fontSize: curso.titulo.length > 60 ? 'clamp(26px,3.2vw,36px)' : curso.titulo.length > 34 ? 'clamp(28px,3.8vw,42px)' : 'clamp(32px,4.6vw,50px)', margin: '10px 0 0' }}>{curso.titulo}</h1>
              {curso.subtitulo && <p className="ficha-subtitulo">{curso.subtitulo}</p>}
              <div className="campus-meta" style={{ fontSize: 15 }}>
                <span>{(curso.lecciones || []).length} lecciones</span>
                {minutos ? <span>{duracionTexto(minutos)} de contenido</span> : null}
                {curso.instructor && <span>Imparte: {curso.instructor}</span>}
              </div>
            </section>

            {curso.que_aprenderas?.length > 0 && (
              <section className="ficha-bloque cr-vidrio-fuerte">
                <h2 className="cr-titulo ficha-h2">Lo que aprenderás</h2>
                <ul className="ficha-aprender">{curso.que_aprenderas.slice(0, 6).map((t, i) => <li key={i}>{t}</li>)}</ul>
                {curso.que_aprenderas.length > 6 && (
                  <details className="ficha-mas"><summary>Ver {curso.que_aprenderas.length - 6} más</summary>
                    <ul className="ficha-aprender">{curso.que_aprenderas.slice(6).map((t, i) => <li key={i}>{t}</li>)}</ul>
                  </details>
                )}
              </section>
            )}

            {curso.descripcion && (
              <section className="ficha-bloque">
                <h2 className="cr-titulo ficha-h2">Sobre el curso</h2>
                <TextoPlegable texto={curso.descripcion} />
              </section>
            )}

            <section className="ficha-bloque">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <h2 className="cr-titulo ficha-h2">Temario</h2>
                <span className="cr-suave" style={{ fontSize: 14 }}>{modulos.length} módulos · {(curso.lecciones || []).length} lecciones</span>
              </div>
              <div className="ficha-temario">
                {modulos.map((m, i) => (
                  <details key={m.nombre} className="ficha-modulo cr-vidrio-fuerte" open={i === 0}>
                    <summary><span>{m.nombre}</span><span className="cr-suave">{m.lecciones.length} lecciones{m.minutos ? ` · ${duracionTexto(m.minutos)}` : ''}</span></summary>
                    <ol>
                      {m.lecciones.map(l => (
                        <li key={l.id}>
                          <span className="ficha-tipo">{TIPO_LECCION[l.tipo] || l.tipo}</span>
                          <span className="ficha-leccion-titulo">{l.titulo}</span>
                          {l.vista_previa
                            ? <button type="button" className="ficha-muestra" onClick={() => setMuestra(l)}>Ver gratis</button>
                            : <span className="cr-suave ficha-dur">{l.duracion_min ? `${l.duracion_min} min` : ''}</span>}
                        </li>
                      ))}
                    </ol>
                  </details>
                ))}
              </div>
            </section>

            {(curso.dirigido_a || curso.requisitos) && (
              <section className="ficha-bloque ficha-plegables">
                {curso.dirigido_a && <details className="ficha-modulo cr-vidrio-fuerte"><summary><span>¿Para quién es?</span></summary><p className="ficha-texto">{curso.dirigido_a}</p></details>}
                {curso.requisitos && <details className="ficha-modulo cr-vidrio-fuerte"><summary><span>Requisitos</span></summary><p className="ficha-texto">{curso.requisitos}</p></details>}
              </section>
            )}
          </div>

          <aside className="ficha-compra cr-vidrio-fuerte" aria-label="Inscripción">
            <PortadaCurso curso={curso} nivel={false} />
            <div className="ficha-compra-cuerpo">
              <div className="ficha-precio">
                {!enVenta ? <strong>Próximamente</strong> : Number(curso.precio) === 0 ? <strong>Gratis</strong> : <strong>{dinero(curso.precio)}</strong>}
                {enVenta && curso.precio_antes > curso.precio && <s className="cr-suave">{dinero(curso.precio_antes)}</s>}
                {enVenta && Number(curso.precio) > 0 && <span className="cr-suave" style={{ fontSize: 13 }}>MXN</span>}
              </div>
              {tieneAcceso ? <a className="cr-btn" href={`/estudiante/curso/${curso.id}`}>Ir al curso</a>
                : miInscripcion ? <>
                    <span className="ficha-estado" style={{ background: ESTADO_INSCRIPCION[miInscripcion.estado]?.fondo, color: ESTADO_INSCRIPCION[miInscripcion.estado]?.color }}>{ESTADO_INSCRIPCION[miInscripcion.estado]?.etiqueta}</span>
                    <a className="cr-btn" href="/estudiante/dashboard">Ver en mi portal</a>
                  </>
                : enVenta ? <button type="button" className="cr-btn" onClick={() => setInscribiendo(true)}>Inscribirme</button>
                : <a className="cr-btn-sec" target="_blank" rel="noopener noreferrer" href={`https://wa.me/522223549353?text=${encodeURIComponent('Hola, avísenme cuando abra el curso ' + curso.titulo + ' del Campus.')}`}>Avísame cuando abra</a>}
              <ul className="ficha-incluye">{incluye.map(t => <li key={t}>{t}</li>)}</ul>
            </div>
          </aside>
        </div>
      </div>
      {inscribiendo && <ModalInscripcion curso={curso} onCerrar={() => setInscribiendo(false)} />}
      {muestra && <ModalMuestra leccion={muestra} onCerrar={() => setMuestra(null)} />}
    </PantallaCristal>
  )
}

// Textos largos: se muestran los primeros renglones y el resto en "Leer más"
function TextoPlegable({ texto }) {
  const t = String(texto || '')
  if (t.length <= 320) return <p className="ficha-texto">{t}</p>
  const corte = t.lastIndexOf(' ', 300)
  return (
    <details className="ficha-leer">
      <summary><p className="ficha-texto">{t.slice(0, corte)}… <span className="ficha-leer-mas">Leer más</span></p></summary>
      <p className="ficha-texto">{t}</p>
    </details>
  )
}

function ModalMuestra({ leccion, onCerrar }) {
  const f = fuenteVideo(leccion.video_url)
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  return (
    <div className="ins-velo" role="dialog" aria-modal="true" aria-label={`Clase de muestra: ${leccion.titulo}`} onClick={onCerrar}>
      <div className="ins-caja cr-claro" style={{ width: 'min(860px, 100%)' }} onClick={e => e.stopPropagation()}>
        <button type="button" className="ins-cerrar" onClick={onCerrar} aria-label="Cerrar"><IconoCerrar /></button>
        <div className="cr-suave" style={{ fontSize: 13 }}>Clase de muestra</div>
        <h2 className="cr-titulo" style={{ fontSize: 22, margin: '2px 50px 14px 0' }}>{leccion.titulo}</h2>
        {leccion.tipo === 'presentacion' && leccion.diapositivas?.length ? <Presentacion diapositivas={leccion.diapositivas} audioLeccion={leccion.audio_url} titulo={leccion.titulo} /> : null}
        {f?.tipo === 'iframe' && <div className="ficha-video"><iframe src={f.src} title={leccion.titulo} allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen /></div>}
        {f?.tipo === 'archivo' && <div className="ficha-video"><video src={f.src} controls preload="metadata" /></div>}
        {!f && leccion.tipo !== 'presentacion' && <div className="ficha-video ficha-video-vacio">El video de esta clase estará disponible muy pronto.</div>}
        {leccion.contenido && <p className="ficha-texto" style={{ marginTop: 14 }}>{leccion.contenido}</p>}
      </div>
    </div>
  )
}
