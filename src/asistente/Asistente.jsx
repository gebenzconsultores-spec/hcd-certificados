import { useEffect, useRef, useState } from 'react'
import { procesar, saludo, yo, bot, SUGERENCIAS, esCotizacionGratis, procesarCotizacion } from './motor.js'
import { iaDisponible, alCambiarIA } from './ia.js'
import { estadoCuota, consumirPregunta } from './cuota.js'
import { crearSolicitud } from './datos.js'
import { IconoClip, IconoArchivo, IconoChispa, IconoCerrar, IconoEnviar } from '../components/Cristal.jsx'
import './asistente.css'

// Chat del Asistente HCD.
// rol: 'empresa' | 'admin' | 'estudiante'
// ctx: { empresa?, estudiante?, irA?(destino), descargarConstancia?(cert), alCambiarDatos?() }
const SUGERENCIAS_COTIZACION = ['Core Tools para 15 personas', 'AMEF presencial en marzo', 'Auditor interno IATF 16949', 'Lean Six Sigma Green Belt']
const saludoCotizacion = () => bot('Hola, soy el asistente de cotizaciones de Hablando con Datos. Dime qué curso necesitas, para cuántas personas y cuándo; te hago unas preguntas rápidas y tu solicitud llega a un asesor que te envía la cotización formal. Es gratis.')

// soloCotizacion: asistente de cotizaciones, gratis para todos; solo captura la solicitud y la manda al administrador.
export default function Asistente({ rol, ctx, variante = 'pagina', titulo = 'Asistente HCD', mensajeInicial, onCerrar, enfocar, soloCotizacion = false }) {
  const [mensajes, setMensajes] = useState(() => [soloCotizacion ? saludoCotizacion() : saludo(rol, ctx)])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [usadas, setUsadas] = useState(() => new Set())
  const [ia, setIa] = useState(iaDisponible())
  const [cuota, setCuota] = useState(null)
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
  useEffect(() => { if (!soloCotizacion) estadoCuota(rol, ctxRef.current).then(setCuota).catch(() => {}) }, [rol, soloCotizacion])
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
      if (soloCotizacion) {
        const resp = await procesarCotizacion({ texto: limpio, rol, ctx: ctxRef.current, estado: estado.current, historial })
        setMensajes(m => [...m, ...resp])
        return
      }
      // Las cotizaciones no gastan preguntas del Asistente
      if (!archivo && esCotizacionGratis(limpio, estado.current)) {
        const resp = await procesarCotizacion({ texto: limpio, rol, ctx: ctxRef.current, estado: estado.current, historial })
        setMensajes(m => [...m, ...resp])
        return
      }
      const c = await consumirPregunta(rol, ctxRef.current).catch(() => null)
      if (c) setCuota(c)
      if (c && c.permitido === false) { setMensajes(m => [...m, { ...mensajeLimite(rol, c, ctxRef.current), limite: true }]); return }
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

  const sinAcceso = !!cuota && cuota.permitido === false && !cuota.ilimitado
  useEffect(() => {
    if (!sinAcceso) return
    setMensajes(m => m.some(x => x.limite) ? m : [...m, { ...mensajeLimite(rol, cuota, ctxRef.current), limite: true }])
  }, [sinAcceso]) // eslint-disable-line react-hooks/exhaustive-deps
  const sugerenciasIniciales = mensajes.length <= 1 ? (soloCotizacion ? SUGERENCIAS_COTIZACION : !sinAcceso ? SUGERENCIAS[rol] : ['Quiero cotizar un curso']) : null

  return (
    <section className={`asis asis-${variante}`} aria-label={titulo}>
      <header className="asis-cabeza">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="asis-avatar" aria-hidden="true"><IconoChispa /></span>
          <div style={{ minWidth: 0 }}>
            <h2 className="cr-titulo" style={{ fontSize: variante === 'pagina' ? 26 : 18, margin: 0 }}>{titulo}</h2>
            <p className="cr-suave" style={{ fontSize: 13, margin: '2px 0 0' }}>
              {soloCotizacion ? 'Gratis · tu solicitud llega a un asesor de HCD' : cuota && !cuota.ilimitado && cuota.restantes !== undefined && cuota.restantes !== null
                ? <span className="asis-cuota">{cuota.restantes === 0 ? (!cuota.limite ? (rol === 'estudiante' ? 'Exclusivo para miembros' : rol === 'empresa' ? 'Disponible con plan de pago' : 'Sin acceso') : 'Sin preguntas de prueba') : `${cuota.restantes} ${cuota.restantes === 1 ? 'pregunta' : 'preguntas'} de prueba`}</span>
                : <>{ia === true ? 'IA conectada' : ia === false ? 'Modo de prueba' : 'Pídele lo que harías a mano'} · confirmas antes de guardar</>}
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
        {rol !== 'estudiante' && rol !== 'publico' && !soloCotizacion && (
          <>
            <input ref={archivoRef} type="file" accept={rol === 'admin' ? '.xlsx,.xls,.csv,.pdf,.docx,.txt,.md' : '.xlsx,.xls,.csv'} onChange={alElegirArchivo} hidden />
            <button type="button" className="asis-icono" onClick={() => archivoRef.current?.click()} aria-label={rol === 'admin' ? 'Adjuntar Excel (lista de personas) o PDF/Word (para crear un curso)' : 'Adjuntar archivo de Excel o CSV'} disabled={pensando}><IconoClip /></button>
          </>
        )}
        <label htmlFor={`asis-texto-${rol}-${variante}`} className="asis-oculto">Mensaje para el asistente</label>
        <input id={`asis-texto-${rol}-${variante}`} ref={entrada} className="asis-texto" value={texto} onChange={e => setTexto(e.target.value)}
          placeholder={soloCotizacion ? 'Ej. Core Tools para 15 personas en marzo' : rol === 'estudiante' ? 'Escribe tu pregunta…' : 'Escribe o adjunta un Excel…'} autoComplete="off" maxLength={1500} />
        <button type="submit" className="cr-btn asis-enviar" disabled={pensando || !texto.trim()} aria-label="Enviar mensaje"><IconoEnviar /><span>Enviar</span></button>
      </form>
    </section>
  )
}

// Mensaje cuando se acaban las preguntas de prueba, con la salida que corresponde a cada tipo de usuario
let idLimite = 900000
function mensajeLimite(rol, c, ctx) {
  const id = ++idLimite
  if (c.sesion_vencida) return { id, de: 'bot', texto: 'Por seguridad tu sesión se renovó. Sal del portal y vuelve a entrar con tu contraseña para seguir usando el Asistente.' }
  if (rol === 'estudiante') return {
    id, de: 'bot',
    texto: `${c.limite ? `Usaste tus ${c.limite} preguntas de prueba del Asistente HCD.` : 'El Asistente HCD es exclusivo para miembros.'} Con la membresía lo usas sin límite: te recuerda tus exámenes, descarga tus constancias y resuelve tus dudas, además de otros beneficios.`,
    acciones: [{ etiqueta: 'Conocer la membresía', repetible: true, ejecutar: async () => { ctx?.irA?.('recompensas'); return [] } }],
  }
  if (rol === 'empresa') return {
    id, de: 'bot',
    texto: c.mensaje || 'El Asistente HCD se activa con un plan de pago para tu empresa: carga de empleados por Excel, constancias al instante y cotizaciones, sin límite.',
    acciones: [{
      etiqueta: 'Solicitar activación', ejecutar: async () => {
        const e = ctx?.empresa || {}
        const s = await crearSolicitud({ origen_rol: 'empresa', empresa_id: e.id || null, empresa_nombre: e.nombre || null, contacto_nombre: e.contacto_nombre || null, contacto_correo: e.contacto_email || null, contacto_whatsapp: e.contacto_whatsapp || null, curso_nombre: 'Activación del Asistente HCD (uso ilimitado)', notas: 'La empresa terminó sus preguntas de prueba y pidió activar el asistente.' })
        return [{ id: ++idLimite, de: 'bot', texto: `Listo, enviamos tu solicitud${s?.folio ? ` (${s.folio})` : ''}. Un asesor te contactará con el costo y la activación.` }]
      },
    }],
  }
  return { id, de: 'bot', texto: c.motivo === 'sesion' ? 'Tu sesión expiró. Vuelve a iniciar sesión.' : `Llegaste al límite de ${c.limite} preguntas de prueba del Asistente HCD. Pide al administrador principal que te amplíe el acceso en Configuración → Asistente HCD.` }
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
export function LanzadorAsistente({ rol, ctx, abajo = 24, bloqueado: bloqueadoProp = false, onBloqueado }) {
  const [abierto, setAbierto] = useState(false)
  const [montado, setMontado] = useState(false)
  const [cuota, setCuota] = useState(null)
  const sujeto = rol === 'empresa' ? ctx?.empresa?.id : rol === 'estudiante' ? ctx?.estudiante?.id : 'admin'
  useEffect(() => { estadoCuota(rol, ctx).then(setCuota).catch(() => {}) }, [rol, sujeto]) // eslint-disable-line react-hooks/exhaustive-deps
  // Sin acceso (alumno sin membresía, empresa sin activar): el botón lleva a la membresía o a la activación
  const sinAcceso = !!cuota && cuota.permitido === false && !cuota.ilimitado
  const bloqueado = bloqueadoProp || (sinAcceso && !!onBloqueado)
  const etiqueta = rol === 'estudiante' ? 'Miembros' : rol === 'empresa' ? 'Activar' : 'Sin acceso'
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
          <IconoChispa /><span>Asistente HCD</span>{(bloqueado || sinAcceso) && <span className="asis-premium">{etiqueta}</span>}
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
