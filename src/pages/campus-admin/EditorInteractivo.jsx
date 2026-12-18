import { useState } from 'react'
import Presentacion from '../../components/campus/Presentacion.jsx'
import Juego from '../../components/campus/Juego.jsx'
import { JUEGOS, juegoATexto, textoAJuego, AYUDA_FORMATO } from '../../lib/campusIA'

export const PLANTILLAS = [
  ['portada', 'Portada'], ['concepto', 'Concepto'], ['puntos', 'Viñetas'], ['pasos', 'Pasos'],
  ['comparar', 'Comparación'], ['dato', 'Dato clave'], ['ejemplo', 'Ejemplo en planta'], ['cierre', 'Cierre'],
]
const NUEVA = { plantilla: 'concepto', titulo: '', texto: '', puntos: [], dato: '', narracion: '', audio_url: null }

// Editor de diapositivas con vista previa. subirAudio(file) → url
export function EditorDiapositivas({ valor, onChange, subirAudio }) {
  const lista = valor || []
  const [sel, setSel] = useState(0)
  const [vista, setVista] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const d = lista[sel]
  const cambiar = (k, v) => onChange(lista.map((x, i) => i === sel ? { ...x, [k]: v } : x))
  const agregar = () => { onChange([...lista, { ...NUEVA }]); setSel(lista.length) }
  const quitar = () => { if (!window.confirm('¿Quitar esta diapositiva?')) return; onChange(lista.filter((_, i) => i !== sel)); setSel(Math.max(0, sel - 1)) }
  const mover = dir => { const j = sel + dir; if (j < 0 || j >= lista.length) return; const n = [...lista]; [n[sel], n[j]] = [n[j], n[sel]]; onChange(n); setSel(j) }
  async function audio(e) {
    const a = e.target.files?.[0]; e.target.value = ''
    if (!a) return
    if (a.size > 25 * 1024 * 1024) { alert('El audio pesa más de 25 MB.'); return }
    setSubiendo(true)
    try { cambiar('audio_url', await subirAudio(a)) } catch (err) { alert('No se pudo subir el audio: ' + err.message) } finally { setSubiendo(false) }
  }

  return (
    <div className="ei">
      <div className="ei-cabeza">
        <strong>Diapositivas ({lista.length})</strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="cr-btn-sec" onClick={() => setVista(v => !v)} disabled={!lista.length}>{vista ? 'Editar' : 'Vista previa'}</button>
          <button type="button" className="cr-btn-sec" onClick={agregar}>+ Diapositiva</button>
        </div>
      </div>
      {vista ? <Presentacion diapositivas={lista} /> : (
        <div className="ei-cuerpo">
          <ol className="ei-tiras">
            {lista.map((x, i) => (
              <li key={i}><button type="button" aria-current={i === sel ? 'true' : undefined} onClick={() => setSel(i)}>
                <span>{i + 1}</span><span className="ei-tira-txt">{x.titulo || '(sin título)'}<small>{PLANTILLAS.find(p => p[0] === x.plantilla)?.[1]}{x.audio_url ? ' · audio propio' : ''}</small></span>
              </button></li>
            ))}
            {!lista.length && <li className="cr-suave" style={{ fontSize: 14, padding: 8 }}>Sin diapositivas todavía.</li>}
          </ol>
          {d && (
            <div className="aa-form ei-form">
              <div className="aa-campo"><label className="cr-label" htmlFor="ei-pl">Plantilla</label>
                <select id="ei-pl" className="cr-campo" value={d.plantilla} onChange={e => cambiar('plantilla', e.target.value)}>{PLANTILLAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
              <div className="aa-campo" style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <button type="button" className="aa-mini" onClick={() => mover(-1)} disabled={sel === 0} aria-label="Mover antes">↑</button>
                <button type="button" className="aa-mini" onClick={() => mover(1)} disabled={sel === lista.length - 1} aria-label="Mover después">↓</button>
                <button type="button" className="aa-mini aa-mini-peligro" onClick={quitar}>Quitar</button>
              </div>
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ei-ti">Título</label><input id="ei-ti" className="cr-campo" value={d.titulo} onChange={e => cambiar('titulo', e.target.value)} /></div>
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ei-tx">{d.plantilla === 'comparar' ? 'Encabezados: Izquierda :: Derecha' : 'Texto en pantalla'}</label><textarea id="ei-tx" className="cr-campo aa-area" rows={2} value={d.texto} onChange={e => cambiar('texto', e.target.value)} /></div>
              {d.plantilla === 'dato' && <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ei-da">Dato grande (cifra o frase corta)</label><input id="ei-da" className="cr-campo" value={d.dato || ''} onChange={e => cambiar('dato', e.target.value)} /></div>}
              {['puntos', 'pasos', 'comparar', 'ejemplo', 'cierre', 'concepto'].includes(d.plantilla) && (
                <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ei-pu">{d.plantilla === 'comparar' ? 'Filas: izquierda :: derecha (una por renglón)' : 'Viñetas (una por renglón)'}</label>
                  <textarea id="ei-pu" className="cr-campo aa-area" rows={4} value={(d.puntos || []).join('\n')} onChange={e => cambiar('puntos', e.target.value.split('\n'))} onBlur={e => cambiar('puntos', e.target.value.split('\n').map(s => s.trim()).filter(Boolean))} /></div>
              )}
              <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor="ei-na">Narración (lo que dice la voz)</label><textarea id="ei-na" className="cr-campo aa-area" rows={3} value={d.narracion} onChange={e => cambiar('narracion', e.target.value)} /></div>
              <div className="aa-campo aa-ancho">
                <span className="cr-label">Voz de esta diapositiva</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  {d.audio_url ? <><audio src={d.audio_url} controls preload="none" style={{ height: 36, maxWidth: '100%' }} /><button type="button" className="aa-mini" onClick={() => cambiar('audio_url', null)}>Usar voz del navegador</button></>
                    : <span className="cr-suave" style={{ fontSize: 13 }}>Voz del navegador (gratis). Puedes subir tu propia grabación:</span>}
                  <label className="cr-btn-sec" style={{ cursor: 'pointer' }}>{subiendo ? 'Subiendo…' : d.audio_url ? 'Cambiar audio' : 'Subir audio'}<input type="file" accept="audio/*" hidden onChange={audio} disabled={subiendo} /></label>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Editor del juego de reforzamiento (formato de texto por renglones + prueba)
export function EditorJuego({ valor, onChange }) {
  const [tipo, setTipo] = useState(valor?.tipo || '')
  const [texto, setTexto] = useState(juegoATexto(valor))
  const [probar, setProbar] = useState(false)
  const aplicar = (t, tx) => onChange(t ? textoAJuego(t, tx) : null)
  return (
    <div className="ei">
      <div className="ei-cabeza">
        <strong>Reforzamiento opcional</strong>
        {tipo && <button type="button" className="cr-btn-sec" onClick={() => setProbar(p => !p)}>{probar ? 'Editar' : 'Probar juego'}</button>}
      </div>
      <div className="cr-segmentos" role="radiogroup" aria-label="Tipo de juego" style={{ flexWrap: 'wrap', height: 'auto' }}>
        <button type="button" role="radio" aria-checked={!tipo} aria-selected={!tipo} className="cr-pestana" onClick={() => { setTipo(''); aplicar('', texto) }}>Ninguno</button>
        {Object.entries(JUEGOS).map(([k, j]) => (
          <button key={k} type="button" role="radio" aria-checked={tipo === k} aria-selected={tipo === k} className="cr-pestana" onClick={() => { setTipo(k); aplicar(k, texto) }}>{j.nombre}</button>
        ))}
      </div>
      {tipo && (probar ? <Juego juego={textoAJuego(tipo, texto)} /> : (
        <div className="aa-campo aa-ancho">
          <label className="cr-label" htmlFor="ej-tx">{AYUDA_FORMATO[tipo]}</label>
          <textarea id="ej-tx" className="cr-campo aa-area ei-mono" rows={7} value={texto} onChange={e => { setTexto(e.target.value); aplicar(tipo, e.target.value) }} />
          <small className="cr-suave">Al cambiar de tipo de juego, ajusta los renglones al nuevo formato.</small>
        </div>
      ))}
    </div>
  )
}

// Opciones de decisión del caso
export function EditorOpciones({ valor, onChange }) {
  const lista = valor || []
  const cambiar = (i, k, v) => onChange(lista.map((o, j) => j === i ? { ...o, [k]: v } : (k === 'correcta' && v ? { ...o, correcta: false } : o)))
  return (
    <div className="ei">
      <div className="ei-cabeza">
        <strong>Opciones de decisión ({lista.length})</strong>
        <button type="button" className="cr-btn-sec" onClick={() => onChange([...lista, { texto: '', correcta: !lista.length, retro: '' }])}>+ Opción</button>
      </div>
      {!lista.length && <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>Sin opciones el alumno escribe su solución libre. Con opciones elige una decisión y recibe retroalimentación.</p>}
      {lista.map((o, i) => (
        <div key={i} className="ei-opcion">
          <span className="aa-num">{String.fromCharCode(65 + i)}</span>
          <div className="aa-form" style={{ flex: 1 }}>
            <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor={`eo-t${i}`}>Decisión</label><input id={`eo-t${i}`} className="cr-campo" value={o.texto} onChange={e => cambiar(i, 'texto', e.target.value)} /></div>
            <div className="aa-campo aa-ancho"><label className="cr-label" htmlFor={`eo-r${i}`}>Retroalimentación</label><input id={`eo-r${i}`} className="cr-campo" value={o.retro} onChange={e => cambiar(i, 'retro', e.target.value)} /></div>
            <label className="aa-check"><input type="radio" name="eo-correcta" checked={!!o.correcta} onChange={() => cambiar(i, 'correcta', true)} /> Es la decisión correcta</label>
          </div>
          <button type="button" className="aa-mini aa-mini-peligro" onClick={() => onChange(lista.filter((_, j) => j !== i))}>Quitar</button>
        </div>
      ))}
    </div>
  )
}
