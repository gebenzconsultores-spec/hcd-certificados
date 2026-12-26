import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { crearCursoConIA, cupoCursosIA, JUEGOS } from '../../lib/campusIA'

// "Crear curso con IA": el consultor sube sus documentos y la IA arma el curso completo como borrador.
export default function GeneradorIA({ onCerrar, onCreado }) {
  const [archivos, setArchivos] = useState([])
  const [f, setF] = useState({ titulo: '', horas: '3', nivel: 'Intermedio', publico: '', dias: '30', web: false, consulta: '', caso: true, adjuntarExcel: true, juegos: Object.keys(JUEGOS) })
  const [avance, setAvance] = useState(null)
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState(null)
  const [arrastre, setArrastre] = useState(false)
  const entrada = useRef(null)
  const [cupo, setCupo] = useState(null)
  useEffect(() => { cupoCursosIA().then(setCupo) }, [])
  const sinCupo = !!cupo && cupo.usados >= cupo.limite
  const c = k => v => setF(p => ({ ...p, [k]: v }))
  const trabajando = !!avance && !resultado && !error

  function agregar(lista) {
    const nuevos = [...lista].filter(a => /\.(pdf|docx|txt|md|xlsx|xls|csv)$/i.test(a.name))
    if (nuevos.length < lista.length) setError('Solo se aceptan PDF, Word (.docx), Excel (.xlsx, .csv) y texto.')
    else setError('')
    setArchivos(a => [...a, ...nuevos].slice(0, 6))
  }
  const alternarJuego = j => setF(p => ({ ...p, juegos: p.juegos.includes(j) ? p.juegos.filter(x => x !== j) : [...p.juegos, j] }))

  async function crear(e) {
    e.preventDefault()
    if (!archivos.length) { setError('Sube al menos un documento del curso.'); return }
    setError(''); setResultado(null); setAvance({ etapa: 'Preparando…', pct: 1 })
    try {
      const r = await crearCursoConIA({
        archivos, titulo: f.titulo.trim(), horas: Number(f.horas) || 2, nivel: f.nivel, publico: f.publico.trim(),
        web: { activo: f.web, consulta: f.consulta.trim() }, juegos: f.juegos, caso: f.caso, adjuntarExcel: f.adjuntarExcel, diasParaTerminar: Number(f.dias) || 30,
      }, setAvance)
      setResultado(r)
    } catch (err) { setError(err.message || 'No se pudo crear el curso.') }
  }

  return createPortal(
    <div className="aa-modal cr-claro" role="dialog" aria-modal="true" aria-label="Crear curso con IA" onClick={() => !trabajando && onCerrar()}>
      <form className="aa-modal-caja cr-claro ia-caja" onClick={e => e.stopPropagation()} onSubmit={crear}>
        <div className="ia-cabeza">
          <span className="ia-chip">Diseñador con IA</span>
          <h2 className="cr-titulo" style={{ fontSize: 24, margin: '6px 0 4px' }}>Crear curso desde tus documentos</h2>
          {cupo && <p className={sinCupo ? 'cr-aviso-error' : 'cr-suave'} style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600 }}>{sinCupo ? `Ya se usaron los ${cupo.limite} cursos con IA de este mes. Amplía el límite en Configuración → Asistente HCD.` : `Este mes llevas ${cupo.usados} de ${cupo.limite} cursos creados con IA.`}</p>}
          <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>Sube tu manual o presentación. La IA arma módulos, lecciones con diapositivas narradas, juegos de reforzamiento y el caso final. Queda como borrador para que lo revises y apruebes.</p>
        </div>

        {resultado ? (
          <div className="ia-listo">
            <strong style={{ fontSize: 18 }}>Curso creado: {resultado.curso.titulo}</strong>
            <p className="cr-suave" style={{ margin: 0 }}>Quedó en borrador con la etiqueta "Revisión pendiente". Revisa cada lección, ajusta lo necesario y presiona "Aprobar y publicar".</p>
            {!!resultado.avisos.length && <ul className="ia-avisos">{resultado.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
            <div className="aa-acciones"><button type="button" className="cr-btn" onClick={() => onCreado(resultado.curso.id)}>Revisar el curso</button></div>
          </div>
        ) : trabajando ? (
          <div className="ia-progreso" role="status" aria-live="polite">
            <div className="ia-barra"><span style={{ width: `${avance.pct}%` }} /></div>
            <strong>{avance.etapa}</strong>
            <span className="cr-suave" style={{ fontSize: 13 }}>Esto toma de 1 a 4 minutos según el tamaño del curso. No cierres esta ventana.</span>
          </div>
        ) : (
          <>
            <div className={`ia-soltar${arrastre ? ' ia-soltar-activo' : ''}`}
              onDragOver={e => { e.preventDefault(); setArrastre(true) }} onDragLeave={() => setArrastre(false)}
              onDrop={e => { e.preventDefault(); setArrastre(false); agregar(e.dataTransfer.files) }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
              <span><strong>Arrastra aquí tus documentos</strong> o <button type="button" className="ia-liga" onClick={() => entrada.current?.click()}>elígelos</button></span>
              <span className="cr-suave" style={{ fontSize: 13 }}>PDF, Word, Excel o texto · hasta 6 archivos</span>
              <input ref={entrada} type="file" accept=".pdf,.docx,.txt,.md,.xlsx,.xls,.csv" multiple hidden onChange={e => { agregar(e.target.files); e.target.value = '' }} />
            </div>
            {!!archivos.length && (
              <ul className="ia-archivos">
                {archivos.map((a, i) => <li key={i}><span>{a.name}</span><span className="cr-suave">{(a.size / 1024 / 1024).toFixed(1)} MB</span><button type="button" className="aa-mini" onClick={() => setArchivos(x => x.filter((_, j) => j !== i))}>Quitar</button></li>)}
              </ul>
            )}
            <div className="aa-form">
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ia-titulo">Título (opcional, la IA puede proponerlo)</label><input id="ia-titulo" className="cr-campo" value={f.titulo} onChange={e => c('titulo')(e.target.value)} /></div>
              <div className="aa-campo"><label className="cr-label" htmlFor="ia-horas">Duración del curso (horas)</label><input id="ia-horas" className="cr-campo" type="number" min="0.5" max="40" step="0.5" value={f.horas} onChange={e => c('horas')(e.target.value)} /></div>
              <div className="aa-campo"><label className="cr-label" htmlFor="ia-nivel">Nivel</label>
                <select id="ia-nivel" className="cr-campo" value={f.nivel} onChange={e => c('nivel')(e.target.value)}><option>Básico</option><option>Intermedio</option><option>Avanzado</option></select></div>
              <div className="aa-campo"><label className="cr-label" htmlFor="ia-pub">¿Para quién es?</label><input id="ia-pub" className="cr-campo" value={f.publico} onChange={e => c('publico')(e.target.value)} placeholder="Ingenieros de calidad, supervisores…" /></div>
              <div className="aa-campo"><label className="cr-label" htmlFor="ia-dias">Días para terminar (premios)</label><input id="ia-dias" className="cr-campo" type="number" min="1" value={f.dias} onChange={e => c('dias')(e.target.value)} /></div>
              <div className="aa-campo aa-ancho">
                <span className="cr-label">Juegos de reforzamiento (uno opcional por lección)</span>
                <div className="ia-juegos">
                  {Object.entries(JUEGOS).map(([k, j]) => (
                    <label key={k} className={`ia-juego${f.juegos.includes(k) ? ' ia-juego-on' : ''}`}><input type="checkbox" checked={f.juegos.includes(k)} onChange={() => alternarJuego(k)} /><strong>{j.nombre}</strong><small>{j.desc}</small></label>
                  ))}
                </div>
              </div>
              <label className="aa-check aa-ancho"><input type="checkbox" checked={f.caso} onChange={e => c('caso')(e.target.checked)} /> Agregar caso final con opciones de decisión y resolución</label>
              {archivos.some(a => /\.(xlsx|xls|csv)$/i.test(a.name)) && <label className="aa-check aa-ancho"><input type="checkbox" checked={f.adjuntarExcel} onChange={e => c('adjuntarExcel')(e.target.checked)} /> Dejar los Excel como formato descargable del curso (la IA ya los usa en ejemplos, análisis y el caso)</label>}
              <label className="aa-check aa-ancho"><input type="checkbox" checked={f.web} onChange={e => c('web')(e.target.checked)} /> Agregar contenido de búsqueda web (opcional)</label>
              {f.web && <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ia-web">¿Qué buscar en la web?</label><input id="ia-web" className="cr-campo" value={f.consulta} onChange={e => c('consulta')(e.target.value)} placeholder="Ej. cambios del manual AMEF AIAG-VDA y ejemplos recientes" /><small className="cr-suave">Cada búsqueda tiene un costo pequeño adicional en tu cuenta de Anthropic.</small></div>}
            </div>
          </>
        )}

        {error && <div className="cr-aviso-error" role="alert">{error}</div>}
        {!resultado && (
          <div className="aa-acciones">
            {!trabajando && <button type="submit" className="cr-btn" disabled={!archivos.length || sinCupo}>Crear curso</button>}
            {!trabajando && <button type="button" className="cr-btn-sec" onClick={onCerrar}>Cancelar</button>}
            {error && avance?.cursoId && <button type="button" className="cr-btn-sec" onClick={() => onCreado(avance.cursoId)}>Ver lo que se alcanzó a crear</button>}
          </div>
        )}
      </form>
    </div>,
    document.body
  )
}
