import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { calcularPrecio, inscribir, configPago, subirComprobante, dinero, sesionEstudiante } from '../lib/campus'
import { IconoCerrar } from './Cristal.jsx'
import './inscripcion.css'

// Flujo de inscripción al Campus: datos → (pago por transferencia + comprobante) → acceso.
export function ModalInscripcion({ curso, onCerrar }) {
  const sesion = sesionEstudiante()
  const [paso, setPaso] = useState('datos') // datos | pago | enviado | listo | cuenta_existente
  const [f, setF] = useState({ nombre: sesion?.nombre || '', correo: sesion?.correo || '', whatsapp: sesion?.whatsapp || '', cupon: '' })
  const [calc, setCalc] = useState(null)
  const [aviso, setAviso] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [res, setRes] = useState(null)
  const c = k => e => setF(p => ({ ...p, [k]: e.target.value }))

  useEffect(() => {
    calcularPrecio(curso.id, null).then(setCalc).catch(() => {})
    const esc = e => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  async function aplicarCupon() {
    setAviso(''); setError('')
    if (!f.cupon.trim()) return
    try {
      const r = await calcularPrecio(curso.id, f.cupon.trim())
      if (r.cupon_valido) { setCalc(r); setAviso(r.mensaje) } else { setError(r.mensaje || 'Código no válido.') }
    } catch (e) { setError(e.message) }
  }

  async function enviar(e) {
    e.preventDefault()
    setError(''); setOcupado(true)
    try {
      const r = await inscribir({ cursoId: curso.id, nombre: f.nombre.trim(), correo: f.correo.trim(), whatsapp: f.whatsapp, cupon: calc?.cupon_valido ? f.cupon.trim() : '', participanteId: sesion?.id })
      setRes(r)
      // Cuenta nueva: dejamos la sesión iniciada para que entre directo
      if (r.participante_id && !sesion) {
        const { data: part } = await supabase.from('participantes').select('*').eq('id', r.participante_id).maybeSingle()
        if (part) sessionStorage.setItem('estudiante_portal', JSON.stringify(part))
      }
      if (!r.participante_id) setPaso('cuenta_existente')
      else if (r.estado === 'pagado') setPaso('listo')
      else if (r.estado === 'comprobante_enviado') setPaso('enviado')
      else setPaso('pago')
    } catch (err) { setError(err.message || 'No se pudo completar la inscripción.') }
    finally { setOcupado(false) }
  }

  const total = calc ? calc.total : curso.precio
  return (
    <div className="ins-velo" role="dialog" aria-modal="true" aria-label={`Inscripción a ${curso.titulo}`} onClick={onCerrar}>
      <div className="ins-caja cr-claro" onClick={e => e.stopPropagation()}>
        <button type="button" className="ins-cerrar" onClick={onCerrar} aria-label="Cerrar"><IconoCerrar /></button>
        <div className="cr-suave" style={{ fontSize: 13 }}>Inscripción</div>
        <h2 className="cr-titulo" style={{ fontSize: 24, margin: '2px 0 14px' }}>{curso.titulo}</h2>

        {paso === 'datos' && (
          <form onSubmit={enviar} className="ins-form">
            <div><label className="cr-label" htmlFor="ins-nombre">Nombre completo</label><input id="ins-nombre" className="cr-campo" value={f.nombre} onChange={c('nombre')} autoComplete="name" required /></div>
            <div><label className="cr-label" htmlFor="ins-correo">Correo electrónico</label><input id="ins-correo" type="email" className="cr-campo" value={f.correo} onChange={c('correo')} autoComplete="email" required disabled={!!sesion?.correo} /></div>
            <div><label className="cr-label" htmlFor="ins-wa">WhatsApp <span className="cr-suave" style={{ fontWeight: 400 }}>(opcional)</span></label><input id="ins-wa" className="cr-campo" value={f.whatsapp} onChange={c('whatsapp')} inputMode="tel" autoComplete="tel" /></div>
            <div>
              <label className="cr-label" htmlFor="ins-cupon">Código de promoción</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input id="ins-cupon" className="cr-campo" value={f.cupon} onChange={c('cupon')} style={{ textTransform: 'uppercase' }} placeholder="Opcional" />
                <button type="button" className="cr-btn-sec" onClick={aplicarCupon}>Aplicar</button>
              </div>
              {aviso && <div role="status" style={{ color: 'var(--cr-ok)', fontSize: 14, marginTop: 6, fontWeight: 600 }}>{aviso}</div>}
            </div>
            <div className="ins-total">
              {calc?.descuento > 0 && <div className="ins-fila"><span>Precio</span><span>{dinero(calc.precio)}</span></div>}
              {calc?.descuento > 0 && <div className="ins-fila"><span>Descuento</span><span>−{dinero(calc.descuento)}</span></div>}
              <div className="ins-fila ins-fila-total"><span>Total</span><span>{Number(total) === 0 ? 'Gratis' : dinero(total)}</span></div>
            </div>
            {error && <div className="cr-aviso-error" role="alert">{error}</div>}
            <button type="submit" className="cr-btn" disabled={ocupado}>{ocupado ? 'Procesando…' : Number(total) === 0 ? 'Inscribirme y entrar' : 'Continuar al pago'}</button>
            <p className="cr-suave" style={{ fontSize: 13, margin: 0 }}>Con tu correo creamos tu cuenta del Campus. Tu constancia se emite al aprobar el examen final.</p>
          </form>
        )}

        {paso === 'pago' && res && (
          <PagoTransferencia inscripcion={{ id: res.inscripcion_id, folio: res.folio, monto: res.monto }} participanteId={res.participante_id}
            credenciales={res.cuenta_nueva ? res : null} onEnviado={() => setPaso('enviado')} />
        )}

        {paso === 'enviado' && (
          <div className="ins-final">
            <h3 className="cr-titulo" style={{ fontSize: 20, margin: 0 }}>¡Recibimos tu comprobante!</h3>
            <p className="cr-suave" style={{ margin: 0 }}>Validamos tu pago en horario hábil. En cuanto se apruebe, el curso se abre solo en tu portal de estudiante.</p>
            {res?.cuenta_nueva && <Credenciales r={res} />}
            <a className="cr-btn" href="/estudiante/dashboard">Ir a mi portal</a>
          </div>
        )}

        {paso === 'listo' && (
          <div className="ins-final">
            <h3 className="cr-titulo" style={{ fontSize: 20, margin: 0 }}>¡Listo, ya tienes acceso!</h3>
            {res?.cuenta_nueva && <Credenciales r={res} />}
            <a className="cr-btn" href={`/estudiante/curso/${curso.id}`}>Empezar el curso</a>
          </div>
        )}

        {paso === 'cuenta_existente' && (
          <div className="ins-final">
            <h3 className="cr-titulo" style={{ fontSize: 20, margin: 0 }}>Ya tienes una cuenta con este correo</h3>
            <p className="cr-suave" style={{ margin: 0 }}>
              Registramos tu inscripción ({res?.folio}). Entra a tu portal de estudiante con tu correo o tu ID para {res?.estado === 'pagado' ? 'empezar el curso' : 'subir tu comprobante de pago'}.
            </p>
            <a className="cr-btn" href={`/estudiante/acceso?siguiente=${encodeURIComponent('/estudiante/dashboard')}`}>Entrar a mi portal</a>
          </div>
        )}
      </div>
    </div>
  )
}

function Credenciales({ r }) {
  return (
    <div className="ins-credenciales">
      <div className="cr-suave" style={{ fontSize: 13, fontWeight: 600 }}>Guarda tus datos de acceso</div>
      <div className="ins-fila"><span>ID</span><strong>{r.id_empleado}</strong></div>
      <div className="ins-fila"><span>Contraseña</span><strong>{r.password}</strong></div>
      <div className="cr-suave" style={{ fontSize: 13 }}>También puedes entrar con tu correo en lugar del ID.</div>
    </div>
  )
}

// Datos de la transferencia + subir comprobante. Se usa en la inscripción y en el portal.
export function PagoTransferencia({ inscripcion, participanteId, credenciales, onEnviado }) {
  const [cfg, setCfg] = useState(null)
  const [archivo, setArchivo] = useState(null)
  const [referencia, setReferencia] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')
  useEffect(() => { configPago().then(setCfg) }, [])

  async function copiar(texto, que) {
    try { await navigator.clipboard.writeText(texto); setCopiado(que); setTimeout(() => setCopiado(''), 1500) } catch (_) {}
  }

  async function enviar(e) {
    e.preventDefault(); setError(''); setOcupado(true)
    try { await subirComprobante({ inscripcionId: inscripcion.id, participanteId, archivo, referencia }); onEnviado?.() }
    catch (err) { setError(err.message) }
    finally { setOcupado(false) }
  }

  if (!cfg) return <div className="cr-suave">Cargando datos de pago…</div>
  const faltanDatos = !cfg.clabe && !cfg.cuenta
  return (
    <form onSubmit={enviar} className="ins-form">
      {credenciales && <Credenciales r={credenciales} />}
      <div className="ins-total">
        <div className="ins-fila ins-fila-total"><span>Monto a transferir</span><span>{dinero(inscripcion.monto)}</span></div>
        <div className="ins-fila"><span>Referencia / concepto</span><strong>{inscripcion.folio}</strong></div>
      </div>
      {faltanDatos ? (
        <div className="cr-aviso-error">Aún no están cargados los datos bancarios. Escríbenos por WhatsApp{cfg.whatsapp ? ` al ${cfg.whatsapp.replace(/^52/, '')}` : ''} para recibirlos.</div>
      ) : (
        <dl className="ins-banco">
          {cfg.banco && <div><dt>Banco</dt><dd>{cfg.banco}</dd></div>}
          {cfg.titular && <div><dt>Titular</dt><dd>{cfg.titular}</dd></div>}
          {cfg.clabe && <div><dt>CLABE</dt><dd><span className="ins-mono">{cfg.clabe}</span> <button type="button" className="ins-copiar" onClick={() => copiar(cfg.clabe, 'clabe')}>{copiado === 'clabe' ? 'Copiada' : 'Copiar'}</button></dd></div>}
          {cfg.cuenta && <div><dt>Cuenta</dt><dd><span className="ins-mono">{cfg.cuenta}</span></dd></div>}
        </dl>
      )}
      {cfg.instrucciones && <p className="cr-suave" style={{ margin: 0, fontSize: 14 }}>{cfg.instrucciones}</p>}
      {cfg.mercadopago_activo && cfg.mercadopago_link && (
        <a className="cr-btn-sec" href={cfg.mercadopago_link} target="_blank" rel="noopener noreferrer">Pagar con Mercado Pago</a>
      )}
      <div>
        <label className="cr-label" htmlFor="ins-comp">Comprobante (imagen o PDF)</label>
        <input id="ins-comp" type="file" accept="image/*,application/pdf" className="cr-campo" style={{ paddingTop: 10 }} onChange={e => setArchivo(e.target.files?.[0] || null)} required />
      </div>
      <div><label className="cr-label" htmlFor="ins-ref">Número de rastreo o referencia <span className="cr-suave" style={{ fontWeight: 400 }}>(opcional)</span></label><input id="ins-ref" className="cr-campo" value={referencia} onChange={e => setReferencia(e.target.value)} /></div>
      {error && <div className="cr-aviso-error" role="alert">{error}</div>}
      <button type="submit" className="cr-btn" disabled={ocupado || !archivo}>{ocupado ? 'Enviando…' : 'Enviar comprobante'}</button>
    </form>
  )
}
