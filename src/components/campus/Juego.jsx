import { useMemo, useRef, useState } from 'react'
import { armarCrucigrama, armarSopa, barajar, linea } from '../../lib/juegos'
import { normalizarPalabra } from '../../lib/campusIA'
import './interactivo.css'

const NOMBRES = { quiz: 'Quiz', vf: 'Verdadero o falso', crucigrama: 'Crucigrama', sopa: 'Sopa de letras', memorama: 'Memorama', ordenar: 'Ordena los pasos' }

// Actividad de reforzamiento opcional. onTerminado(puntaje 0-100)
export default function Juego({ juego, onTerminado }) {
  const [abierto, setAbierto] = useState(false)
  const [vuelta, setVuelta] = useState(0)
  if (!juego?.tipo) return null
  const Comp = { quiz: Quiz, vf: VerdaderoFalso, crucigrama: Crucigrama, sopa: Sopa, memorama: Memorama, ordenar: Ordenar }[juego.tipo]
  if (!Comp) return null
  return (
    <section className="jg cr-vidrio-fuerte" aria-label={`Reforzamiento: ${NOMBRES[juego.tipo]}`}>
      <div className="jg-cabeza">
        <div>
          <span className="jg-etiqueta">Reforzamiento opcional</span>
          <h3 className="cr-titulo" style={{ fontSize: 20, margin: '2px 0 0' }}>{NOMBRES[juego.tipo]}</h3>
        </div>
        {!abierto ? <button type="button" className="cr-btn" onClick={() => setAbierto(true)}>Jugar</button>
          : <button type="button" className="cr-btn-sec" onClick={() => setVuelta(v => v + 1)}>Reiniciar</button>}
      </div>
      {abierto && <Comp key={vuelta} juego={juego} onTerminado={p => onTerminado?.(p)} />}
    </section>
  )
}

function Resultado({ puntaje, texto }) {
  return (
    <div className={`jg-resultado ${puntaje >= 80 ? 'jg-ok' : ''}`} role="status">
      <strong>{puntaje >= 80 ? '¡Excelente!' : puntaje >= 50 ? '¡Bien!' : 'Sigue practicando'}</strong> {texto}
    </div>
  )
}

// ───────────── Quiz ─────────────
function Quiz({ juego, onTerminado }) {
  const preguntas = juego.preguntas || []
  const [k, setK] = useState(0)
  const [elegida, setElegida] = useState(null)
  const [aciertos, setAciertos] = useState(0)
  const [fin, setFin] = useState(false)
  if (!preguntas.length) return <p className="cr-suave">Sin preguntas.</p>
  if (fin) return <Resultado puntaje={Math.round((aciertos / preguntas.length) * 100)} texto={`Acertaste ${aciertos} de ${preguntas.length}.`} />
  const p = preguntas[k]
  const responder = i => {
    if (elegida !== null) return
    setElegida(i)
    if (i === p.correcta) setAciertos(a => a + 1)
  }
  const siguiente = () => {
    if (k === preguntas.length - 1) { setFin(true); onTerminado(Math.round(((aciertos) / preguntas.length) * 100)) }
    else { setK(k + 1); setElegida(null) }
  }
  return (
    <div className="jg-cuerpo">
      <div className="jg-progreso">Pregunta {k + 1} de {preguntas.length}</div>
      <p className="jg-pregunta">{p.pregunta}</p>
      <div className="jg-opciones">
        {p.opciones.map((o, i) => {
          const estado = elegida === null ? '' : i === p.correcta ? 'jg-bien' : i === elegida ? 'jg-mal' : 'jg-apagada'
          return <button key={i} type="button" className={`jg-opcion ${estado}`} onClick={() => responder(i)} disabled={elegida !== null}><span>{String.fromCharCode(65 + i)}</span>{o}</button>
        })}
      </div>
      {elegida !== null && (
        <div className="jg-retro" role="status">
          <strong>{elegida === p.correcta ? 'Correcto.' : 'No exactamente.'}</strong> {p.explicacion}
          <button type="button" className="cr-btn" onClick={siguiente}>{k === preguntas.length - 1 ? 'Ver resultado' : 'Siguiente'}</button>
        </div>
      )}
    </div>
  )
}

// ───────────── Verdadero o falso ─────────────
function VerdaderoFalso({ juego, onTerminado }) {
  const afs = juego.afirmaciones || []
  const [resp, setResp] = useState({})
  const contestadas = Object.keys(resp).length
  const aciertos = afs.filter((a, i) => resp[i] === a.verdadero).length
  const listo = contestadas === afs.length
  const marcar = (i, v) => {
    if (resp[i] !== undefined) return
    const nuevo = { ...resp, [i]: v }
    setResp(nuevo)
    if (Object.keys(nuevo).length === afs.length) onTerminado(Math.round((afs.filter((a, j) => nuevo[j] === a.verdadero).length / afs.length) * 100))
  }
  return (
    <div className="jg-cuerpo">
      <ul className="jg-vf">
        {afs.map((a, i) => {
          const r = resp[i]
          return (
            <li key={i} className={r === undefined ? '' : r === a.verdadero ? 'jg-bien' : 'jg-mal'}>
              <p>{a.texto}</p>
              <div className="jg-vf-btns">
                <button type="button" onClick={() => marcar(i, true)} disabled={r !== undefined} aria-pressed={r === true}>Verdadero</button>
                <button type="button" onClick={() => marcar(i, false)} disabled={r !== undefined} aria-pressed={r === false}>Falso</button>
              </div>
              {r !== undefined && <small>{r === a.verdadero ? 'Correcto. ' : `Es ${a.verdadero ? 'verdadero' : 'falso'}. `}{a.explicacion}</small>}
            </li>
          )
        })}
      </ul>
      {listo && <Resultado puntaje={Math.round((aciertos / afs.length) * 100)} texto={`Acertaste ${aciertos} de ${afs.length}.`} />}
    </div>
  )
}

// ───────────── Crucigrama ─────────────
function Crucigrama({ juego, onTerminado }) {
  const cr = useMemo(() => armarCrucigrama(juego.palabras || []), [juego])
  const [val, setVal] = useState({})
  const [revisado, setRevisado] = useState(false)
  const refs = useRef({})
  const [dir, setDir] = useState('h')
  if (!cr.entradas.length) return <p className="cr-suave">Sin palabras.</p>
  const numEn = new Map(cr.entradas.map(e => [`${e.f},${e.c}`, e.num]))
  const bien = cr.entradas.filter(e => [...e.palabra].every((l, i) => val[`${e.f + (e.dir === 'v' ? i : 0)},${e.c + (e.dir === 'h' ? i : 0)}`] === l)).length
  const escribir = (key, letra) => {
    const l = normalizarPalabra(letra).slice(-1)
    setVal(v => ({ ...v, [key]: l })); setRevisado(false)
    if (l) {
      const [f, c] = key.split(',').map(Number)
      const sig = dir === 'h' ? `${f},${c + 1}` : `${f + 1},${c}`
      refs.current[sig]?.focus()
    }
  }
  const revisar = () => { setRevisado(true); onTerminado(Math.round((bien / cr.entradas.length) * 100)) }
  return (
    <div className="jg-cuerpo jg-cruci">
      <div className="jg-cruci-grilla" style={{ gridTemplateColumns: `repeat(${cr.cols}, minmax(0, 34px))` }}>
        {Array.from({ length: cr.filas * cr.cols }, (_, idx) => {
          const f = Math.floor(idx / cr.cols), c = idx % cr.cols, key = `${f},${c}`
          const correcta = cr.celdas.get(key)
          if (!correcta) return <span key={key} className="jg-cruci-vacia" />
          const estado = revisado ? (val[key] === correcta ? 'jg-bien' : 'jg-mal') : ''
          return (
            <label key={key} className={`jg-cruci-celda ${estado}`}>
              {numEn.has(key) && <small>{numEn.get(key)}</small>}
              <input ref={el => (refs.current[key] = el)} value={val[key] || ''} maxLength={2} aria-label={`Fila ${f + 1}, columna ${c + 1}`}
                onChange={e => escribir(key, e.target.value)}
                onKeyDown={e => { if (e.key === 'Backspace' && !val[key]) { const sig = dir === 'h' ? `${f},${c - 1}` : `${f - 1},${c}`; refs.current[sig]?.focus() } }} />
            </label>
          )
        })}
      </div>
      <div className="jg-pistas">
        {['h', 'v'].map(dd => (
          <div key={dd}>
            <button type="button" className="jg-dir" aria-pressed={dir === dd} onClick={() => setDir(dd)}>{dd === 'h' ? 'Horizontales →' : 'Verticales ↓'}</button>
            <ol>{cr.entradas.filter(e => e.dir === dd).map(e => <li key={e.num + dd} value={e.num}>{e.pista} <span className="cr-suave">({e.palabra.length})</span></li>)}</ol>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="cr-btn" onClick={revisar}>Revisar</button>
          <button type="button" className="cr-btn-sec" onClick={() => { const v = {}; cr.celdas.forEach((l, k) => (v[k] = l)); setVal(v); setRevisado(true) }}>Ver solución</button>
        </div>
        {revisado && <Resultado puntaje={Math.round((bien / cr.entradas.length) * 100)} texto={`${bien} de ${cr.entradas.length} palabras correctas.`} />}
      </div>
    </div>
  )
}

// ───────────── Sopa de letras ─────────────
function Sopa({ juego, onTerminado }) {
  const sopa = useMemo(() => armarSopa(juego.palabras || []), [juego])
  const [inicio, setInicio] = useState(null)
  const [encontradas, setEncontradas] = useState([])
  const [aviso, setAviso] = useState('')
  const marcadas = new Set(sopa.ubicaciones.filter(u => encontradas.includes(u.palabra)).flatMap(u => u.celdas))
  const tocar = (f, c) => {
    if (!inicio) { setInicio([f, c]); setAviso('Ahora toca la última letra de la palabra.'); return }
    const celdas = linea(inicio, [f, c]); setInicio(null)
    if (!celdas) { setAviso('Elige letras en línea recta.'); return }
    const u = sopa.ubicaciones.find(x => !encontradas.includes(x.palabra) && (x.celdas.join() === celdas.join() || x.celdas.join() === [...celdas].reverse().join()))
    if (!u) { setAviso('Esa no es. Intenta de nuevo.'); return }
    const nuevas = [...encontradas, u.palabra]
    setEncontradas(nuevas); setAviso(`¡Encontraste ${u.palabra}!`)
    if (nuevas.length === sopa.ubicaciones.length) onTerminado(100)
  }
  const pistas = juego.palabras || []
  return (
    <div className="jg-cuerpo jg-sopa">
      <div className="jg-sopa-grilla" style={{ gridTemplateColumns: `repeat(${sopa.n}, 1fr)` }} role="grid" aria-label="Sopa de letras">
        {sopa.grilla.flatMap((fila, f) => fila.map((l, c) => {
          const key = `${f},${c}`
          return <button key={key} type="button" className={`${marcadas.has(key) ? 'jg-encontrada' : ''} ${inicio && inicio[0] === f && inicio[1] === c ? 'jg-inicio' : ''}`} onClick={() => tocar(f, c)} aria-label={`${l}, fila ${f + 1}, columna ${c + 1}`}>{l}</button>
        }))}
      </div>
      <div>
        <p className="cr-suave" style={{ margin: '0 0 8px', fontSize: 14 }}>Toca la primera y la última letra de cada palabra.</p>
        <ul className="jg-sopa-lista">
          {sopa.ubicaciones.map(u => {
            const p = pistas.find(x => x.palabra === u.palabra)
            return <li key={u.palabra} className={encontradas.includes(u.palabra) ? 'jg-tachada' : ''}><strong>{encontradas.includes(u.palabra) ? u.palabra : `${u.palabra.length} letras`}</strong> · {p?.pista}</li>
          })}
        </ul>
        {aviso && <p role="status" style={{ fontWeight: 600, fontSize: 14 }}>{aviso}</p>}
        {encontradas.length === sopa.ubicaciones.length && <Resultado puntaje={100} texto="Encontraste todas las palabras." />}
      </div>
    </div>
  )
}

// ───────────── Memorama ─────────────
function Memorama({ juego, onTerminado }) {
  const cartas = useMemo(() => barajar((juego.pares || []).slice(0, 8).flatMap((p, i) => [{ id: `c${i}`, par: i, texto: p.concepto, tipo: 'concepto' }, { id: `d${i}`, par: i, texto: p.definicion, tipo: 'definicion' }])), [juego])
  const [abiertas, setAbiertas] = useState([])
  const [hechos, setHechos] = useState([])
  const [intentos, setIntentos] = useState(0)
  const total = cartas.length / 2
  const voltear = c => {
    if (abiertas.length === 2 || abiertas.includes(c.id) || hechos.includes(c.par)) return
    const nuevas = [...abiertas, c.id]
    setAbiertas(nuevas)
    if (nuevas.length === 2) {
      setIntentos(n => n + 1)
      const [a, b] = nuevas.map(id => cartas.find(x => x.id === id))
      if (a.par === b.par) {
        const h = [...hechos, a.par]
        setTimeout(() => { setHechos(h); setAbiertas([]); if (h.length === total) onTerminado(Math.max(40, Math.round(100 - (intentos + 1 - total) * 8))) }, 450)
      } else setTimeout(() => setAbiertas([]), 1100)
    }
  }
  return (
    <div className="jg-cuerpo">
      <div className="jg-progreso">{hechos.length} de {total} pares · {intentos} intentos</div>
      <div className="jg-memo">
        {cartas.map(c => {
          const vista = abiertas.includes(c.id) || hechos.includes(c.par)
          return (
            <button key={c.id} type="button" className={`jg-carta ${vista ? 'jg-volteada' : ''} ${hechos.includes(c.par) ? 'jg-bien' : ''}`} onClick={() => voltear(c)} aria-label={vista ? c.texto : 'Carta boca abajo'}>
              <span className="jg-carta-int">
                <span className="jg-carta-atras" aria-hidden="true">HCD</span>
                <span className={`jg-carta-frente ${c.tipo === 'concepto' ? 'jg-concepto' : ''}`}>{c.texto}</span>
              </span>
            </button>
          )
        })}
      </div>
      {hechos.length === total && <Resultado puntaje={100} texto={`Terminaste en ${intentos} intentos.`} />}
    </div>
  )
}

// ───────────── Ordenar pasos ─────────────
function Ordenar({ juego, onTerminado }) {
  const correctos = juego.pasos || []
  const [orden, setOrden] = useState(() => { let b = barajar(correctos.map((p, i) => ({ p, i }))); if (b.every((x, k) => x.i === k) && b.length > 1) b = [b[1], b[0], ...b.slice(2)]; return b })
  const [revisado, setRevisado] = useState(false)
  const [arrastrando, setArrastrando] = useState(null)
  const mover = (k, d) => { const j = k + d; if (j < 0 || j >= orden.length) return; const n = [...orden]; [n[k], n[j]] = [n[j], n[k]]; setOrden(n); setRevisado(false) }
  const soltar = k => { if (arrastrando === null || arrastrando === k) return; const n = [...orden]; const [x] = n.splice(arrastrando, 1); n.splice(k, 0, x); setOrden(n); setArrastrando(null); setRevisado(false) }
  const bien = orden.filter((x, k) => x.i === k).length
  return (
    <div className="jg-cuerpo">
      <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>Arrastra o usa las flechas para acomodar los pasos en orden.</p>
      <ol className="jg-ordenar">
        {orden.map((x, k) => (
          <li key={x.i} draggable onDragStart={() => setArrastrando(k)} onDragOver={e => e.preventDefault()} onDrop={() => soltar(k)}
            className={revisado ? (x.i === k ? 'jg-bien' : 'jg-mal') : ''}>
            <span className="jg-ordenar-num">{k + 1}</span>
            <span style={{ flex: 1 }}>{x.p}</span>
            <button type="button" onClick={() => mover(k, -1)} disabled={k === 0} aria-label="Subir">↑</button>
            <button type="button" onClick={() => mover(k, 1)} disabled={k === orden.length - 1} aria-label="Bajar">↓</button>
          </li>
        ))}
      </ol>
      <button type="button" className="cr-btn" style={{ alignSelf: 'flex-start' }} onClick={() => { setRevisado(true); onTerminado(Math.round((bien / orden.length) * 100)) }}>Revisar orden</button>
      {revisado && <Resultado puntaje={Math.round((bien / orden.length) * 100)} texto={`${bien} de ${orden.length} pasos en su lugar.`} />}
    </div>
  )
}
