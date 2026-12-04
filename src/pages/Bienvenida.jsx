import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { PantallaCristal } from '../components/Cristal.jsx'

const OPCIONES = [
  {
    id: 'empresa', ruta: '/empresa/acceso', titulo: 'Soy empresa', cta: 'Entrar o registrarme',
    desc: 'Gestiona la capacitación de tu personal. Con el Asistente HCD subes tu lista de empleados desde Excel, descargas constancias y solicitas cotizaciones platicando.',
  },
  {
    id: 'estudiante', ruta: '/estudiante/acceso', titulo: 'Soy estudiante', cta: 'Entrar',
    desc: 'Presenta tus exámenes, descarga tus constancias, comparte tus logros y consulta tus recompensas.',
  },
]

export default function Bienvenida() {
  const navigate = useNavigate()
  const [convocatorias, setConvocatorias] = useState([])
  const [idx, setIdx] = useState(0)

  // Los links de referido antiguos (/cotizar?ref=...) llegan aquí: guardamos el código.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref')
    if (ref) { try { localStorage.setItem('hcd_ref', ref.slice(0, 40)) } catch (_) {} }
  }, [])

  useEffect(() => {
    (async () => {
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
      const { data } = await supabase.from('proximos_cursos').select('*').gte('fecha', hoy).order('fecha', { ascending: true })
      setConvocatorias((data || []).filter(c => c.estado !== 'en_curso' && c.estado !== 'cerrado' && c.tipo_curso !== 'empresa' && c.mostrar_en !== 'empresa' && !c.empresa_id))
    })()
  }, [])

  useEffect(() => {
    if (convocatorias.length <= 1) return
    const t = setInterval(() => setIdx(i => (i + 1) % convocatorias.length), 4000)
    return () => clearInterval(t)
  }, [convocatorias])

  const conv = convocatorias[idx]

  return (
    <PantallaCristal subtitulo="Consultoría y capacitación"
      extraDerecha={<a href="/login" className="cr-btn-sec" style={{ borderRadius: 999 }}>Acceso administrador</a>}>
      <div style={{ width: '100%', maxWidth: 1100, display: 'flex', flexDirection: 'column', gap: 28 }}>
        {conv && (
          <button type="button" onClick={() => navigate('/empresa/acceso')} className="cr-vidrio-fuerte"
            style={{ borderRadius: 20, padding: '14px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', color: 'var(--cr-ink)', font: 'inherit' }}>
            <span className="cr-chip" style={{ background: '#8B1A1A', color: '#fff', fontWeight: 700 }}>Convocatoria abierta</span>
            <strong style={{ fontSize: 15 }}>{conv.curso_nombre}</strong>
            <span className="cr-suave" style={{ fontSize: 14 }}>
              {new Date(conv.fecha + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}{conv.hora ? ` · ${conv.hora}` : ''}
              {conv.tipo_costo === 'sin_costo' ? ' · Sin costo' : ''}{conv.codigo_promo ? ` · Código ${conv.codigo_promo}` : ''}
            </span>
            <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 600, textDecoration: 'underline' }}>Inscríbete</span>
          </button>
        )}

        <section style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'stretch' }}>
          <div className="cr-vidrio" style={{ flex: '1 1 380px', minWidth: 0, padding: 'clamp(24px,4vw,40px)', display: 'flex', flexDirection: 'column', gap: 18, justifyContent: 'center' }}>
            <h1 className="cr-titulo" style={{ fontSize: 'clamp(34px,5vw,52px)', margin: 0 }}>Capacitación y certificación profesional</h1>
            <p className="cr-suave" style={{ fontSize: 17, lineHeight: 1.55, margin: 0, maxWidth: 560 }}>
              Cursos, constancias verificables con QR, exámenes en línea y un asistente que hace por ti el trabajo manual.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <span className="cr-chip">Verificación por QR</span>
              <span className="cr-chip">Asistente HCD</span>
              <span className="cr-chip">Exámenes en línea</span>
            </div>
          </div>

          <div style={{ flex: '1 1 380px', minWidth: 0, display: 'grid', gap: 16 }}>
            {OPCIONES.map(o => (
              <article key={o.id} className="cr-vidrio-fuerte" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 32 }}>
                <h2 className="cr-titulo" style={{ fontSize: 24, margin: 0 }}>{o.titulo}</h2>
                <p className="cr-suave" style={{ fontSize: 15, lineHeight: 1.55, margin: 0 }}>{o.desc}</p>
                <a href={o.ruta} className="cr-btn" style={{ alignSelf: 'flex-start' }}>{o.cta}</a>
              </article>
            ))}
          </div>
        </section>

        <footer className="cr-suave" style={{ textAlign: 'center', fontSize: 13 }}>
          Hablando con Datos · Puebla, México · Tel. 222 354 9353
        </footer>
      </div>
    </PantallaCristal>
  )
}
