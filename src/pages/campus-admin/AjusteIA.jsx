import { useEffect, useRef, useState } from 'react'
import { editarLeccionIA, limpiarDiapositiva, limpiarJuego } from '../../lib/campusIA'

// "Rediseñar con IA": el consultor escribe o dicta qué cambiar (toda la lección o una diapositiva)
// y puede adjuntar un documento o Excel como referencia. El resultado se ve antes de guardar la lección.
export default function AjusteIA({ curso, leccion, onAplicado }) {
  const [instruccion, setInstruccion] = useState('')
  const [alcance, setAlcance] = useState('todo')
  const [archivos, setArchivos] = useState([])
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState('')
  const diaps = leccion.diapositivas || []

  async function aplicar() {
    if (instruccion.trim().length < 4) { setAviso('Escribe o dicta qué quieres cambiar.'); return }
    setTrabajando(true); setAviso('')
    try {
      const idx = alcance === 'todo' ? null : Number(alcance)
      const r = await editarLeccionIA({ cursoTitulo: curso?.titulo, leccion, instruccion: instruccion.trim(), alcance: idx, archivos })
      onAplicado({ diapositivas: (r.diapositivas || []).map(limpiarDiapositiva), juego: limpiarJuego(r.juego) })
      setAviso('Listo. Revisa la vista previa y guarda la lección si te gusta (si no, cierra sin guardar).')
      setInstruccion('')
    } catch (e) { setAviso(e.message || 'No se pudo aplicar el cambio.') }
    finally { setTrabajando(false) }
  }

  return (
    <div className="ei ia-ajuste">
      <div className="ei-cabeza"><strong>Rediseñar con IA</strong><span className="cr-suave" style={{ fontSize: 13 }}>Dile qué no te gusta: ortografía, una comparación, el tono, más ejemplos…</span></div>
      <div className="ia-ajuste-fila">
        <label className="campus-oculto" htmlFor="ia-instr">Qué quieres cambiar</label>
        <textarea id="ia-instr" className="cr-campo aa-area" rows={3} value={instruccion} onChange={e => setInstruccion(e.target.value)} disabled={trabajando}
          placeholder="Ej. En la diapositiva 4 quita la comparación y pon los 3 pasos en lista; revisa la ortografía de toda la lección." />
        <Microfono onTexto={t => setInstruccion(v => (v ? v.trimEnd() + ' ' : '') + t)} deshabilitado={trabajando} />
      </div>
      <div className="ia-ajuste-opciones">
        <label className="cr-label" htmlFor="ia-alc" style={{ margin: 0 }}>Aplicar en</label>
        <select id="ia-alc" className="cr-campo" style={{ maxWidth: 280 }} value={alcance} onChange={e => setAlcance(e.target.value)} disabled={trabajando}>
          <option value="todo">Toda la lección</option>
          {diaps.map((d, i) => <option key={i} value={i}>Solo la diapositiva {i + 1}: {(d.titulo || '').slice(0, 40)}</option>)}
        </select>
        <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>
          {archivos.length ? `${archivos.length} archivo(s) de apoyo` : 'Adjuntar documento o Excel'}
          <input type="file" hidden multiple accept=".pdf,.docx,.txt,.md,.xlsx,.xls,.csv" onChange={e => { setArchivos([...e.target.files].slice(0, 3)); e.target.value = '' }} />
        </label>
        {!!archivos.length && <button type="button" className="aa-mini" onClick={() => setArchivos([])}>Quitar archivos</button>}
        <button type="button" className="cr-btn" onClick={aplicar} disabled={trabajando || !instruccion.trim()}>{trabajando ? 'La IA está ajustando…' : 'Aplicar con IA'}</button>
      </div>
      {aviso && <p role="status" className="cr-suave" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{aviso}</p>}
    </div>
  )
}

// Dictado por voz (Chrome, Edge y Safari). Si el navegador no lo permite, el botón no aparece.
export function Microfono({ onTexto, deshabilitado }) {
  const [escuchando, setEscuchando] = useState(false)
  const rec = useRef(null)
  const Reconocimiento = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
  useEffect(() => () => { try { rec.current?.stop() } catch (_) {} }, [])
  if (!Reconocimiento) return null
  function alternar() {
    if (escuchando) { rec.current?.stop(); return }
    const r = new Reconocimiento()
    r.lang = 'es-MX'; r.continuous = true; r.interimResults = false
    r.onresult = e => { const t = [...e.results].slice(e.resultIndex).filter(x => x.isFinal).map(x => x[0].transcript).join(' ').trim(); if (t) onTexto(t) }
    r.onend = () => setEscuchando(false)
    r.onerror = () => setEscuchando(false)
    rec.current = r
    try { r.start(); setEscuchando(true) } catch (_) { setEscuchando(false) }
  }
  return (
    <button type="button" className={`ia-mic${escuchando ? ' ia-mic-on' : ''}`} onClick={alternar} disabled={deshabilitado} aria-pressed={escuchando} aria-label={escuchando ? 'Detener dictado' : 'Dictar con voz'} title={escuchando ? 'Detener dictado' : 'Dictar con voz'}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      <span>{escuchando ? 'Escuchando…' : 'Dictar'}</span>
    </button>
  )
}
