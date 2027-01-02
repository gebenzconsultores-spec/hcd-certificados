import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import Asistente from '../../asistente/Asistente.jsx'
import '../../asistente/asistente.css'
import './empresa.css'

const pesos = n => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fecha = f => f ? new Date(String(f).length <= 10 ? f + 'T12:00:00' : f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
const PASOS = ['Solicitud enviada', 'Cotización lista', 'Confirmada']
const RAPIDAS = ['Cotizar Core Tools para 12 personas', 'Cotizar AMEF presencial en marzo', 'Cotizar la ruta de capacitación que armé']

// Cotizaciones simples: el Asistente arma la solicitud; aquí solo se sigue y se confirma.
export default function CotizacionesEmpresa({ empresa }) {
  // Asistente de cotizaciones: gratis para todas las empresas (solo captura la solicitud para el administrador)
  const [chat, setChat] = useState(null) // { n, texto }
  const irAsistente = texto => setChat({ n: Date.now(), texto: /cotiz/i.test(texto) ? texto : `Quiero cotizar ${texto}` })
  const [solicitudes, setSolicitudes] = useState(null)
  const [cotizaciones, setCotizaciones] = useState([])
  const [subiendo, setSubiendo] = useState(null)

  async function cargar() {
    const [sol, cotId, cotNom] = await Promise.all([
      supabase.from('solicitudes_asistente').select('*').eq('empresa_id', empresa.id).order('created_at', { ascending: false }).then(r => r.data || [], () => []),
      supabase.from('cotizaciones').select('*').eq('empresa_id', empresa.id).order('created_at', { ascending: false }),
      supabase.from('cotizaciones').select('*').eq('empresa_nombre', empresa.nombre).order('created_at', { ascending: false }),
    ])
    const lista = [...(cotId.data || [])]
    for (const c of cotNom.data || []) if (!lista.some(x => x.id === c.id)) lista.push(c)
    lista.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    setCotizaciones(lista.filter(c => c.estado !== 'cancelada'))
    // Las solicitudes que ya se convirtieron en cotización se muestran solo como cotización
    setSolicitudes(sol.filter(x => x.estado === 'nueva' || x.estado === 'en_proceso'))
  }
  useEffect(() => { cargar() }, [])

  const confirmada = c => c.estado === 'aceptada' || c.estado === 'aceptada_cliente' || !!c.orden_compra_url
  const vencida = c => !confirmada(c) && (Date.now() - new Date(c.created_at)) / 86400000 > 30

  async function avisarAdmin(titulo, mensaje) {
    try { await supabase.from('notificaciones').insert({ tipo: 'orden_compra', titulo, mensaje, link: '/admin/cotizaciones' }) } catch (_) {}
  }

  async function confirmar(c) {
    if (!window.confirm(`¿Confirmas la cotización de ${c.curso_nombre} por ${pesos(c.total)}? Un asesor te contactará para agendar.`)) return
    const { error } = await supabase.from('cotizaciones').update({ estado: 'aceptada_cliente' }).eq('id', c.id)
    if (error) { alert('No se pudo confirmar: ' + error.message); return }
    await avisarAdmin('Cotización confirmada', `${empresa.nombre} confirmó ${c.curso_nombre} (${c.folio || ''}).`)
    cargar()
  }

  // Orden de compra opcional: se guarda y se registra la venta para el equipo HCD (sin pedirle nada más al cliente)
  async function subirOC(c, archivo) {
    if (!archivo) return
    if (archivo.type !== 'application/pdf') { alert('Sube tu orden de compra en PDF.'); return }
    setSubiendo(c.id)
    try {
      const nombre = `${c.folio || c.id}_${Date.now()}.pdf`
      const up = await supabase.storage.from('ordenes-compra').upload(nombre, archivo, { upsert: true })
      if (up.error) throw up.error
      const url = supabase.storage.from('ordenes-compra').getPublicUrl(nombre).data.publicUrl
      const yaConfirmada = confirmada(c)
      const { error } = await supabase.from('cotizaciones').update({ orden_compra_url: url, orden_compra_nombre: archivo.name, estado: 'aceptada_cliente' }).eq('id', c.id)
      if (error) throw error
      if (!yaConfirmada) {
        try {
          await supabase.from('ventas').insert({
            empresa_id: empresa.id, empresa_nombre: empresa.nombre, curso_nombre: c.curso_nombre, monto: c.total, cotizacion_id: c.id,
            orden_compra_url: url, empresa_registrada: true, num_personas: c.num_personas || 1, fecha_curso: c.fecha_deseada || null,
            clave_vendedor: empresa.clave_vendedor || 'VEND-GERENCIA', estatus_cobro: 'enviar_factura',
          })
        } catch (_) {}
      } else {
        try { await supabase.from('ventas').update({ orden_compra_url: url }).eq('cotizacion_id', c.id) } catch (_) {}
      }
      await avisarAdmin('Orden de compra recibida', `${empresa.nombre} subió su orden de compra para ${c.curso_nombre}.`)
      cargar()
    } catch (e) { alert('No se pudo subir tu orden de compra: ' + (e.message || '')) }
    finally { setSubiendo(null) }
  }

  async function cancelar(c) {
    if (!window.confirm('¿Cancelar esta cotización?')) return
    await supabase.from('cotizaciones').update({ estado: 'cancelada' }).eq('id', c.id)
    cargar()
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {chat && createPortal(
        <div className="asis-capa cr-claro">
          <div className="asis-velo" onClick={() => { setChat(null); cargar() }} aria-hidden="true" />
          <div className="asis-cajon" role="dialog" aria-modal="true" aria-label="Asistente de cotizaciones">
            <Asistente key={chat.n} rol="empresa" ctx={{ empresa }} variante="panel" titulo="Cotizaciones" soloCotizacion
              mensajeInicial={chat.texto || undefined} enfocar onCerrar={() => { setChat(null); cargar() }} />
          </div>
        </div>, document.body)}
      <section className="em-cta-ia" aria-label="Pedir cotización">
        <span className="em-cta-icono" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /></svg></span>
        <div>
          <h2>Pide tu cotización platicando</h2>
          <p>Gratis e incluido para todas las empresas: dile al asistente de cotizaciones qué curso, para cuántas personas y cuándo. Arma la solicitud y se la envía a nuestro equipo.</p>
        </div>
        <button type="button" className="em-btn-oro" onClick={() => setChat({ n: Date.now(), texto: null })}>Pedir cotización gratis</button>
        <div className="em-chips">{RAPIDAS.map(r => <button key={r} type="button" onClick={() => irAsistente(r)}>{r}</button>)}</div>
      </section>

      {solicitudes === null ? <div className="cr-suave">Cargando…</div> : (!solicitudes.length && !cotizaciones.length) ? (
        <div className="em-tarjeta" style={{ textAlign: 'center', color: '#7a676d' }}>Aún no tienes cotizaciones. Pide la primera con el botón de arriba.</div>
      ) : (
        <div className="em-cots">
          {solicitudes.map(s => (
            <article key={s.id} className="em-tarjeta em-cot">
              <div>
                <span className="em-estado" style={{ background: '#fdf0d5', color: '#7a4a00' }}>En preparación</span>
                <h3>{s.curso_nombre}</h3>
                <div className="em-cot-meta">
                  {s.num_personas && <span>{s.num_personas} personas</span>}
                  {s.modalidad && <span>{s.modalidad}</span>}
                  {s.fechas_deseadas && <span>{s.fechas_deseadas}</span>}
                  <span>Solicitada {fecha(s.created_at)}</span>
                </div>
                <Pasos actual={0} />
              </div>
              <div className="em-acciones"><span className="cr-suave" style={{ fontSize: 13, textAlign: 'center' }}>Te enviamos la cotización en menos de 24 h hábiles.</span></div>
            </article>
          ))}
          {cotizaciones.map(c => {
            const ok = confirmada(c), venc = vencida(c)
            return (
              <article key={c.id} className="em-tarjeta em-cot" style={venc ? { opacity: .75 } : undefined}>
                <div>
                  {ok ? <span className="em-estado" style={{ background: '#d5efe8', color: '#0f5c4b' }}>Confirmada</span>
                    : venc ? <span className="em-estado" style={{ background: '#fbe0dd', color: '#8f1d14' }}>Vencida</span>
                    : <span className="em-estado" style={{ background: '#e4ecfb', color: '#1d4689' }}>Lista para confirmar</span>}
                  <h3>{c.curso_nombre}</h3>
                  <div className="em-cot-meta">
                    <span>{c.num_personas || 1} {Number(c.num_personas) === 1 ? 'persona' : 'personas'}</span>
                    {c.fecha_deseada && <span>Fecha deseada: {fecha(c.fecha_deseada)}</span>}
                    <span>Enviada {fecha(c.created_at)}</span>
                  </div>
                  <div className="em-cot-total" style={{ marginTop: 6 }}>{pesos(c.total)} <small className="cr-suave" style={{ fontSize: 12, fontWeight: 500 }}>MXN</small></div>
                  <Pasos actual={ok ? 3 : 1} />
                </div>
                <div className="em-acciones">
                  {!ok && !venc && <button type="button" className="em-btn" onClick={() => confirmar(c)}>Confirmar</button>}
                  <label className="em-btn em-btn-sec" style={{ cursor: subiendo === c.id ? 'wait' : 'pointer' }}>
                    {subiendo === c.id ? 'Subiendo…' : c.orden_compra_url ? 'Cambiar orden de compra' : 'Adjuntar orden de compra (opcional)'}
                    <input type="file" accept="application/pdf" hidden disabled={subiendo === c.id} onChange={e => { subirOC(c, e.target.files?.[0]); e.target.value = '' }} />
                  </label>
                  {c.orden_compra_url && <a className="em-btn em-btn-sec" href={c.orden_compra_url} target="_blank" rel="noopener noreferrer">Ver mi orden de compra</a>}
                  {!ok && <button type="button" className="em-btn em-btn-sec" onClick={() => irAsistente(`Quiero ajustar la cotización ${c.folio || ''} de ${c.curso_nombre}: `)}>{venc ? 'Pedir una nueva' : 'Pedir un ajuste'}</button>}
                  {!ok && !venc && <button type="button" className="aa-mini" style={{ alignSelf: 'center', border: 'none', background: 'none', color: '#7a676d', cursor: 'pointer' }} onClick={() => cancelar(c)}>Cancelar</button>}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Pasos({ actual }) {
  return (
    <ol className="em-pasos" aria-label="Avance de la cotización">
      {PASOS.map((p, i) => <li key={p} className={i < actual ? 'em-hecho' : i === actual ? 'em-actual' : ''} aria-current={i === actual ? 'step' : undefined}>{p}</li>)}
    </ol>
  )
}
