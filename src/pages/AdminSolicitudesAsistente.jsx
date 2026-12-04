import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

const ESTADOS = {
  nueva: { etiqueta: 'Nueva', fondo: '#8B1A1A', color: '#fff' },
  en_proceso: { etiqueta: 'En proceso', fondo: '#f3e2c4', color: '#6b4a10' },
  cotizada: { etiqueta: 'Cotizada', fondo: '#d5efe8', color: '#0f5c4b' },
  descartada: { etiqueta: 'Descartada', fondo: '#ece6e8', color: '#5e4c52' },
}
const FILTROS = [['nueva', 'Nuevas'], ['en_proceso', 'En proceso'], ['cotizada', 'Cotizadas'], ['descartada', 'Descartadas'], ['todas', 'Todas']]
const MODALIDAD = { online: 'En línea', presencial: 'Presencial', hibrido: 'Híbrido' }
const ORIGEN = { empresa: 'Portal empresa', estudiante: 'Portal estudiante', admin: 'Capturada por admin' }

function haceCuanto(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'Hace un momento'
  if (min < 60) return `Hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `Hace ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'Ayer' : `Hace ${d} días`
}

export default function AdminSolicitudesAsistente() {
  const navigate = useNavigate()
  const [lista, setLista] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState('nueva')
  const [selId, setSelId] = useState(null)

  async function cargar() {
    setCargando(true); setError('')
    const { data, error: err } = await supabase.from('solicitudes_asistente').select('*').order('created_at', { ascending: false }).limit(500)
    if (err) {
      setError(/does not exist|schema cache/i.test(err.message || '')
        ? 'Falta activar la tabla de solicitudes. Ejecuta el archivo sql_asistente_y_seguridad.sql en Supabase (SQL Editor) y recarga.'
        : 'No se pudieron cargar las solicitudes: ' + err.message)
      setLista([])
    } else setLista(data || [])
    setCargando(false)
  }
  useEffect(() => { cargar() }, [])

  const visibles = useMemo(() => filtro === 'todas' ? lista : lista.filter(s => s.estado === filtro), [lista, filtro])
  const sel = lista.find(s => s.id === selId) || visibles[0] || null
  const nuevas = lista.filter(s => s.estado === 'nueva').length

  async function cambiarEstado(s, estado) {
    const { error: err } = await supabase.from('solicitudes_asistente').update({ estado }).eq('id', s.id)
    if (err) { alert('No se pudo actualizar: ' + err.message); return false }
    setLista(l => l.map(x => x.id === s.id ? { ...x, estado } : x))
    return true
  }

  async function crearCotizacion(s) {
    try {
      sessionStorage.setItem('hcd_prefill_cotizacion', JSON.stringify({
        solicitudId: s.id, empresa: s.empresa_nombre || '', contacto: s.contacto_nombre || '', correo: s.contacto_correo || '',
        telefono: s.contacto_whatsapp || '', curso: s.curso_nombre || '', participantes: s.num_personas || 1,
        modalidad: s.modalidad || 'online',
        notas: [`Solicitud ${s.folio} del Asistente HCD.`, s.fechas_deseadas ? `Fechas deseadas: ${s.fechas_deseadas}.` : '', s.notas || ''].filter(Boolean).join(' '),
      }))
    } catch (_) {}
    if (s.estado === 'nueva') await cambiarEstado(s, 'en_proceso')
    navigate('/admin/cotizador-especial')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
        <div>
          <div className="cr-suave" style={{ fontSize: 14 }}>Comercial</div>
          <h1 className="cr-titulo" style={{ fontSize: 'clamp(28px,4vw,38px)', margin: '4px 0 0' }}>
            {cargando ? 'Solicitudes del asistente' : nuevas ? `${nuevas} ${nuevas === 1 ? 'solicitud nueva' : 'solicitudes nuevas'} del asistente` : 'Solicitudes del asistente'}
          </h1>
          <p className="cr-suave" style={{ fontSize: 14, margin: '6px 0 0', maxWidth: 640 }}>Datos que el Asistente HCD tomó de empresas, estudiantes o de tu propio chat. Conviértelas en cotización especial con un clic.</p>
        </div>
        <div className="cr-segmentos" role="tablist" aria-label="Filtrar por estado" style={{ background: 'rgba(255,255,255,.7)' }}>
          {FILTROS.map(([id, etiqueta]) => (
            <button key={id} type="button" role="tab" className="cr-pestana" aria-selected={filtro === id} style={{ padding: '0 14px' }}
              onClick={() => { setFiltro(id); setSelId(null) }}>{etiqueta}</button>
          ))}
        </div>
      </header>

      {error && <div className="cr-aviso-error" role="alert">{error}</div>}
      {cargando && <div className="cr-suave" style={{ padding: 30 }}>Cargando solicitudes…</div>}

      {!cargando && !error && !visibles.length && (
        <div className="cr-vidrio" style={{ padding: 32, borderRadius: 24 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>No hay solicitudes {filtro === 'todas' ? '' : 'en "' + FILTROS.find(f => f[0] === filtro)[1].toLowerCase() + '"'}.</div>
          <p className="cr-suave" style={{ margin: '6px 0 0', fontSize: 14 }}>Cuando una empresa o un estudiante pida una cotización al Asistente HCD aparecerá aquí. También puedes capturarla tú: abre el asistente y escribe "captura una cotización".</p>
        </div>
      )}

      {!cargando && visibles.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          <section aria-label="Lista de solicitudes" style={{ flex: '2 1 440px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibles.map(s => {
              const activo = sel?.id === s.id
              const est = ESTADOS[s.estado] || ESTADOS.nueva
              return (
                <button key={s.id} type="button" onClick={() => setSelId(s.id)} aria-pressed={activo}
                  style={{ textAlign: 'left', font: 'inherit', color: 'var(--cr-ink)', cursor: 'pointer', borderRadius: 22, padding: '16px 18px', background: activo ? '#fff' : 'var(--cr-vidrio)', border: `1px solid ${activo ? '#8B1A1A' : 'var(--cr-borde)'}`, backdropFilter: 'blur(30px)', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: '6px 14px', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.empresa_nombre || s.contacto_nombre || 'Sin nombre'}</span>
                  <span style={{ justifySelf: 'end', padding: '4px 12px', borderRadius: 999, background: est.fondo, color: est.color, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>{est.etiqueta}</span>
                  <span className="cr-suave" style={{ fontSize: 14 }}>
                    {s.curso_nombre}{s.num_personas ? ` · ${s.num_personas} personas` : ''}{s.modalidad ? ` · ${MODALIDAD[s.modalidad] || s.modalidad}` : ''}{s.fechas_deseadas ? ` · ${s.fechas_deseadas}` : ''}
                  </span>
                  <span className="cr-suave" style={{ justifySelf: 'end', fontSize: 13, whiteSpace: 'nowrap' }}>{haceCuanto(s.created_at)}</span>
                </button>
              )
            })}
          </section>

          {sel && <Detalle s={sel} onCrear={() => crearCotizacion(sel)} onEstado={e => cambiarEstado(sel, e)} />}
        </div>
      )}
    </div>
  )
}

function Detalle({ s, onCrear, onEstado }) {
  const tel = (s.contacto_whatsapp || '').replace(/\D/g, '')
  const wa = tel ? `https://wa.me/52${tel.slice(-10)}?text=${encodeURIComponent(`Hola ${s.contacto_nombre || ''}, te escribimos de Hablando con Datos sobre tu solicitud de cotización del curso ${s.curso_nombre}.`)}` : null
  const filas = [
    ['Curso', s.curso_nombre], ['Personas', s.num_personas], ['Modalidad', MODALIDAD[s.modalidad] || s.modalidad],
    ['Fechas', s.fechas_deseadas], ['Empresa', s.empresa_nombre || 'Particular'], ['Contacto', s.contacto_nombre],
    ['Correo', s.contacto_correo], ['WhatsApp', s.contacto_whatsapp], ['Origen', ORIGEN[s.origen_rol] || s.origen_rol],
    ['Recibida', new Date(s.created_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })],
  ].filter(([, v]) => v)
  const conversacion = Array.isArray(s.conversacion) ? s.conversacion.filter(m => m?.texto) : []
  return (
    <aside aria-label="Detalle de la solicitud" style={{ flex: '1 1 340px', minWidth: 0, borderRadius: 28, background: '#1f1418', color: '#f6eef0', padding: 24, display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 16 }}>
      <div style={{ fontSize: 13, color: '#c9bcc1' }}>Solicitud {s.folio || ''}</div>
      <h2 className="cr-titulo" style={{ fontSize: 24, margin: 0, color: '#f6eef0' }}>{s.empresa_nombre || s.contacto_nombre}</h2>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'minmax(0,100px) minmax(0,1fr)', gap: '8px 12px', fontSize: 14 }}>
        {filas.map(([k, v]) => [
          <dt key={k + 't'} style={{ color: '#c9bcc1' }}>{k}</dt>,
          <dd key={k + 'd'} style={{ margin: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{String(v)}</dd>,
        ])}
      </dl>
      {s.notas && <div style={{ background: 'rgba(255,255,255,.07)', borderRadius: 14, padding: 12, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{s.notas}</div>}
      {conversacion.length > 0 && (
        <details style={{ background: 'rgba(255,255,255,.05)', borderRadius: 14, padding: '10px 12px' }}>
          <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 600, minHeight: 28 }}>Ver conversación ({conversacion.length} mensajes)</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, maxHeight: 280, overflowY: 'auto' }}>
            {conversacion.map((m, i) => (
              <div key={i} style={{ alignSelf: m.de === 'yo' ? 'flex-end' : 'flex-start', maxWidth: '90%', background: m.de === 'yo' ? '#8B1A1A' : 'rgba(255,255,255,.1)', borderRadius: 12, padding: '6px 10px', fontSize: 13 }}>{m.texto}</div>
            ))}
          </div>
        </details>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" className="cr-btn" onClick={onCrear}>Crear cotización especial</button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="cr-btn-sec" style={{ flex: 1, color: '#f6eef0', borderColor: 'rgba(255,255,255,.25)' }}>WhatsApp</a>}
          {s.contacto_correo && <a href={`mailto:${s.contacto_correo}?subject=${encodeURIComponent('Cotización ' + s.curso_nombre + ' · Hablando con Datos')}`} className="cr-btn-sec" style={{ flex: 1, color: '#f6eef0', borderColor: 'rgba(255,255,255,.25)' }}>Correo</a>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {s.estado !== 'cotizada' && <button type="button" className="cr-btn-sec" style={{ flex: 1, color: '#f6eef0', borderColor: 'rgba(255,255,255,.25)' }} onClick={() => onEstado('cotizada')}>Marcar cotizada</button>}
          {s.estado !== 'descartada'
            ? <button type="button" className="cr-btn-sec" style={{ flex: 1, color: '#f6eef0', borderColor: 'rgba(255,255,255,.25)' }} onClick={() => { if (window.confirm('¿Descartar esta solicitud?')) onEstado('descartada') }}>Descartar</button>
            : <button type="button" className="cr-btn-sec" style={{ flex: 1, color: '#f6eef0', borderColor: 'rgba(255,255,255,.25)' }} onClick={() => onEstado('nueva')}>Reabrir</button>}
        </div>
      </div>
    </aside>
  )
}
