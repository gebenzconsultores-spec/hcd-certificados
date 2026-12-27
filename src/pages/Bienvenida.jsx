import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { PantallaCristal } from '../components/Cristal.jsx'
import './campus.css'

const OPCIONES = [
  {
    id: 'empresa', ruta: '/empresa/acceso', titulo: 'Soy empresa', cta: 'Entrar o registrarme',
    desc: 'Gestiona la capacitación de tu personal. Con el Asistente HCD subes tu lista de empleados desde Excel, descargas constancias y solicitas cotizaciones platicando.',
  },
  {
    id: 'estudiante', ruta: '/estudiante/acceso', titulo: 'Soy estudiante', cta: 'Entrar',
    desc: 'Presenta tus exámenes, descarga tus constancias, avanza en tus cursos en video y sube de cinta.',
  },
  {
    id: 'campus', ruta: '/campus', titulo: 'Campus', cta: 'Ver cursos en línea',
    desc: 'Cursos en línea a tu ritmo: Core Tools, AMEF, MSA, R&R y TISAX con videos, manuales, caso práctico y constancia. Revisa el temario sin registrarte.',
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

        <section className="ch" aria-labelledby="bv-titulo">
          <div className="ch-texto">
            <span className="ch-chip"><img src="/marca/logo-hcd-marca.webp" alt="" width="20" height="20" />Hablando con Datos</span>
            <h1 id="bv-titulo" className="ch-h1">Capacitación y certificación <em>profesional</em></h1>
            <p className="ch-p">Cursos presenciales y en línea, constancias verificables con QR, exámenes en línea y un asistente que hace por ti el trabajo manual.</p>
            <div className="ch-acciones">
              <a href="/campus" className="cr-btn ch-btn">Ver el Campus</a>
              <a href="#bv-entrar" className="cr-btn-sec ch-btn">Entrar a mi portal</a>
            </div>
            <dl className="ch-cifras">
              <div><dt>Constancias</dt><dd>QR</dd></div>
              <div><dt>Asistente</dt><dd>IA</dd></div>
              <div><dt>Campus</dt><dd>24/7</dd></div>
            </dl>
          </div>
          <div className="ch-visual" aria-hidden="true">
            <span className="ch-arco" />
            <span className="ch-anillo" />
            <picture>
              <source media="(max-width: 700px)" srcSet="/marca/equipo-hcd-movil.webp" />
              <img src="/marca/equipo-hcd.webp" alt="" width="1344" height="756" fetchpriority="high" />
            </picture>
          </div>
        </section>

        <nav id="bv-entrar" aria-label="Elige cómo entrar" style={{ scrollMarginTop: 90, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
          {OPCIONES.map(o => (
            <a key={o.id} href={o.ruta} className="cr-vidrio-fuerte bienv-opcion" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 12, borderRadius: 32, textDecoration: 'none', color: 'var(--cr-ink)' }}>
              <h2 className="cr-titulo" style={{ fontSize: 26, margin: 0 }}>{o.titulo}</h2>
              <p className="cr-suave" style={{ fontSize: 15, lineHeight: 1.55, margin: 0, flex: 1 }}>{o.desc}</p>
              <span className="cr-btn" style={{ alignSelf: 'flex-start' }}>{o.cta}</span>
            </a>
          ))}
        </nav>

        <footer className="bv-pie">
          <a className="bv-wa" href="https://wa.me/522223549353?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20sus%20cursos" target="_blank" rel="noopener noreferrer">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2s.2-1.1.1-1.2-.2-.2-.4-.3z"/></svg>
            Escríbenos por WhatsApp
          </a>
          <a className="bv-correo" href="mailto:ventas@hablandocondatos.com.mx">ventas@hablandocondatos.com.mx</a>
          <span className="cr-suave">Hablando con Datos · Puebla, México</span>
        </footer>
      </div>
    </PantallaCristal>
  )
}
