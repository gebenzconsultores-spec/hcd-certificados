import { useEffect, useState } from 'react'
import { comunidad, hace } from '../../lib/comunidad'
import { Avatar } from '../../sitio/RankingCampus.jsx'
import './comunidad.css'

const FILTROS = [['recientes', 'Recientes'], ['sin_responder', 'Sin responder'], ['populares', 'Populares'], ['resueltos', 'Resueltas'], ['mios', 'Mis preguntas']]

// Comunidad del Campus: los alumnos preguntan, se ayudan y ganan puntos para el ranking.
export default function Comunidad({ estudiante }) {
  const [filtro, setFiltro] = useState('recientes')
  const [etiqueta, setEtiqueta] = useState('')
  const [busca, setBusca] = useState('')
  const [datos, setDatos] = useState(null)
  const [abierto, setAbierto] = useState(null) // id del tema
  const [nueva, setNueva] = useState(false)

  async function cargar() {
    setDatos(null)
    setDatos(await comunidad('listar', { filtro, etiqueta, busca }))
  }
  useEffect(() => { const t = setTimeout(cargar, busca ? 350 : 0); return () => clearTimeout(t) }, [filtro, etiqueta, busca]) // eslint-disable-line react-hooks/exhaustive-deps

  if (abierto) return <Tema id={abierto} estudiante={estudiante} onVolver={() => { setAbierto(null); cargar() }} />

  return (
    <div className="co">
      <section className="co-hero">
        <div>
          <span className="co-etq">Comunidad HCD</span>
          <h2>Pregunta, ayuda y sube en el ranking</h2>
          <p>Resuelve dudas de AMEF, SPC, IATF o de tu carrera con otros alumnos y consultores de HCD. La mejor respuesta gana <b>25 puntos</b> y cada "me sirvió" suma <b>2</b>.</p>
        </div>
        <button type="button" className="co-btn co-btn-oro" onClick={() => setNueva(true)}>Hacer una pregunta</button>
      </section>

      {nueva && <NuevaPregunta etiquetas={datos?.etiquetas || []} onCerrar={() => setNueva(false)} onListo={id => { setNueva(false); setAbierto(id) }} />}

      <div className="co-barra">
        <div className="co-chips" role="tablist" aria-label="Ver">
          {FILTROS.map(([k, t]) => <button key={k} role="tab" aria-selected={filtro === k} className={filtro === k ? 'co-chip co-chip-on' : 'co-chip'} onClick={() => setFiltro(k)}>{t}</button>)}
        </div>
        <div className="co-busca">
          <select className="cr-campo" value={etiqueta} onChange={e => setEtiqueta(e.target.value)} aria-label="Tema">
            <option value="">Todos los temas</option>
            {(datos?.etiquetas || []).map(x => <option key={x}>{x}</option>)}
          </select>
          <input className="cr-campo" type="search" placeholder="Buscar en la comunidad…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar" />
        </div>
      </div>

      {!datos ? <div className="co-cargando" aria-busy="true" />
        : datos.error ? <div className="co-vacio">{datos.error}</div>
        : !datos.temas.length ? (
          <div className="co-vacio">
            <b>{filtro === 'mios' ? 'Aún no has preguntado nada.' : 'Nada por aquí todavía.'}</b>
            <p>Sé el primero: pregunta algo de tu curso o de tu trabajo en planta.</p>
            <button type="button" className="co-btn" onClick={() => setNueva(true)}>Hacer una pregunta</button>
          </div>
        ) : (
          <ul className="co-lista">
            {datos.temas.map(t => (
              <li key={t.id}>
                <button type="button" className="co-tema" onClick={() => setAbierto(t.id)}>
                  <div className="co-votos" aria-label={`${t.votos} me sirvió`}><b>{t.votos}</b><small>me sirvió</small></div>
                  <div className="co-tema-cuerpo">
                    <div className="co-meta">
                      {t.fijado && <span className="co-pill co-pill-fijo">Fijado</span>}
                      {t.resuelto && <span className="co-pill co-pill-ok">✓ Resuelta</span>}
                      {t.etiqueta && <span className="co-pill">{t.etiqueta}</span>}
                    </div>
                    <h3>{t.titulo}</h3>
                    <p>{t.cuerpo}</p>
                    <div className="co-autor"><Avatar nombre={t.autor.nombre} foto={t.autor.foto_url} tam={22} /><span>{t.autor.nombre}{t.mio ? ' (tú)' : ''} · {hace(t.created_at)}</span></div>
                  </div>
                  <div className={`co-resp${t.respuestas ? '' : ' co-resp-cero'}`}><b>{t.respuestas}</b><small>{t.respuestas === 1 ? 'respuesta' : 'respuestas'}</small></div>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}

function NuevaPregunta({ etiquetas, onCerrar, onListo }) {
  const [f, setF] = useState({ titulo: '', cuerpo: '', etiqueta: etiquetas[0] || 'Core Tools' })
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  async function enviar(e) {
    e.preventDefault(); setEnviando(true); setError('')
    const r = await comunidad('publicar', f)
    setEnviando(false)
    if (r.ok) onListo(r.id); else setError(r.error || 'No se pudo publicar.')
  }
  return (
    <form className="co-nueva" onSubmit={enviar}>
      <div className="co-nueva-cab"><h3>Tu pregunta</h3><button type="button" className="co-x" onClick={onCerrar} aria-label="Cerrar">×</button></div>
      <label>¿Qué quieres saber?<input className="cr-campo" value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} maxLength={160} placeholder="Ej. ¿Cómo calculo el RPN en el AMEF AIAG-VDA?" autoFocus /></label>
      <label>Cuéntanos el contexto<textarea className="cr-campo" rows={4} value={f.cuerpo} onChange={e => setF({ ...f, cuerpo: e.target.value })} maxLength={4000} placeholder="Qué intentaste, en qué proceso, qué te dijo el auditor…" /></label>
      <label>Tema<select className="cr-campo" value={f.etiqueta} onChange={e => setF({ ...f, etiqueta: e.target.value })}>{(etiquetas.length ? etiquetas : ['Core Tools', 'Otro']).map(x => <option key={x}>{x}</option>)}</select></label>
      <p className="co-regla">Sé respetuoso y no compartas información confidencial de tu empresa. HCD modera la comunidad.</p>
      {error && <p className="co-error" role="alert">{error}</p>}
      <div className="co-acc"><button type="button" className="co-btn co-btn-sec" onClick={onCerrar}>Cancelar</button><button type="submit" className="co-btn" disabled={enviando}>{enviando ? 'Publicando…' : 'Publicar pregunta'}</button></div>
    </form>
  )
}

function Tema({ id, estudiante, onVolver }) {
  const [d, setD] = useState(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const cargar = async () => setD(await comunidad('tema', { id }))
  useEffect(() => { cargar(); window.scrollTo({ top: 0 }) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function responder(e) {
    e.preventDefault()
    if (!texto.trim()) return
    setEnviando(true)
    const r = await comunidad('responder', { tema_id: id, cuerpo: texto })
    setEnviando(false)
    if (r.ok) { setTexto(''); cargar() } else alert(r.error || 'No se pudo enviar.')
  }
  async function votar(tipo, oid) { const r = await comunidad('votar', { tipo, id: oid }); if (r.ok) cargar(); else alert(r.error) }
  async function mejor(rid) { const r = await comunidad('resolver', { tema_id: id, respuesta_id: rid }); if (r.ok) cargar(); else alert(r.error) }
  async function borrar(tipo, oid) { if (!window.confirm('¿Quitar esta publicación?')) return; await comunidad('borrar', { tipo, id: oid }); tipo === 'tema' ? onVolver() : cargar() }

  if (!d) return <div className="co"><div className="co-cargando" aria-busy="true" /></div>
  if (d.error) return <div className="co"><button className="co-volver" onClick={onVolver}>← Comunidad</button><div className="co-vacio">{d.error}</div></div>
  const t = d.tema
  return (
    <div className="co">
      <button type="button" className="co-volver" onClick={onVolver}>← Comunidad</button>
      <article className="co-detalle">
        <div className="co-meta">{t.resuelto && <span className="co-pill co-pill-ok">✓ Resuelta</span>}{t.etiqueta && <span className="co-pill">{t.etiqueta}</span>}</div>
        <h2>{t.titulo}</h2>
        <div className="co-autor"><Avatar nombre={t.autor.nombre} foto={t.autor.foto_url} tam={28} /><span>{t.autor.nombre}{t.mio ? ' (tú)' : ''} · {hace(t.created_at)}</span></div>
        <p className="co-texto">{t.cuerpo}</p>
        <div className="co-acc-izq">
          {!t.mio && <button type="button" className={t.vote ? 'co-util co-util-on' : 'co-util'} onClick={() => votar('tema', t.id)}>👍 Me sirvió · {t.votos}</button>}
          {t.mio && <button type="button" className="co-liga co-peligro" onClick={() => borrar('tema', t.id)}>Quitar mi pregunta</button>}
        </div>
      </article>

      <h3 className="co-subt">{d.respuestas.length} {d.respuestas.length === 1 ? 'respuesta' : 'respuestas'}</h3>
      <ul className="co-respuestas">
        {d.respuestas.map(r => (
          <li key={r.id} className={`${r.id === t.mejor_respuesta_id ? 'co-mejor' : ''}${r.hcd ? ' co-hcd' : ''}`}>
            {r.id === t.mejor_respuesta_id && <span className="co-pill co-pill-ok">★ Mejor respuesta</span>}
            <div className="co-autor"><Avatar nombre={r.autor.nombre} foto={r.autor.foto_url} tam={26} /><span><b>{r.autor.nombre}</b>{r.hcd && <span className="co-pill co-pill-hcd">Consultor HCD</span>}{r.mio ? ' (tú)' : ''} · {hace(r.created_at)}</span></div>
            <p className="co-texto">{r.cuerpo}</p>
            <div className="co-acc-izq">
              {!r.mio && !r.hcd && <button type="button" className={r.vote ? 'co-util co-util-on' : 'co-util'} onClick={() => votar('respuesta', r.id)}>👍 Me sirvió · {r.votos}</button>}
              {t.mio && !r.mio && r.id !== t.mejor_respuesta_id && <button type="button" className="co-liga" onClick={() => mejor(r.id)}>Elegir como mejor respuesta</button>}
              {r.mio && <button type="button" className="co-liga co-peligro" onClick={() => borrar('respuesta', r.id)}>Quitar</button>}
            </div>
          </li>
        ))}
      </ul>

      <form className="co-responder" onSubmit={responder}>
        <label htmlFor="co-r">Tu respuesta</label>
        <textarea id="co-r" className="cr-campo" rows={3} value={texto} onChange={e => setTexto(e.target.value)} maxLength={4000} placeholder={`Ayuda a ${t.autor.nombre} con lo que sabes…`} />
        <div className="co-acc"><button type="submit" className="co-btn" disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Responder'}</button></div>
      </form>
    </div>
  )
}
