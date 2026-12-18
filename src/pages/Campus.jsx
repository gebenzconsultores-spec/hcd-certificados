import { useEffect, useMemo, useState } from 'react'
import { PantallaCristal } from '../components/Cristal.jsx'
import { catalogoCampus, dinero, sesionEstudiante, guardarRef } from '../lib/campus'
import { duracionTexto } from '../lib/autogestivos'
import './campus.css'

// Campus autogestivo: catálogo público de cursos en video.
export default function Campus() {
  const [cursos, setCursos] = useState(null)
  const [error, setError] = useState('')
  const [busca, setBusca] = useState('')
  const [nivel, setNivel] = useState('todos')
  const sesion = sesionEstudiante()

  useEffect(() => { guardarRef() }, [])
  useEffect(() => { catalogoCampus().then(setCursos).catch(e => { setError(e.message); setCursos([]) }) }, [])

  const filtrados = useMemo(() => {
    const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const q = n(busca.trim())
    return (cursos || []).filter(c => (nivel === 'todos' || c.nivel === nivel) && (!q || n(`${c.titulo} ${c.subtitulo || ''} ${c.descripcion || ''}`).includes(q)))
  }, [cursos, busca, nivel])
  const niveles = [...new Set((cursos || []).map(c => c.nivel).filter(Boolean))]

  return (
    <PantallaCristal subtitulo="Campus"
      extraDerecha={<a href={sesion ? '/estudiante/dashboard' : '/estudiante/acceso'} className="cr-btn-sec" style={{ borderRadius: 999 }}>{sesion ? 'Mi portal' : 'Entrar'}</a>}>
      <div className="campus">
        <section className="campus-hero cr-vidrio">
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <h1 className="cr-titulo" style={{ fontSize: 'clamp(34px,5vw,54px)', margin: 0 }}>Aprende a tu ritmo con el Campus HCD</h1>
            <p className="cr-suave" style={{ fontSize: 17, lineHeight: 1.55, margin: '12px 0 0', maxWidth: 620 }}>
              Cursos en video de Core Tools, AMEF, MSA, R&R y TISAX, con manuales, actividades, un caso real resuelto y examen final con constancia verificable.
            </p>
          </div>
          <div className="campus-cifras">
            <div><strong>{cursos ? cursos.length : '—'}</strong><span>cursos</span></div>
            <div><strong>24/7</strong><span>acceso en línea</span></div>
            <div><strong>QR</strong><span>constancia verificable</span></div>
          </div>
        </section>

        <section aria-labelledby="campus-cat">
          <div className="campus-cabeza">
            <h2 id="campus-cat" className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>Cursos disponibles</h2>
            <div className="campus-filtros">
              <label className="campus-oculto" htmlFor="campus-busca">Buscar curso</label>
              <input id="campus-busca" className="cr-campo" placeholder="Buscar: AMEF, MSA, TISAX…" value={busca} onChange={e => setBusca(e.target.value)} />
              {niveles.length > 1 && (
                <select className="cr-campo" aria-label="Nivel" value={nivel} onChange={e => setNivel(e.target.value)} style={{ maxWidth: 200 }}>
                  <option value="todos">Todos los niveles</option>
                  {niveles.map(n => <option key={n}>{n}</option>)}
                </select>
              )}
            </div>
          </div>
          {error && <div className="cr-aviso-error" role="alert">{error}</div>}
          {cursos === null ? <div className="campus-rejilla">{[0, 1, 2].map(i => <div key={i} className="campus-esqueleto" />)}</div>
            : !filtrados.length && !error ? <div className="cr-vidrio campus-vacio">{busca ? `No encontramos cursos con “${busca}”.` : 'Muy pronto publicaremos los primeros cursos.'}</div>
            : (
              <div className="campus-rejilla">
                {filtrados.map(c => <TarjetaCurso key={c.id} c={c} />)}
              </div>
            )}
        </section>

        <section className="campus-como cr-vidrio" aria-labelledby="campus-como">
          <h2 id="campus-como" className="cr-titulo" style={{ fontSize: 24, margin: 0 }}>Cómo funciona</h2>
          <ol>
            <li><strong>Revisa el temario</strong><span>Sin registrarte puedes ver el contenido y las clases de muestra.</span></li>
            <li><strong>Inscríbete con tu correo</strong><span>Paga por transferencia y sube tu comprobante, o usa tu código de promoción.</span></li>
            <li><strong>Estudia a tu ritmo</strong><span>Videos, manuales, actividades y un caso con su resolución.</span></li>
            <li><strong>Obtén tu constancia</strong><span>Al aprobar el examen final recibes tu constancia con folio y QR.</span></li>
          </ol>
        </section>
      </div>
    </PantallaCristal>
  )
}

function TarjetaCurso({ c }) {
  const lecciones = (c.lecciones || []).length
  const ruta = `/campus/${c.slug || c.id}`
  return (
    <a href={ruta} className="campus-tarjeta cr-vidrio-fuerte">
      <div className="campus-portada" style={c.imagen_url ? { backgroundImage: `url("${encodeURI(c.imagen_url)}")` } : undefined}>
        {!c.imagen_url && <span aria-hidden="true">{c.titulo}</span>}
        {c.nivel && <span className="campus-etiqueta">{c.nivel}</span>}
      </div>
      <div className="campus-tarjeta-cuerpo">
        <h3 className={c.imagen_url ? 'campus-tarjeta-titulo' : 'campus-oculto'}>{c.titulo}</h3>
        {c.subtitulo && <p className="cr-suave campus-sub">{c.subtitulo}</p>}
        <div className="campus-meta">
          <span>{lecciones} {lecciones === 1 ? 'lección' : 'lecciones'}</span>
          {c.duracion_min ? <span>{duracionTexto(c.duracion_min)}</span> : null}
          {c.inscritos > 0 && <span>{c.inscritos} {c.inscritos === 1 ? 'alumno' : 'alumnos'}</span>}
        </div>
        <div className="campus-precio">
          {c.precio === null || c.precio === undefined ? <strong className="campus-proximamente">Próximamente</strong>
            : Number(c.precio) === 0 ? <strong>Gratis</strong>
            : <><strong>{dinero(c.precio)}</strong>{c.precio_antes > c.precio && <s className="cr-suave">{dinero(c.precio_antes)}</s>}</>}
          <span className="campus-ver">Ver curso</span>
        </div>
      </div>
    </a>
  )
}
