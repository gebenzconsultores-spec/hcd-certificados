import { useEffect, useRef, useState } from 'react'
import { procesar, saludo, yo, SUGERENCIAS } from './motor.js'
import { iaDisponible, alCambiarIA } from './ia.js'
import { IconoClip, IconoArchivo, IconoChispa, IconoCerrar, IconoEnviar } from '../components/Cristal.jsx'
import './asistente.css'

// Chat del Asistente HCD.
// rol: 'empresa' | 'admin' | 'estudiante'
// ctx: { empresa?, estudiante?, irA?(destino), descargarConstancia?(cert), alCambiarDatos?() }
export default function Asistente({ rol, ctx, variante = 'pagina', titulo = 'Asistente HCD', mensajeInicial, onCerrar, enfocar }) {
  const [mensajes, setMensajes] = useState(() => [saludo(rol, ctx)])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [usadas, setUsadas] = useState(() => new Set())
  const [ia, setIa] = useState(iaDisponible())
  const estado = useRef({})
  const lista = useRef(null)
  const entrada = useRef(null)
  const archivoRef = useRef(null)
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  const mensajesRef = useRef(mensajes)
  mensajesRef.current = mensajes
  const yaInicial = useRef(false)

  useEffect(() => alCambiarIA(setIa), [])
  useEffect(() => { lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' }) }, [mensajes, pensando])
  useEffect(() => { if (enfocar) entrada.current?.focus() }, [enfocar])
  useEffect(() => {
    if (mensajeInicial && !yaInicial.current) { yaInicial.current = true; enviar(mensajeInicial) }
  }, [mensajeInicial])

  async function enviar(t, archivo = null) {
    const limpio = String(t || '').trim()
    if ((!limpio && !archivo) || pensando) return
    const historial = mensajesRef.current.map(m => ({ de: m.de, texto: m.texto }))
    const nuevo = archivo
      ? yo(limpio || 'Te adjunto este archivo', { archivo: { nombre: archivo.name, peso: archivo.size } })
      : yo(limpio)
    setMensajes(m => [...m, nuevo])
    setTexto('')
    setPensando(true)
    try {
      const resp = await procesar({ texto: limpio, archivo, rol, ctx: ctxRef.current, estado: estado.current, historial })
      setMensajes(m => [...m, ...resp])
    } finally {
      setPensando(false)
      setTimeout(() => entrada.current?.focus(), 0)
    }
  }

  async function correrAccion(msg, i, accion) {
    const clave = `${msg.id}-${i}`
    if (pensando || (usadas.has(clave) && !accion.repetible)) return
    if (!accion.repetible) {
      // Al elegir una opción, las demás del mismo mensaje se desactivan
      setUsadas(u => { const n = new Set(u); (msg.acciones || []).forEach((_, j) => n.add(`${msg.id}-${j}`)); return n })
    }
    setPensando(true)
    try {
      const resp = await accion.ejecutar()
      if (resp?.length) setMensajes(m => [...m, ...resp])
    } catch (e) {
      setMensajes(m => [...m, { id: Date.now(), de: 'bot', texto: 'No se pudo completar: ' + (e.message || 'error'), error: true }])
    } finally { setPensando(false) }
  }

  function alElegirArchivo(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) enviar(texto, f)
  }

  const sugerenciasIniciales = mensajes.length <= 1 ? SUGERENCIAS[rol] : null

  return (
    <section className={`asis asis-${variante}`} aria-label={titulo}>
      <header className="asis-cabeza">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="asis-avatar" aria-hidden="true"><IconoChispa /></span>
          <div style={{ minWidth: 0 }}>
            <h2 className="cr-titulo" style={{ fontSize: variante === 'pagina' ? 26 : 18, margin: 0 }}>{titulo}</h2>
            <p className="cr-suave" style={{ fontSize: 13, margin: '2px 0 0' }}>
              {ia === true ? 'IA conectada' : ia === false ? 'Modo de prueba' : 'Pídele lo que harías a mano'} · confirmas antes de guardar
            </p>
          </div>
        </div>
        {onCerrar && (
          <button type="button" className="asis-icono" onClick={onCerrar} aria-label="Cerrar asistente"><IconoCerrar /></button>
        )}
      </header>

      <div className="asis-lista" ref={lista} role="log" aria-live="polite">
        {mensajes.map(m => (
          <Mensaje key={m.id} m={m} usadas={usadas} onAccion={correrAccion} onSugerencia={t => enviar(t)} ocupado={pensando} />
        ))}
        {pensando && <div className="asis-burbuja asis-bot asis-escribiendo" aria-label="El asistente está escribiendo"><span /><span /><span /></div>}
        {sugerenciasIniciales && (
          <div className="asis-sugerencias">
            {sugerenciasIniciales.map(s => <button key={s} type="button" className="asis-chip" onClick={() => enviar(s)}>{s}</button>)}
          </div>
        )}
      </div>

      <form className="asis-entrada" onSubmit={e => { e.preventDefault(); enviar(texto) }}>
        {rol !== 'estudiante' && (
          <>
            <input ref={archivoRef} type="file" accept=".xlsx,.xls,.csv" onChange={alElegirArchivo} hidden />
            <button type="button" className="asis-icono" onClick={() => archivoRef.current?.click()} aria-label="Adjuntar archivo de Excel o CSV" disabled={pensando}><IconoClip /></button>
          </>
        )}
        <label htmlFor={`asis-texto-${rol}-${variante}`} className="asis-oculto">Mensaje para el asistente</label>
        <input id={`asis-texto-${rol}-${variante}`} ref={entrada} className="asis-texto" value={texto} onChange={e => setTexto(e.target.value)}
          placeholder={rol === 'estudiante' ? 'Escribe tu pregunta…' : 'Escribe o adjunta un Excel…'} autoComplete="off" maxLength={1500} />
        <button type="submit" className="cr-btn asis-enviar" disabled={pensando || !texto.trim()} aria-label="Enviar mensaje"><IconoEnviar /><span>Enviar</span></button>
      </form>
    </section>
  )
}

function Mensaje({ m, usadas, onAccion, onSugerencia, ocupado }) {
  const esYo = m.de === 'yo'
  return (
    <div className={`asis-burbuja ${esYo ? 'asis-yo' : 'asis-bot'}${m.error ? ' asis-error' : ''}`}>
      {m.archivo && (
        <div className="asis-archivo"><IconoArchivo /><span>{m.archivo.nombre} · {Math.max(1, Math.round(m.archivo.peso / 1024))} KB</span></div>
      )}
      {m.texto && <div style={{ whiteSpace: 'pre-line' }}>{m.texto}</div>}
      {m.progreso && <div className="asis-progreso">{m.progreso}</div>}

      {m.tabla && (
        <div className="asis-tabla-caja">
          <table className="asis-tabla">
            <thead><tr>{m.tabla.columnas.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>{m.tabla.filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
          {m.tabla.nota && <div className="asis-nota">{m.tabla.nota}</div>}
        </div>
      )}

      {m.resumen && (
        <dl className="asis-resumen">
          {m.resumen.map(r => (
            <div key={r.campo}><dt>{r.campo}</dt><dd className={r.listo ? '' : 'asis-falta'}>{r.valor}</dd></div>
          ))}
        </dl>
      )}

      {m.tarjetas && (
        <div className="asis-tarjetas">
          {m.tarjetas.map((t, i) => (
            <div key={i} className="asis-tarjeta">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{t.titulo}</div>
                <div className="cr-suave" style={{ fontSize: 13 }}>{t.detalle}</div>
              </div>
              <div className="asis-acciones">
                {t.acciones.map((a, j) => <BotonAccion key={j} a={a} onClick={() => onAccion({ id: `${m.id}-t${i}`, acciones: t.acciones }, j, a)} deshabilitado={ocupado} />)}
              </div>
            </div>
          ))}
        </div>
      )}

      {m.acciones && (
        <div className="asis-acciones">
          {m.acciones.map((a, i) => (
            <BotonAccion key={i} a={a} onClick={() => onAccion(m, i, a)} deshabilitado={ocupado || (usadas.has(`${m.id}-${i}`) && !a.repetible)} />
          ))}
        </div>
      )}

      {m.sugerencias && (
        <div className="asis-sugerencias" style={{ marginTop: 10 }}>
          {m.sugerencias.map(s => <button key={s} type="button" className="asis-chip" onClick={() => onSugerencia(s)} disabled={ocupado}>{s}</button>)}
        </div>
      )}
    </div>
  )
}

function BotonAccion({ a, onClick, deshabilitado }) {
  if (a.enlace) {
    return <a href={a.enlace} target={a.enlace.startsWith('/verificar') ? '_blank' : undefined} rel="noopener noreferrer" className={a.secundaria ? 'cr-btn-sec asis-btn' : 'cr-btn asis-btn'}>{a.etiqueta}</a>
  }
  return (
    <button type="button" onClick={onClick} disabled={deshabilitado} className={a.secundaria ? 'cr-btn-sec asis-btn' : 'cr-btn asis-btn'}>{a.etiqueta}</button>
  )
}

// Botón flotante + panel lateral, para usar el asistente desde cualquier pantalla.
export function LanzadorAsistente({ rol, ctx, abajo = 24, bloqueado = false, onBloqueado }) {
  const [abierto, setAbierto] = useState(false)
  const [montado, setMontado] = useState(false)
  useEffect(() => {
    if (!abierto) return
    const esc = e => { if (e.key === 'Escape') setAbierto(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [abierto])
  return (
    <>
      {!abierto && (
        <button type="button" className="asis-lanzador" style={{ bottom: `calc(${abajo}px + env(safe-area-inset-bottom, 0px))` }}
          onClick={() => { if (bloqueado) { onBloqueado?.(); return } setMontado(true); setAbierto(true) }}
          aria-label={bloqueado ? 'Asistente HCD: incluido en la membresía' : 'Abrir Asistente HCD'}>
          <IconoChispa /><span>Asistente HCD</span>{bloqueado && <span className="asis-premium">Miembros</span>}
        </button>
      )}
      {montado && (
        <div className="asis-capa cr-claro" hidden={!abierto}>
          <div className="asis-velo" onClick={() => setAbierto(false)} aria-hidden="true" />
          <div className="asis-cajon" role="dialog" aria-modal="true" aria-label="Asistente HCD">
            <Asistente rol={rol} ctx={ctx} variante="panel" onCerrar={() => setAbierto(false)} enfocar={abierto} />
          </div>
        </div>
      )}
    </>
  )
}
